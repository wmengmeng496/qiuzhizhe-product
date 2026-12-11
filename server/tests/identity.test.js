import test from 'node:test';
import assert from 'node:assert/strict';
import { hashSecret, maskContact, normalizeContact, validatePassword } from '../src/identity.js';
import { buildSessionCookie, createOpaqueToken, parseCookies } from '../src/auth-session.js';
import { generateTotpSecret, hasAdminPermission, totpAt, verifyTotp } from '../src/admin-auth.js';

test('contact normalization and masking are deterministic',()=>{
  assert.equal(normalizeContact('phone','138-0013-8000'),'13800138000');
  assert.equal(normalizeContact('email',' User@Example.COM '),'user@example.com');
  assert.equal(maskContact('phone','13800138000'),'138****8000');
  assert.equal(maskContact('email','person@example.com'),'pe****@example.com');
});
test('password policy requires length letters digits and rejects common values',()=>{
  assert.equal(validatePassword('SecurePass2026'),'SecurePass2026');
  for(const value of ['short1','abcdefghijk','12345678901','password123']) assert.throws(()=>validatePassword(value));
});
test('opaque sessions use hashed storage and HttpOnly cookies',()=>{
  const token=createOpaqueToken(); assert.equal(token.length>=40,true); assert.notEqual(hashSecret(token),token);
  const cookie=buildSessionCookie(token,{secure:true}); assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.equal(parseCookies('a=1; b=hello%20world').b,'hello world');
});
test('TOTP verifies bounded window and rejects replayed step',()=>{
  const secret=generateTotpSecret(); const now=1794876000000; const step=Math.floor(now/30000); const code=totpAt(secret,step);
  assert.equal(verifyTotp(secret,code,{now}),step); assert.equal(verifyTotp(secret,code,{now,lastStep:step}),null);
});
test('admin role permissions enforce least privilege',()=>{
  assert.equal(hasAdminPermission('support','users.read'),true);
  assert.equal(hasAdminPermission('support','credits.update'),false);
  assert.equal(hasAdminPermission('super_admin','anything'),true);
  assert.equal(hasAdminPermission('auditor','users.update'),false);
  assert.equal(hasAdminPermission('operator','models.manage'),false);
});

test('opaque session rows expose the user id rather than the session id',async()=>{
  const { publicUser } = await import('../src/auth.js');
  assert.equal(publicUser({id:'session-id',user_id:'user-id',email:'u@example.com'}).id,'user-id');
});
