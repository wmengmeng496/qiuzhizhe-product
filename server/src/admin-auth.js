import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { config } from './config.js';
import { hashSecret, validatePassword } from './identity.js';
import { ApiError } from './errors.js';
import { pool } from './db.js';

const ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const ADMIN_SECRET_ALGORITHM = 'aes-256-gcm';
function adminSecretKey() { return createHash('sha256').update(config.adminEncryptionKey).digest(); }
export function encryptAdminSecret(value) {
  const iv = randomBytes(12); const cipher = createCipheriv(ADMIN_SECRET_ALGORITHM, adminSecretKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}
export function decryptAdminSecret(value) {
  const [iv, tag, encrypted] = String(value || '').split('.');
  if (!iv || !tag || !encrypted) throw new ApiError(500, '管理员安全配置损坏');
  const decipher = createDecipheriv(ADMIN_SECRET_ALGORITHM, adminSecretKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64url')), decipher.final()]).toString('utf8');
}
export const ROLE_PERMISSIONS={ support:['users.read','recovery.self_service'], operator:['users.read','users.update','credits.update','recovery.self_service'], security:['users.read','sessions.revoke','recovery.self_service','recovery.temporary.request','recovery.temporary.approve'], super_admin:['*'], auditor:['audit.read','users.read'] };
export function hasAdminPermission(role,permission){const allowed=ROLE_PERMISSIONS[role]||[];return allowed.includes('*')||allowed.includes(permission);}
export function encodeBase32(buffer){let bits='';for(const byte of buffer)bits+=byte.toString(2).padStart(8,'0');let output='';for(let i=0;i<bits.length;i+=5)output+=ALPHABET[parseInt(bits.slice(i,i+5).padEnd(5,'0'),2)];return output;}
export function decodeBase32(value){const clean=String(value||'').toUpperCase().replace(/=+$/,'').replace(/[^A-Z2-7]/g,'');let bits='';for(const char of clean){const index=ALPHABET.indexOf(char);if(index<0)throw new ApiError(400,'无效的 TOTP 密钥');bits+=index.toString(2).padStart(5,'0');}const bytes=[];for(let i=0;i+8<=bits.length;i+=8)bytes.push(parseInt(bits.slice(i,i+8),2));return Buffer.from(bytes);}
export const generateTotpSecret=()=>encodeBase32(randomBytes(20));
export function totpAt(secret,step,digits=6){const buffer=Buffer.alloc(8);buffer.writeBigUInt64BE(BigInt(step));const digest=createHmac('sha1',decodeBase32(secret)).update(buffer).digest();const offset=digest[digest.length-1]&15;const number=(digest.readUInt32BE(offset)&0x7fffffff)%10**digits;return String(number).padStart(digits,'0');}
export function verifyTotp(secret,code,{now=Date.now(),window=1,lastStep=null}={}){const current=Math.floor(now/30000);for(let offset=-window;offset<=window;offset++){const step=current+offset;if(lastStep!=null&&step<=Number(lastStep))continue;if(totpAt(secret,step)===String(code))return step;}return null;}
export const hashAdminPassword=(password)=>bcrypt.hash(validatePassword(password),12);
export const verifyAdminPassword=(password,hash)=>Boolean(hash)&&bcrypt.compare(String(password||''),hash);
export function createAdminChallenge(admin){return jwt.sign({sub:admin.id,purpose:'admin_totp'},config.jwtSecret,{expiresIn:'5m'});}
export function readAdminChallenge(token){const payload=jwt.verify(token,config.jwtSecret);if(payload.purpose!=='admin_totp')throw new ApiError(401,'管理员验证已过期');return payload;}
export function createAdminSessionToken(){return randomBytes(32).toString('base64url');}
export function buildAdminSessionCookie(token, { secure = process.env.NODE_ENV === 'production' } = {}) { return 'zhiyin_admin_session='+encodeURIComponent(token)+'; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=28800'+(secure?'; Secure':''); }
export function clearAdminSessionCookie({ secure = process.env.NODE_ENV === 'production' } = {}) { return 'zhiyin_admin_session=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0'+(secure?'; Secure':''); }
export function adminTokenFromRequest(req){const header=String(req.headers?.['x-admin-session']||'');if(header)return header;const match=String(req.headers?.cookie||'').match(/(?:^|;\s*)zhiyin_admin_session=([^;]+)/);return match?decodeURIComponent(match[1]):'';}
export async function createAdminSession(client,{adminId,req={},idleMs=30*60000,absoluteMs=8*3600000}){const token=createAdminSessionToken();const now=Date.now();const result=await client.query(`insert into admin_sessions(admin_id,token_hash,ip,user_agent,idle_expires_at,absolute_expires_at) values($1,$2,$3,$4,$5,$6) returning id`,[adminId,hashSecret(token),req.ip||'',req.headers?.['user-agent']||'',new Date(now+idleMs),new Date(now+absoluteMs)]);return {token,id:result.rows[0].id};}
export function requireAdminPermission(permission) { return (req, _res, next) => { if (!req.admin || !hasAdminPermission(req.admin.role, permission)) { next(new ApiError(403, '无权执行该操作')); return; } next(); }; }
export function requireAdminSession(permission){return async(req,res,next)=>{try{const token=adminTokenFromRequest(req);if(!token)throw new ApiError(401,'请先登录管理后台');const result=await pool.query(`select s.id session_id,a.id,a.username,a.display_name,a.role,a.status from admin_sessions s join admin_accounts a on a.id=s.admin_id where s.token_hash=$1 and s.revoked_at is null and s.idle_expires_at>now() and s.absolute_expires_at>now() and a.status='active'`,[hashSecret(token)]);if(!result.rowCount)throw new ApiError(401,'管理员登录已过期');const admin=result.rows[0];if(permission&&!hasAdminPermission(admin.role,permission))throw new ApiError(403,'无权执行该操作');req.admin=admin;await pool.query("update admin_sessions set last_seen_at=now(),idle_expires_at=least(absolute_expires_at,now()+interval '30 minutes') where id=$1",[admin.session_id]);next();}catch(error){next(error);}};}
export async function recordAdminAudit(client,{req,action,targetType=null,targetId=null,reason='',approvalRequestId=null,before={},after={}}){await client.query(`insert into admin_audit_events(actor_admin_id,admin_session_id,action,target_type,target_id,reason,approval_request_id,before_state,after_state,request_id,ip,user_agent) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[req.admin?.id||null,req.admin?.session_id||null,action,targetType,targetId,reason,approvalRequestId,JSON.stringify(before),JSON.stringify(after),req.headers?.['x-request-id']||'',req.ip||'',req.headers?.['user-agent']||'']);}
