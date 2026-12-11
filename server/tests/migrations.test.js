import test from 'node:test';
import assert from 'node:assert/strict';
import { listMigrationFiles, migrationChecksum } from '../src/migrations.js';

test('identity migrations are ordered and checksummed',async()=>{
  const files=await listMigrationFiles();
  assert.deepEqual(files,[...files].sort());
  assert.equal(files.includes('001_identity_foundation.sql'),true);
  assert.match(migrationChecksum('select 1'),/^[a-f0-9]{64}$/);
});
