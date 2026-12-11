import crypto from 'node:crypto';
import { config } from './config.js';
import { query } from './db.js';

const ALGORITHM = 'aes-256-gcm';
const key = () => crypto.createHash('sha256').update(config.adminEncryptionKey).digest();

function encrypt(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), encrypted.toString('base64')].join('.');
}

function decrypt(value) {
  const [iv, tag, encrypted] = String(value || '').split('.');
  if (!iv || !tag || !encrypted) return '';
  const decipher = crypto.createDecipheriv(ALGORITHM, key(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64')), decipher.final()]).toString('utf8');
}

export function maskSecret(value) {
  if (!value) return '';
  if (value.length <= 8) return '********';
  return value.slice(0, 4) + '*'.repeat(Math.min(12, value.length - 8)) + value.slice(-4);
}

export async function listModelConfigs() {
  const result = await query(
    `select id, provider, name, base_url, default_model, enabled, api_key_encrypted, created_at, updated_at
     from ai_provider_configs order by created_at asc`,
  );
  return result.rows.map(({ api_key_encrypted: encryptedKey, ...row }) => {
    let apiKey = '';
    try { apiKey = decrypt(encryptedKey); } catch {}
    return { ...row, apiKeyConfigured: Boolean(apiKey), apiKeyMasked: maskSecret(apiKey) };
  });
}

export async function saveModelConfig(input, client = { query }) {
  const encryptedKey = input.apiKey ? encrypt(input.apiKey) : null;
  const result = await client.query(
    `insert into ai_provider_configs (id, provider, name, base_url, default_model, api_key_encrypted, enabled)
     values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, coalesce($6, ''), $7)
     on conflict (id) do update set
       provider = excluded.provider, name = excluded.name, base_url = excluded.base_url,
       default_model = excluded.default_model,
       api_key_encrypted = case when $6 is null then ai_provider_configs.api_key_encrypted else excluded.api_key_encrypted end,
       enabled = excluded.enabled, updated_at = now()
     returning id, provider, name, base_url, default_model, enabled, created_at, updated_at`,
    [input.id || null, input.provider, input.name, input.baseUrl, input.defaultModel, encryptedKey, input.enabled],
  );
  return result.rows[0];
}

export async function getActiveModelConfig() {
  try {
    const result = await query(
      `select provider, base_url, default_model, api_key_encrypted
       from ai_provider_configs where enabled = true order by updated_at desc limit 1`,
    );
    if (!result.rowCount) return null;
    return {
      provider: result.rows[0].provider,
      baseUrl: result.rows[0].base_url,
      defaultModel: result.rows[0].default_model,
      apiKey: decrypt(result.rows[0].api_key_encrypted),
    };
  } catch {
    return null;
  }
}
