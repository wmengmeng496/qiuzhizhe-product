import { randomBytes } from 'node:crypto';
import { hashSecret } from './identity.js';

export const USER_SESSION_COOKIE = 'zhiyin_session';
export function parseCookies(header = '') {
  return Object.fromEntries(String(header).split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const index = part.indexOf('=');
    return index < 0 ? [part, ''] : [decodeURIComponent(part.slice(0, index)), decodeURIComponent(part.slice(index + 1))];
  }));
}
export function sessionTokenFromRequest(req) {
  const auth = String(req.headers?.authorization || '');
  if (auth.startsWith('Session ')) return auth.slice(8);
  return parseCookies(req.headers?.cookie || '')[USER_SESSION_COOKIE] || '';
}
export function buildSessionCookie(token, { maxAge = 30 * 24 * 3600, secure = process.env.NODE_ENV === 'production' } = {}) {
  return USER_SESSION_COOKIE + '=' + encodeURIComponent(token) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + (secure ? '; Secure' : '');
}
export function clearSessionCookie({ secure = process.env.NODE_ENV === 'production' } = {}) {
  return USER_SESSION_COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' + (secure ? '; Secure' : '');
}
export function createOpaqueToken() { return randomBytes(32).toString('base64url'); }
export async function createUserSession(client, { userId, req = {}, idleMs = 7 * 24 * 3600000, absoluteMs = 30 * 24 * 3600000 }) {
  const token = createOpaqueToken(); const now = Date.now();
  const result = await client.query(`insert into user_sessions(user_id,token_hash,device_name,ip,user_agent,idle_expires_at,absolute_expires_at)
    values($1,$2,$3,$4,$5,$6,$7) returning id,created_at,idle_expires_at,absolute_expires_at`,
    [userId,hashSecret(token),String(req.headers?.['user-agent']||'').slice(0,120),req.ip||'',req.headers?.['user-agent']||'',new Date(now+idleMs),new Date(now+absoluteMs)]);
  return { token, ...result.rows[0] };
}
export async function resolveUserSession(client, token) {
  if (!token) return null;
  const result = await client.query(`select s.*,u.email,u.phone,u.display_name,u.plan,u.status,u.auth_version,u.security_version,u.created_at,p.must_change,p.temporary_expires_at
    from user_sessions s join users u on u.id=s.user_id left join password_credentials p on p.user_id=u.id where s.token_hash=$1 and s.revoked_at is null and s.idle_expires_at>now()
    and s.absolute_expires_at>now() and u.status='active' and (coalesce(p.must_change,false)=false or p.temporary_expires_at is null or p.temporary_expires_at>now()) limit 1`, [hashSecret(token)]);
  if (!result.rowCount) return null;
  await client.query("update user_sessions set last_seen_at=now(),idle_expires_at=least(absolute_expires_at,now()+interval '7 days') where id=$1", [result.rows[0].id]);
  return result.rows[0];
}
export async function revokeUserSessions(client, userId, { exceptSessionId = null, reason = 'security_change', invalidateLegacyJwt = true } = {}) {
  const result = await client.query('update user_sessions set revoked_at=now(),revoke_reason=$2 where user_id=$1 and revoked_at is null and ($3::uuid is null or id<>$3)', [userId,reason,exceptSessionId]);
  await client.query('update oauth_tokens set revoked_at=now() where user_id=$1 and revoked_at is null', [userId]);
  if (invalidateLegacyJwt) await client.query('update users set auth_version=auth_version+1,security_version=security_version+1,updated_at=now() where id=$1', [userId]);
  return result.rowCount;
}
export async function listUserSessions(client, userId) {
  const result = await client.query(`select id,device_name,ip,user_agent,last_seen_at,created_at,absolute_expires_at from user_sessions
    where user_id=$1 and revoked_at is null and absolute_expires_at>now() order by last_seen_at desc`, [userId]);
  return result.rows;
}
