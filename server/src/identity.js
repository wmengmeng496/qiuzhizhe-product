import bcrypt from 'bcryptjs';
import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { ApiError } from './errors.js';

const COMMON_PASSWORDS = new Set(['1234567890','password123','qwerty12345','abc1234567','1111111111']);
export function normalizeContact(type, value) {
  const raw = String(value || '').trim();
  if (type === 'phone') {
    const normalized = raw.replace(/[\s-]/g, '');
    if (!/^1[3-9]\d{9}$/.test(normalized)) throw new ApiError(400, '请输入有效的 11 位手机号');
    return normalized;
  }
  if (type === 'email') {
    const normalized = raw.toLowerCase();
    if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new ApiError(400, '请输入有效的邮箱地址');
    return normalized;
  }
  throw new ApiError(400, '不支持的联系方式类型');
}
export function maskContact(type, value) {
  const normalized = normalizeContact(type, value);
  if (type === 'phone') return normalized.slice(0, 3) + '****' + normalized.slice(-4);
  const [local, domain] = normalized.split('@');
  return (local.length <= 2 ? local[0] + '*' : local.slice(0, 2) + '*'.repeat(Math.min(4, local.length - 2))) + '@' + domain;
}
export function validatePassword(password) {
  const value = String(password || '');
  if (value.length < 10 || value.length > 128) throw new ApiError(400, '密码需为 10-128 位');
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) throw new ApiError(400, '密码必须同时包含字母和数字');
  if (COMMON_PASSWORDS.has(value.toLowerCase())) throw new ApiError(400, '该密码过于常见，请更换更安全的密码');
  return value;
}
export const hashSecret = (value) => createHash('sha256').update(String(value)).digest('hex');
export function safeHashEqual(left, right) {
  const a = Buffer.from(String(left)); const b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
}
export const generateCode = () => String(randomInt(100000, 1000000));
export async function hashPassword(password) { return bcrypt.hash(validatePassword(password), 12); }
export async function verifyPassword(password, hash) { return Boolean(hash) && bcrypt.compare(String(password || ''), hash); }

export async function findUserByContact(client, type, value, { verifiedOnly = true } = {}) {
  const normalized = normalizeContact(type, value);
  const result = await client.query(
    `select u.*, c.verified_at from user_contacts c join users u on u.id=c.user_id
     where c.contact_type=$1 and c.normalized_value=$2 and ($3::boolean=false or c.verified_at is not null) limit 1`,
    [type, normalized, verifiedOnly],
  );
  return result.rows[0] || null;
}
export async function upsertVerifiedContact(client, { userId, type, value, primary = true }) {
  const normalized = normalizeContact(type, value);
  let result = await client.query(
    `insert into user_contacts(user_id,contact_type,contact_value,normalized_value,is_primary,verified_at)
     values($1,$2,$3,$4,$5,now())
     on conflict(contact_type,normalized_value) do nothing returning *`, [userId,type,normalized,normalized,primary],
  );
  if (!result.rowCount) {
    result = await client.query('select * from user_contacts where contact_type=$1 and normalized_value=$2 for update', [type, normalized]);
    if (!result.rowCount || result.rows[0].user_id !== userId) throw new ApiError(409, '该联系方式已绑定其他账号');
    await client.query('update user_contacts set verified_at=coalesce(verified_at,now()),updated_at=now() where id=$1', [result.rows[0].id]);
  }
  if (primary) await client.query('update user_contacts set is_primary=(id=$2),updated_at=now() where user_id=$1 and contact_type=$3',[userId,result.rows[0].id,type]);
  return result.rows[0];
}
export async function setPasswordCredential(client, { userId, password, mustChange = false, temporaryExpiresAt = null }) {
  const passwordHash = await hashPassword(password);
  await client.query(
    `insert into password_credentials(user_id,password_hash,algorithm,must_change,temporary_expires_at,changed_at)
     values($1,$2,'bcrypt',$3,$4,now()) on conflict(user_id) do update set password_hash=excluded.password_hash,
     algorithm='bcrypt',must_change=excluded.must_change,temporary_expires_at=excluded.temporary_expires_at,changed_at=now(),disabled_at=null`,
    [userId,passwordHash,mustChange,temporaryExpiresAt],
  );
  await client.query('update users set password_hash=$2,auth_version=auth_version+1,security_version=security_version+1,updated_at=now() where id=$1',[userId,passwordHash]);
  return passwordHash;
}
export async function readPasswordCredential(client, userId) {
  const result = await client.query(
    `select coalesce(p.password_hash,u.password_hash) password_hash,p.must_change,p.temporary_expires_at,p.disabled_at
     from users u left join password_credentials p on p.user_id=u.id where u.id=$1`, [userId],
  );
  return result.rows[0] || null;
}
export function newChallengeInput({ channel, destination, purpose, userId = null, req = {}, ttlMs = 300000 }) {
  const code = generateCode();
  return { id: randomUUID(), code, channel, destination: normalizeContact(channel, destination), purpose, userId,
    secretHash: hashSecret(code), expiresAt: new Date(Date.now()+ttlMs), ip:req.ip||'', userAgent:req.headers?.['user-agent']||'' };
}
export async function storeChallenge(client, challenge) {
  await client.query(`insert into auth_challenges(id,channel,destination,purpose,secret_hash,user_id,expires_at,request_ip,user_agent,metadata)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[challenge.id,challenge.channel,challenge.destination,challenge.purpose,challenge.secretHash,challenge.userId,challenge.expiresAt,challenge.ip,challenge.userAgent,JSON.stringify(challenge.metadata || {})]);
}
export async function consumeChallenge(client, { channel, destination, purpose, code }) {
  const normalized = normalizeContact(channel,destination);
  const result = await client.query(`select * from auth_challenges where channel=$1 and destination=$2 and purpose=$3 and consumed_at is null
    and expires_at>now() and attempts<max_attempts order by created_at desc limit 1 for update`,[channel,normalized,purpose]);
  if (!result.rowCount) return null;
  const item=result.rows[0];
  if (!safeHashEqual(item.secret_hash,hashSecret(code))) { await client.query('update auth_challenges set attempts=attempts+1 where id=$1',[item.id]); return null; }
  await client.query('update auth_challenges set consumed_at=now() where id=$1',[item.id]);
  return item;
}
