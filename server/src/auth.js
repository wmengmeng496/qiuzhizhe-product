import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { config } from './config.js';
import { ApiError } from './errors.js';
import { query, withTransaction } from './db.js';
import { recordEvent } from './events.js';
import { verifyCode } from './sms.js';
import { pool } from './db.js';
import { buildSessionCookie, createUserSession, parseCookies, resolveUserSession, sessionTokenFromRequest } from './auth-session.js';
import { hashSecret } from './identity.js';

const emailSchema = z.string().trim().toLowerCase().email();
const phoneSchema = z.string().trim().regex(/^1[3-9]\d{9}$/, '请输入有效的 11 位手机号');
const memoryUsers = new Map();
const CURRENT_AGREEMENT_VERSION = '2026-07-24';

const authSchema = z.object({
  account: z.string().trim().optional(),
  email: emailSchema.optional(),
  phone: phoneSchema.optional(),
  password: z.string().min(6).max(128),
  displayName: z.string().trim().max(80).optional(),
  termsAccepted: z.boolean().optional(),
  agreementVersion: z.string().trim().max(20).optional(),
});

const smsAuthSchema = z.object({
  phone: phoneSchema,
  code: z.string().trim().regex(/^\d{6}$/, '请输入 6 位短信验证码'),
});

const resetPasswordSchema = smsAuthSchema.extend({
  password: z.string().min(6, '密码至少 6 位').max(128),
});


export function publicUser(row) {
  const user = {
    id: row.user_id || row.id,
    email: row.email?.endsWith('@phone.local') ? '' : row.email,
    phone: row.phone || '',
    displayName: row.display_name,
    plan: row.plan,
    mustChangePassword: Boolean(row.must_change),
    createdAt: row.created_at,
  };
  Object.defineProperty(user, 'authVersion', { value: row.auth_version || 0, enumerable: false });
  return user;
}

function isDbUnavailable(error) {
  return error?.code === 'ECONNREFUSED'
    || error?.code === 'ENOTFOUND'
    || error?.code === 'ETIMEDOUT'
    || error?.code === 'EPERM'
    || error?.code === 'EACCES'
    || Array.isArray(error?.errors);
}

async function createMemoryUser(input) {
  const email = emailForAccount(input);
  const key = input.phone || email.toLowerCase();
  const now = new Date().toISOString();
  const existing = memoryUsers.get(key);
  if (existing) return existing;
  const user = {
    id: randomUUID(),
    email,
    phone: input.phone || '',
    password_hash: await bcrypt.hash(input.password, 10),
    display_name: input.displayName || defaultDisplayName(input.account),
    plan: 'ultimate',
    created_at: now,
    auth_version: 0,
  };
  memoryUsers.set(key, user);
  if (input.email) memoryUsers.set(input.email.toLowerCase(), user);
  return user;
}

async function findOrCreateMemoryUser(input) {
  const email = input.email || '';
  const key = input.phone || email.toLowerCase();
  const found = memoryUsers.get(key);
  if (found) return found;
  return createMemoryUser(input);
}

function findMemoryUserById(id) {
  for (const user of new Set(memoryUsers.values())) {
    if (user.id === id) return user;
  }
  return null;
}

function defaultDisplayName(account) {
  if (/^1[3-9]\d{9}$/.test(account)) return `用户${account.slice(-4)}`;
  const email = account || '';
  return email.split('@')[0].slice(0, 24) || '求职用户';
}

export function normalizeAuthInput(body, { requireContact = true } = {}) {
  const parsed = authSchema.parse(body);
  const rawAccount = (parsed.account || parsed.email || parsed.phone || '').trim();
  const looksLikePhone = /^1[3-9]\d{9}$/.test(rawAccount);
  const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawAccount);
  const email = parsed.email || (looksLikeEmail ? rawAccount.toLowerCase() : undefined);
  const phone = parsed.phone || (looksLikePhone ? rawAccount : undefined);

  if (requireContact && !email && !phone) {
    throw new ApiError(400, '请输入有效的邮箱或手机号');
  }

  return {
    ...parsed,
    email,
    phone,
    account: email || phone || rawAccount,
  };
}

function emailForAccount(input) {
  return input.email || `${input.phone}@phone.local`;
}

function safeRedirectPath(value) {
  if (!value || typeof value !== 'string') return '/';
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  return value;
}

function appBaseUrl(req) {
  if (config.publicUrl) return config.publicUrl.replace(/\/+$/, '');
  return `${req.protocol}://${req.get('host')}`;
}

export function isPasswordChangeAllowedPath(path = '') {
  return ['/api/me/security', '/api/me/password/change', '/api/me/sessions', '/api/auth/v2/logout']
    .some((allowed) => String(path).startsWith(allowed));
}

export function legacyJwtUserIdFromRequest(req) {
  const header = String(req.headers?.authorization || '');
  if (!header.startsWith('Bearer ')) return null;
  try { return verifyToken(header.slice(7)).sub || null; } catch { return null; }
}

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, plan: user.plan, av: user.authVersion || 0 },
    config.jwtSecret,
    { expiresIn: '30d' },
  );
}

function verifyToken(token) {
  try {
    return jwt.verify(token, config.jwtSecret);
  } catch (error) {
    throw error;
  }
}

export async function requireAuth(req, res, next) {
  try {
    const opaqueToken = sessionTokenFromRequest(req);
    if (opaqueToken) {
      const session = await resolveUserSession(pool, opaqueToken);
      if (session) {
        req.user = publicUser(session);
        req.authSessionId = session.id;
        if (req.user.mustChangePassword && !isPasswordChangeAllowedPath(req.originalUrl)) throw new ApiError(403, '临时密码登录后必须先修改密码');
        next();
        return;
      }
    }

    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) throw new ApiError(401, '请先登录');
    const decoded = verifyToken(token);
    try {
      const result = await query(
        "select u.id,u.email,u.phone,u.display_name,u.plan,u.created_at,u.auth_version,p.must_change,p.temporary_expires_at from users u left join password_credentials p on p.user_id=u.id where u.id=$1 and coalesce(u.status,'active')='active'",
        [decoded.sub],
      );
      if (result.rowCount === 0 || Number(decoded.av || 0) !== Number(result.rows[0].auth_version || 0)) throw new ApiError(401, '登录状态已失效');
      if (result.rows[0].must_change && result.rows[0].temporary_expires_at && new Date(result.rows[0].temporary_expires_at) <= new Date()) throw new ApiError(401, '临时密码已过期，请重新申请');
      req.user = publicUser(result.rows[0]);
      if (req.user.mustChangePassword && !isPasswordChangeAllowedPath(req.originalUrl)) throw new ApiError(403, '临时密码登录后必须先修改密码');
    } catch (error) {
      if (!isDbUnavailable(error) || process.env.NODE_ENV === 'production') throw error;
      const memoryUser = findMemoryUserById(decoded.sub);
      if (!memoryUser || Number(decoded.av || 0) !== Number(memoryUser.auth_version || 0)) throw new ApiError(401, '登录状态已失效，请重新登录');
      req.user = publicUser(memoryUser);
      req.devMemoryAuth = true;
    }
    next();
  } catch (error) {
    next(error instanceof ApiError ? error : new ApiError(401, '登录状态已失效'));
  }
}

export function forgetMemoryUser(userId) {
  for (const [key, user] of memoryUsers.entries()) {
    if (user.id === userId) memoryUsers.delete(key);
  }
}

export async function register(req, res) {
  const input = normalizeAuthInput(req.body);
  if (!input.termsAccepted || input.agreementVersion !== CURRENT_AGREEMENT_VERSION) {
    throw new ApiError(400, '请阅读并同意当前版本的用户协议和隐私政策');
  }
  const passwordHash = await bcrypt.hash(input.password, 10);
  const displayName = input.displayName || defaultDisplayName(input.account);
  const email = emailForAccount(input);

  try {
    const user = await withTransaction(async (client) => {
      const result = await client.query(
        `insert into users (email, phone, password_hash, display_name)
         values ($1, $2, $3, $4)
         returning id, email, phone, display_name, plan, created_at, auth_version`,
        [email, input.phone || null, passwordHash, displayName],
      );
      const createdUser = publicUser(result.rows[0]);
      await client.query(
        `insert into user_consents
         (user_id, agreement_version, terms_accepted, privacy_accepted, ip_address, user_agent)
         values ($1, $2, true, true, $3, $4)`,
        [createdUser.id, CURRENT_AGREEMENT_VERSION, req.ip || null, req.get('user-agent') || null],
      );
      return createdUser;
    });
    await recordEvent(req, { userId: user.id, eventType: 'auth.register', entityType: 'user', entityId: user.id });
    res.status(201).json({ success: true, user, token: signToken(user) });
  } catch (error) {
    if (isDbUnavailable(error) && process.env.NODE_ENV !== 'production') {
      const row = await createMemoryUser(input);
      const user = publicUser(row);
      console.warn('[auth] database unavailable, using in-memory dev user');
      res.status(201).json({ success: true, user, token: signToken(user) });
      return;
    }
    if (error.code === '23505') {
      throw new ApiError(409, input.phone ? '这个手机号已经注册过了' : '这个邮箱已经注册过了');
    }
    throw error;
  }
}

export async function login(req, res) {
  const input = normalizeAuthInput(req.body);
  let result;
  try {
    result = await query(
      `select id, email, phone, password_hash, display_name, plan, created_at, auth_version
       from users
       where ($1::text is not null and lower(email) = $1)
          or ($2::text is not null and phone = $2)
       limit 1`,
      [input.email || null, input.phone || null],
    );
  } catch (error) {
    if (!isDbUnavailable(error) || process.env.NODE_ENV === 'production') throw error;
    const row = memoryUsers.get(input.phone || input.email?.toLowerCase());
    if (!row) throw new ApiError(401, '账号或密码不正确');
    const ok = await bcrypt.compare(input.password, row.password_hash);
    if (!ok) throw new ApiError(401, '账号或密码不正确');
    const user = publicUser(row);
    console.warn('[auth] database unavailable, using in-memory dev user');
    res.json({ success: true, user, token: signToken(user) });
    return;
  }

  if (result.rowCount === 0) throw new ApiError(401, '账号或密码不正确');

  const row = result.rows[0];
  if (!row.password_hash) throw new ApiError(401, '这个账号是微信登录创建的，请使用微信扫码登录');
  const ok = await bcrypt.compare(input.password, row.password_hash);
  if (!ok) throw new ApiError(401, '账号或密码不正确');

  const user = publicUser(row);
  await recordEvent(req, { userId: user.id, eventType: 'auth.login', entityType: 'user', entityId: user.id });
  res.json({ success: true, user, token: signToken(user) });
}

export async function loginWithSms(req, res) {
  const input = smsAuthSchema.parse(req.body);
  const result = await query(
    `select id, email, phone, display_name, plan, created_at, auth_version
     from users where phone = $1 limit 1`,
    [input.phone],
  );
  if (result.rowCount === 0) throw new ApiError(404, '该手机号尚未注册，请先注册账号');
  if (!verifyCode(input.phone, input.code, 'login')) throw new ApiError(400, '验证码错误或已过期，请重新获取');
  const user = publicUser(result.rows[0]);
  await recordEvent(req, { userId: user.id, eventType: 'auth.sms.login', entityType: 'user', entityId: user.id });
  res.json({ success: true, user, token: signToken(user) });
}

export async function resetPasswordWithSms(req, res) {
  const input = resetPasswordSchema.parse(req.body);
  const existing = await query('select id from users where phone = $1 limit 1', [input.phone]);
  if (existing.rowCount === 0) throw new ApiError(404, '该手机号尚未注册');
  if (!verifyCode(input.phone, input.code, 'reset')) throw new ApiError(400, '验证码错误或已过期，请重新获取');
  const passwordHash = await bcrypt.hash(input.password, 10);
  const result = await query(
    `update users set password_hash = $2, auth_version = auth_version + 1, updated_at = now()
     where phone = $1
     returning id, email, phone, display_name, plan, created_at, auth_version`,
    [input.phone, passwordHash],
  );
  const user = publicUser(result.rows[0]);
  await recordEvent(req, { userId: user.id, eventType: 'auth.password.reset', entityType: 'user', entityId: user.id });
  res.json({ success: true, user, token: signToken(user) });
}

export function getWechatConfig(req, res) {
  const enabled = Boolean(config.wechat.appId && config.wechat.appSecret);
  res.json({
    success: true,
    enabled,
    startUrl: enabled ? `/api/auth/wechat/start?redirect=${encodeURIComponent(safeRedirectPath(req.query.redirect || '/'))}` : null,
  });
}

const WECHAT_NONCE_COOKIE = 'zhiyin_wechat_nonce';
function wechatNonceCookie(value) { const secure=process.env.NODE_ENV==='production'?'; Secure':''; return WECHAT_NONCE_COOKIE+'='+encodeURIComponent(value)+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=600'+secure; }
function clearWechatNonceCookie() { const secure=process.env.NODE_ENV==='production'?'; Secure':''; return WECHAT_NONCE_COOKIE+'=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'+secure; }

export async function startWechatLogin(req, res) {
  if (!config.wechat.appId || !config.wechat.appSecret) throw new ApiError(503, '微信扫码登录还没有配置 AppID/AppSecret');
  const redirect=safeRedirectPath(req.query.redirect||'/'); const state=randomBytes(32).toString('base64url'); const browserNonce=randomBytes(32).toString('base64url');
  await query("insert into external_auth_transactions(provider,state_hash,redirect_path,browser_nonce_hash,expires_at) values('wechat',$1,$2,$3,now()+interval '10 minutes')",[hashSecret(state),redirect,hashSecret(browserNonce)]);
  const callback=config.wechat.redirectUri||appBaseUrl(req)+'/api/auth/wechat/callback'; const url=new URL('https://open.weixin.qq.com/connect/qrconnect');
  url.searchParams.set('appid',config.wechat.appId);url.searchParams.set('redirect_uri',callback);url.searchParams.set('response_type','code');url.searchParams.set('scope','snsapi_login');url.searchParams.set('state',state);
  res.setHeader('Set-Cookie',wechatNonceCookie(browserNonce));res.redirect(url.toString()+'#wechat_redirect');
}

export async function handleWechatCallback(req,res){
  if(!config.wechat.appId||!config.wechat.appSecret)throw new ApiError(503,'微信扫码登录还没有配置 AppID/AppSecret');
  const code=String(req.query.code||'');const state=String(req.query.state||'');const browserNonce=parseCookies(req.headers.cookie||'')[WECHAT_NONCE_COOKIE]||'';if(!code||!state||!browserNonce)throw new ApiError(400,'微信登录回调参数缺失或浏览器会话已失效');
  const transactionResult=await query("select * from external_auth_transactions where provider='wechat' and state_hash=$1 and browser_nonce_hash=$2 and consumed_at is null and expires_at>now() order by created_at desc limit 1",[hashSecret(state),hashSecret(browserNonce)]);if(!transactionResult.rowCount)throw new ApiError(400,'微信登录状态已过期，请重新扫码');const transaction=transactionResult.rows[0];
  const tokenUrl=new URL('https://api.weixin.qq.com/sns/oauth2/access_token');tokenUrl.searchParams.set('appid',config.wechat.appId);tokenUrl.searchParams.set('secret',config.wechat.appSecret);tokenUrl.searchParams.set('code',code);tokenUrl.searchParams.set('grant_type','authorization_code');const tokenData=await(await fetch(tokenUrl)).json();if(!tokenData.access_token||!tokenData.openid)throw new ApiError(502,tokenData.errmsg||'微信登录授权失败');
  const profileUrl=new URL('https://api.weixin.qq.com/sns/userinfo');profileUrl.searchParams.set('access_token',tokenData.access_token);profileUrl.searchParams.set('openid',tokenData.openid);profileUrl.searchParams.set('lang','zh_CN');const profile=await(await fetch(profileUrl)).json();if(profile.errcode)throw new ApiError(502,profile.errmsg||'微信用户信息获取失败');
  const issuer=config.wechat.appId;const subject=tokenData.openid;const unionId=profile.unionid||tokenData.unionid||null;const existing=await query("select u.*,i.id identity_id from external_identities i join users u on u.id=i.user_id where i.provider='wechat' and (i.issuer=$1 or i.issuer='') and (i.subject=$2 or ($3::text is not null and i.union_id=$3)) limit 1",[issuer,subject,unionId]);
  if(existing.rowCount){const user=existing.rows[0];const verifiedPhone=await query("select 1 from user_contacts where user_id=$1 and contact_type='phone' and verified_at is not null limit 1",[user.id]);if(verifiedPhone.rowCount&&user.status==='active'){const session=await withTransaction(async(client)=>{await client.query('update external_auth_transactions set consumed_at=now() where id=$1',[transaction.id]);await client.query("update external_identities set display_name=$2,avatar_url=$3,updated_at=now() where id=$1",[user.identity_id,String(profile.nickname||'微信用户').slice(0,80),String(profile.headimgurl||'').slice(0,1000)]);return createUserSession(client,{userId:user.id,req});});res.setHeader('Set-Cookie',[buildSessionCookie(session.token),clearWechatNonceCookie()]);await recordEvent(req,{userId:user.id,eventType:'auth.wechat.login',entityType:'user',entityId:user.id});res.redirect(transaction.redirect_path||'/');return;}}
  const sanitized={issuer,subject,unionId,sourceUserId:existing.rows[0]?.id||null,displayName:String(profile.nickname||'微信用户').slice(0,80),avatarUrl:String(profile.headimgurl||'').slice(0,1000)};await query('update external_auth_transactions set provider_subject=$2,provider_payload=$3 where id=$1',[transaction.id,subject,JSON.stringify(sanitized)]);const next=new URL('/auth',appBaseUrl(req));next.searchParams.set('wechatLink',transaction.id);next.searchParams.set('redirect',transaction.redirect_path||'/');res.redirect(next.pathname+next.search);
}

export async function verifyMemoryUserPassword(id, password) {
  const user = findMemoryUserById(id);
  if (!user) return false;
  if (!user.password_hash) return true;
  return bcrypt.compare(password || '', user.password_hash);
}
