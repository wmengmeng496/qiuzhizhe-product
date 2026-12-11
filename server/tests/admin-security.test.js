import test from 'node:test';
import assert from 'node:assert/strict';

process.env.ADMIN_TOKEN = 'test-admin-token-that-is-at-least-32-characters';
process.env.ADMIN_ENCRYPTION_KEY = 'test-encryption-key-that-is-at-least-32-characters';
const { maskSecret } = await import('../src/admin-config.js');
const { buildAdminSessionCookie, clearAdminSessionCookie } = await import('../src/admin-auth.js');

test('admin sessions use HttpOnly strict cookies scoped to admin APIs', () => {
  const cookie = buildAdminSessionCookie('secret-token', { secure: true });
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Path=\/api\/admin/);
  assert.match(cookie, /Secure/);
  assert.match(clearAdminSessionCookie({ secure: true }), /Max-Age=0/);
});

test('model secrets are masked and never returned as plaintext', () => {
  const secret = 'sk-production-1234567890abcdef';
  const masked = maskSecret(secret);
  assert.notEqual(masked, secret);
  assert.equal(masked.startsWith('sk-p'), true);
  assert.equal(masked.endsWith('cdef'), true);
  assert.equal(masked.includes('1234567890'), false);
});
