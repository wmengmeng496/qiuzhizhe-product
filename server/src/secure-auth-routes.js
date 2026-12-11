import { Router } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { withTransaction, query } from './db.js';
import { asyncHandler, ApiError } from './errors.js';
import { rateLimit } from './rate-limit.js';
import { deliverSmsCode } from './sms.js';
import { sendVerificationEmail } from './mail.js';
import { consumeChallenge, findUserByContact, hashPassword, hashSecret, newChallengeInput, normalizeContact, readPasswordCredential, setPasswordCredential, storeChallenge, upsertVerifiedContact, validatePassword, verifyPassword } from './identity.js';
import { buildSessionCookie, clearSessionCookie, createUserSession, listUserSessions, parseCookies, revokeUserSessions, sessionTokenFromRequest } from './auth-session.js';
import { recordEvent } from './events.js';
import { mergeUserAccounts } from './account-merge.js';
import { legacyJwtUserIdFromRequest } from './auth.js';

const router=Router();
const AGREEMENT_VERSION='2026-07-24';
const channelSchema=z.enum(['phone','email']);
const purposeSchema=z.enum(['login','register','reset','bind']);
const contactInput=z.object({channel:channelSchema,destination:z.string().trim().min(3).max(254)});
function publicUser(row){return{id:row.id,email:row.email?.endsWith('@phone.local')?'':row.email||'',phone:row.phone||'',displayName:row.display_name,plan:row.plan,createdAt:row.created_at,mustChangePassword:Boolean(row.must_change)};}
async function issueSession(client,req,res,user){const session=await createUserSession(client,{userId:user.id,req});res.setHeader('Set-Cookie',buildSessionCookie(session.token));return session;}
async function resolveLoginUser(client,channel,destination){const found=await findUserByContact(client,channel,destination,{verifiedOnly:false});if(found)return found;const normalized=normalizeContact(channel,destination);const legacy=await client.query(channel==='phone'?'select * from users where phone=$1 limit 1':'select * from users where lower(email)=$1 limit 1',[normalized]);return legacy.rows[0]||null;}

router.post('/challenge',
  rateLimit({windowMs:10*60000,max:20,key:(req)=>req.ip||'unknown',message:'验证码请求过于频繁，请稍后再试'}),
  rateLimit({windowMs:60000,max:5,key:(req)=>(req.ip||'')+':'+String(req.body?.destination||''),message:'验证码发送过于频繁，请稍后再试'}),
  asyncHandler(async(req,res)=>{
  const input=contactInput.extend({purpose:purposeSchema}).parse(req.body);const destination=normalizeContact(input.channel,input.destination);
  const challenge={...newChallengeInput({channel:input.channel,destination,purpose:input.purpose,req}),metadata:{deliveryStatus:'pending'}};
  await withTransaction(async(client)=>{
    await client.query('select pg_advisory_xact_lock(hashtext($1))',[input.channel+':'+destination]);
    const recent=await client.query(`select 1 from auth_challenges where channel=$1 and destination=$2 and created_at>now()-interval '60 seconds'
      and consumed_at is null and coalesce(metadata->>'deliveryStatus','sent') in ('pending','sent') limit 1`,[input.channel,destination]);
    if(recent.rowCount)throw new ApiError(429,'验证码发送过于频繁，请稍后再试');
    await client.query('update auth_challenges set consumed_at=now() where channel=$1 and destination=$2 and purpose=$3 and consumed_at is null',[input.channel,destination,input.purpose]);
    await storeChallenge(client,challenge);
  });
  try{if(input.channel==='phone')await deliverSmsCode(destination,challenge.code);else await sendVerificationEmail({email:destination,code:challenge.code,purpose:input.purpose});}
  catch(error){await query(`update auth_challenges set consumed_at=now(),metadata=jsonb_set(metadata,'{deliveryStatus}','"failed"') where id=$1`,[challenge.id]).catch(()=>{});throw error;}
  await query(`update auth_challenges set metadata=jsonb_set(metadata,'{deliveryStatus}','"sent"') where id=$1`,[challenge.id]);
  res.json({success:true,message:'验证码已发送'});
}));

router.post('/register',rateLimit({windowMs:60000,max:10}),asyncHandler(async(req,res)=>{
  const input=contactInput.extend({code:z.string().regex(/^\d{6}$/),password:z.string(),displayName:z.string().trim().max(80).optional(),termsAccepted:z.literal(true),agreementVersion:z.literal(AGREEMENT_VERSION)}).parse(req.body);validatePassword(input.password);
  const result=await withTransaction(async(client)=>{const challenge=await consumeChallenge(client,{...input,purpose:'register'});if(!challenge)throw new ApiError(400,'验证码错误或已过期，请重新获取');const existing=await resolveLoginUser(client,input.channel,input.destination);if(existing)throw new ApiError(409,'该联系方式已经注册');
    const normalized=normalizeContact(input.channel,input.destination);const email=input.channel==='email'?normalized:null;const phone=input.channel==='phone'?normalized:null;const inserted=await client.query('insert into users(email,phone,password_hash,display_name) values($1,$2,$3,$4) returning *',[email,phone,await hashPassword(input.password),input.displayName||('用户'+normalized.slice(-4))]);const user=inserted.rows[0];await upsertVerifiedContact(client,{userId:user.id,type:input.channel,value:normalized});await client.query("insert into password_credentials(user_id,password_hash,algorithm) values($1,$2,'bcrypt')",[user.id,user.password_hash]);await client.query('insert into user_consents(user_id,agreement_version,terms_accepted,privacy_accepted,ip_address,user_agent) values($1,$2,true,true,$3,$4)',[user.id,AGREEMENT_VERSION,req.ip||null,req.headers['user-agent']||null]);await issueSession(client,req,res,user);return user;});
  await recordEvent(req,{userId:result.id,eventType:'auth.register.verified',entityType:'user',entityId:result.id});res.status(201).json({success:true,user:publicUser(result)});
}));

router.post('/login/password',rateLimit({windowMs:60000,max:10,key:(req)=>(req.ip||'')+':'+String(req.body?.destination||'')}),asyncHandler(async(req,res)=>{
  const input=contactInput.extend({password:z.string().max(128)}).parse(req.body);const user=await withTransaction(async(client)=>{const found=await resolveLoginUser(client,input.channel,input.destination);if(!found||found.status!=='active')throw new ApiError(401,'账号或密码不正确');const credential=await readPasswordCredential(client,found.id);if(!credential||credential.disabled_at||!(await verifyPassword(input.password,credential.password_hash)))throw new ApiError(401,'账号或密码不正确');if(credential.temporary_expires_at&&new Date(credential.temporary_expires_at)<=new Date())throw new ApiError(401,'临时密码已过期，请重新申请');found.must_change=credential.must_change;await client.query('update users set last_login_at=now() where id=$1',[found.id]);await issueSession(client,req,res,found);return found;});await recordEvent(req,{userId:user.id,eventType:'auth.login.password',entityType:'user',entityId:user.id});res.json({success:true,user:publicUser(user)});
}));

router.post('/login/code',rateLimit({windowMs:60000,max:10}),asyncHandler(async(req,res)=>{const input=contactInput.extend({code:z.string().regex(/^\d{6}$/)}).parse(req.body);const user=await withTransaction(async(client)=>{const challenge=await consumeChallenge(client,{...input,purpose:'login'});if(!challenge)throw new ApiError(400,'验证码错误或已过期，请重新获取');const found=await resolveLoginUser(client,input.channel,input.destination);if(!found||found.status!=='active')throw new ApiError(404,'该联系方式尚未注册');await upsertVerifiedContact(client,{userId:found.id,type:input.channel,value:input.destination});await client.query('update users set last_login_at=now() where id=$1',[found.id]);await issueSession(client,req,res,found);return found;});await recordEvent(req,{userId:user.id,eventType:'auth.login.code',entityType:'user',entityId:user.id});res.json({success:true,user:publicUser(user)});}));

router.post('/password/reset',rateLimit({windowMs:60000,max:5}),asyncHandler(async(req,res)=>{const input=contactInput.extend({code:z.string().regex(/^\d{6}$/),password:z.string()}).parse(req.body);validatePassword(input.password);const user=await withTransaction(async(client)=>{const challenge=await consumeChallenge(client,{...input,purpose:'reset'});if(!challenge)throw new ApiError(400,'验证码错误或已过期，请重新获取');const found=await resolveLoginUser(client,input.channel,input.destination);if(!found||found.status!=='active')throw new ApiError(404,'该联系方式尚未注册');await upsertVerifiedContact(client,{userId:found.id,type:input.channel,value:input.destination});await setPasswordCredential(client,{userId:found.id,password:input.password});await revokeUserSessions(client,found.id,{reason:'password_reset'});await issueSession(client,req,res,found);return found;});await recordEvent(req,{userId:user.id,eventType:'auth.password.reset',entityType:'user',entityId:user.id});res.json({success:true,user:publicUser(user)});}));

router.post('/wechat/link',rateLimit({windowMs:60000,max:5}),asyncHandler(async(req,res)=>{
  const input=z.object({transactionId:z.string().uuid(),phone:z.string(),code:z.string().regex(/^\d{6}$/)}).parse(req.body);
  const browserNonce=parseCookies(req.headers.cookie||'').zhiyin_wechat_nonce||'';
  if(!browserNonce)throw new ApiError(400,'微信登录浏览器会话已失效，请重新扫码');
  const phone=normalizeContact('phone',input.phone);
  const user=await withTransaction(async(client)=>{
    const transaction=await client.query(`select * from external_auth_transactions where id=$1 and provider='wechat' and browser_nonce_hash=$2 and consumed_at is null and expires_at>now() for update`,[input.transactionId,hashSecret(browserNonce)]);
    if(!transaction.rowCount||!transaction.rows[0].provider_subject)throw new ApiError(400,'微信登录状态已过期，请重新扫码');
    const challenge=await consumeChallenge(client,{channel:'phone',destination:phone,purpose:'bind',code:input.code});
    if(!challenge)throw new ApiError(400,'验证码错误或已过期，请重新获取');
    const data=transaction.rows[0];const profile=data.provider_payload||{};
    const sourceUserId=profile.sourceUserId||null;
    let found=await resolveLoginUser(client,'phone',phone);
    if(found&&found.status!=='active')throw new ApiError(403,'账号不可用，请联系管理员');
    if(found&&sourceUserId&&found.id!==sourceUserId){await mergeUserAccounts(client,{sourceUserId,canonicalUserId:found.id,evidence:{method:'verified_phone',phone,provider:'wechat',transactionId:data.id}});found=(await client.query('select * from users where id=$1',[found.id])).rows[0];}
    else if(!found&&sourceUserId){const source=await client.query("select * from users where id=$1 and status='active'",[sourceUserId]);if(source.rowCount)found=source.rows[0];else throw new ApiError(403,'账号不可用，请联系管理员');}
    if(!found){const inserted=await client.query('insert into users(email,phone,password_hash,display_name) values(null,$1,null,$2) returning *',[phone,profile.displayName||('用户'+phone.slice(-4))]);found=inserted.rows[0];await client.query('insert into user_consents(user_id,agreement_version,terms_accepted,privacy_accepted,ip_address,user_agent) values($1,$2,true,true,$3,$4)',[found.id,AGREEMENT_VERSION,req.ip||null,req.headers['user-agent']||null]);}
    await upsertVerifiedContact(client,{userId:found.id,type:'phone',value:phone});
    await client.query('update users set phone=$2,last_login_at=now(),updated_at=now() where id=$1',[found.id,phone]);
    const identity=await client.query(`select id from external_identities where provider='wechat' and (subject=$1 or ($2::text is not null and union_id=$2)) order by created_at limit 1 for update`,[data.provider_subject,profile.unionId||null]);
    if(identity.rowCount)await client.query(`update external_identities set user_id=$2,issuer=$3,subject=$4,union_id=$5,display_name=$6,avatar_url=$7,updated_at=now() where id=$1`,[identity.rows[0].id,found.id,profile.issuer||'',data.provider_subject,profile.unionId||null,profile.displayName||'微信用户',profile.avatarUrl||'']);
    else await client.query(`insert into external_identities(user_id,provider,issuer,subject,union_id,display_name,avatar_url) values($1,'wechat',$2,$3,$4,$5,$6)`,[found.id,profile.issuer||'',data.provider_subject,profile.unionId||null,profile.displayName||'微信用户',profile.avatarUrl||'']);
    await client.query('update external_auth_transactions set consumed_at=now() where id=$1',[data.id]);
    await issueSession(client,req,res,found);return found;
  });
  res.setHeader('Set-Cookie',[res.getHeader('Set-Cookie'),'zhiyin_wechat_nonce=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'+(process.env.NODE_ENV==='production'?'; Secure':'')]);
  await recordEvent(req,{userId:user.id,eventType:'auth.wechat.linked',entityType:'user',entityId:user.id,metadata:{mergedByVerifiedPhone:true}});
  res.json({success:true,user:publicUser(user)});
}));

router.post('/logout',asyncHandler(async(req,res)=>{const token=sessionTokenFromRequest(req);const legacyUserId=legacyJwtUserIdFromRequest(req);await withTransaction(async(client)=>{if(token)await client.query("update user_sessions set revoked_at=now(),revoke_reason='logout' where token_hash=$1 and revoked_at is null",[hashSecret(token)]);if(legacyUserId)await client.query('update users set auth_version=auth_version+1,security_version=security_version+1,updated_at=now() where id=$1',[legacyUserId]);});res.setHeader('Set-Cookie',clearSessionCookie());res.json({success:true});}));

export default router;
