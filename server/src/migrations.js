import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const dirname = path.dirname(fileURLToPath(import.meta.url));
export const migrationsDir = path.resolve(dirname, '../../database/migrations');
export const migrationChecksum = (sql) => createHash('sha256').update(sql).digest('hex');

export async function listMigrationFiles(directory = migrationsDir) {
  const entries = await fs.readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return entries.filter((entry) => entry.isFile() && /^\d+_.+\.sql$/.test(entry.name)).map((entry) => entry.name).sort();
}

export async function applyMigrations(pool, directory = migrationsDir) {
  await pool.query(
    'create table if not exists schema_migrations (version text primary key, checksum text not null, applied_at timestamptz not null default now())',
  );
  const files = await listMigrationFiles(directory);
  for (const version of files) {
    const sql = await fs.readFile(path.join(directory, version), 'utf8');
    const checksum = migrationChecksum(sql);
    const existing = await pool.query('select checksum from schema_migrations where version=$1', [version]);
    if (existing.rowCount) {
      if (existing.rows[0].checksum !== checksum) throw new Error('Migration checksum mismatch: ' + version);
      continue;
    }
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('select pg_advisory_xact_lock($1)', [246813579]);
      const raced = await client.query('select checksum from schema_migrations where version=$1', [version]);
      if (!raced.rowCount) {
        await client.query(sql);
        await client.query('insert into schema_migrations(version,checksum) values($1,$2)', [version, checksum]);
      } else if (raced.rows[0].checksum !== checksum) throw new Error('Migration checksum mismatch: ' + version);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally { client.release(); }
  }
  return files;
}
