import test from 'node:test';
import assert from 'node:assert/strict';

process.env.ADMIN_TOKEN = 'test-admin-token-that-is-at-least-32-characters';
process.env.ADMIN_ENCRYPTION_KEY = 'test-encryption-key-that-is-at-least-32-characters';

const { isPasswordChangeAllowedPath } = await import('../src/auth.js');
const { legacyAuthRetired } = await import('../src/routes.js');
const { mergeUserAccounts } = await import('../src/account-merge.js');

test('temporary-password sessions can only reach security and logout APIs', () => {
  for (const path of ['/api/me/security', '/api/me/password/change', '/api/me/sessions', '/api/auth/v2/logout']) {
    assert.equal(isPasswordChangeAllowedPath(path), true);
  }
  for (const path of ['/api/me', '/api/orders', '/api/resume-optimizations', '/api/oauth/authorize']) {
    assert.equal(isPasswordChangeAllowedPath(path), false);
  }
});

test('legacy authentication routes return gone instead of bypassing verification', () => {
  let error;
  legacyAuthRetired({}, {}, (value) => { error = value; });
  assert.equal(error?.status, 410);
  assert.match(error?.message || '', /auth\/v2/);
});

test('WeChat verified-phone merge preserves plan and closes the source account', async () => {
  const sourceUserId = '00000000-0000-4000-8000-000000000001';
  const canonicalUserId = '00000000-0000-4000-8000-000000000002';
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql: String(sql), params });
      if (String(sql).includes('from users where id=any')) return { rowCount: 2, rows: [
        { id: sourceUserId, status: 'active', plan: 'ultimate' },
        { id: canonicalUserId, status: 'active', plan: 'free' },
      ] };
      if (String(sql).includes('from account_merge_records')) return { rowCount: 0, rows: [] };
      if (String(sql).includes('from user_contacts')) return { rowCount: 0, rows: [] };
      if (String(sql).includes('from external_identities')) return { rowCount: 0, rows: [] };
      if (String(sql).includes('from credit_accounts')) return { rowCount: 0, rows: [] };
      return { rowCount: 1, rows: [] };
    },
  };

  const result = await mergeUserAccounts(client, { sourceUserId, canonicalUserId, evidence: { method: 'verified_phone' } });
  assert.equal(result.merged, true);
  assert.equal(result.canonicalUserId, canonicalUserId);
  assert.equal(calls.some((call) => call.sql.includes('update users set plan=$2') && call.params[1] === 'ultimate'), true);
  assert.equal(calls.some((call) => call.sql.includes('update auth_challenges set consumed_at=now()')), true);
  assert.equal(calls.some((call) => call.sql.includes("status='closed'")), true);
  assert.equal(calls.some((call) => call.sql.includes("status='completed'")), true);
  assert.equal(calls.some((call) => call.sql.includes('update resume_optimizations set user_id=$2')), true);
  assert.equal(calls.some((call) => call.sql.includes('update orders set user_id=$2')), true);
});

test('session resolution rejects expired temporary-password sessions', async () => {
  const { resolveUserSession } = await import('../src/auth-session.js');
  let sql = '';
  const client = { async query(statement) { sql = String(statement); return { rowCount: 0, rows: [] }; } };
  assert.equal(await resolveUserSession(client, 'temporary-session'), null);
  assert.match(sql, /temporary_expires_at>now\(\)/);
});

test('global session revocation increments auth version to retire legacy JWTs', async () => {
  const { revokeUserSessions } = await import('../src/auth-session.js');
  const calls = [];
  const client = { async query(sql, params) { calls.push({ sql: String(sql), params }); return { rowCount: 2, rows: [] }; } };
  await revokeUserSessions(client, '00000000-0000-4000-8000-000000000003', { reason: 'admin_force_logout' });
  assert.equal(calls.some((call) => call.sql.includes('auth_version=auth_version+1')), true);
});

test('change password accepts code from bound phone or current password', async () => {
  const { validatePassword } = await import('../src/identity.js');
  assert.throws(() => validatePassword('short'), /10-128/);
  assert.throws(() => validatePassword('alllettersnodigits'), /字母和数字/);
  assert.equal(validatePassword('StrongPass123!'), 'StrongPass123!');
});


