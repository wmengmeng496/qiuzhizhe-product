import { randomUUID } from 'node:crypto';
import { ApiError } from './errors.js';
import { revokeUserSessions } from './auth-session.js';

async function moveSimpleRows(client, table, sourceUserId, canonicalUserId) {
  await client.query(`update ${table} set user_id=$2 where user_id=$1`, [sourceUserId, canonicalUserId]);
}

async function mergeContacts(client, sourceUserId, canonicalUserId) {
  const contacts = await client.query('select * from user_contacts where user_id=$1 order by created_at', [sourceUserId]);
  for (const contact of contacts.rows) {
    const conflict = await client.query(
      'select id,user_id from user_contacts where contact_type=$1 and normalized_value=$2 for update',
      [contact.contact_type, contact.normalized_value],
    );
    if (conflict.rowCount && conflict.rows[0].user_id !== sourceUserId) {
      await client.query('delete from user_contacts where id=$1', [contact.id]);
      continue;
    }
    const primary = await client.query(
      'select id from user_contacts where user_id=$1 and contact_type=$2 and is_primary=true limit 1',
      [canonicalUserId, contact.contact_type],
    );
    await client.query('update user_contacts set user_id=$2,is_primary=$3,updated_at=now() where id=$1', [contact.id, canonicalUserId, !primary.rowCount]);
  }
}

async function mergeExternalIdentities(client, sourceUserId, canonicalUserId) {
  const identities = await client.query('select * from external_identities where user_id=$1 order by created_at', [sourceUserId]);
  for (const identity of identities.rows) {
    const conflict = await client.query(
      `select id from external_identities where user_id=$1 and provider=$2 and
       ((issuer=$3 and subject=$4) or ($5::text is not null and union_id=$5)) limit 1`,
      [canonicalUserId, identity.provider, identity.issuer, identity.subject, identity.union_id],
    );
    if (conflict.rowCount) await client.query('delete from external_identities where id=$1', [identity.id]);
    else await client.query('update external_identities set user_id=$2,updated_at=now() where id=$1', [identity.id, canonicalUserId]);
  }
}

async function mergeUsage(client, sourceUserId, canonicalUserId) {
  await client.query(
    `insert into usage_quotas(user_id,period,resume_optimize_used,interview_review_used,career_photo_used,updated_at)
     select $2,period,resume_optimize_used,interview_review_used,career_photo_used,now() from usage_quotas where user_id=$1
     on conflict(user_id,period) do update set
       resume_optimize_used=usage_quotas.resume_optimize_used+excluded.resume_optimize_used,
       interview_review_used=usage_quotas.interview_review_used+excluded.interview_review_used,
       career_photo_used=usage_quotas.career_photo_used+excluded.career_photo_used,updated_at=now()`,
    [sourceUserId, canonicalUserId],
  );
  await client.query('delete from usage_quotas where user_id=$1', [sourceUserId]);
}

async function mergeCredits(client, sourceUserId, canonicalUserId) {
  const source = await client.query('select * from credit_accounts where user_id=$1 for update', [sourceUserId]);
  if (source.rowCount) {
    await client.query(
      `insert into credit_accounts(user_id,balance,lifetime_earned,lifetime_spent)
       values($1,$2,$3,$4) on conflict(user_id) do update set
       balance=credit_accounts.balance+excluded.balance,
       lifetime_earned=credit_accounts.lifetime_earned+excluded.lifetime_earned,
       lifetime_spent=credit_accounts.lifetime_spent+excluded.lifetime_spent,updated_at=now()`,
      [canonicalUserId, source.rows[0].balance, source.rows[0].lifetime_earned, source.rows[0].lifetime_spent],
    );
    await client.query('delete from credit_accounts where user_id=$1', [sourceUserId]);
  }
  await moveSimpleRows(client, 'credit_transactions', sourceUserId, canonicalUserId);
}

export async function mergeUserAccounts(client, { sourceUserId, canonicalUserId, evidence = {}, initiatedBy = 'wechat_verified_phone' }) {
  if (!sourceUserId || !canonicalUserId || sourceUserId === canonicalUserId) return { merged: false, canonicalUserId };
  const locked = await client.query('select id,status,plan from users where id=any($1::uuid[]) order by id for update', [[sourceUserId, canonicalUserId]]);
  if (locked.rowCount !== 2) throw new ApiError(404, '待合并账号不存在');
  const existing = await client.query(
    "select id from account_merge_records where source_user_id=$1 and canonical_user_id=$2 and status='completed' limit 1",
    [sourceUserId, canonicalUserId],
  );
  if (existing.rowCount) return { merged: false, canonicalUserId, mergeId: existing.rows[0].id };
  const planRank = { free: 0, pro: 1, ultimate: 2 };
  const sourceUser = locked.rows.find((row) => row.id === sourceUserId);
  const canonicalUser = locked.rows.find((row) => row.id === canonicalUserId);
  const mergedPlan = planRank[sourceUser.plan] > planRank[canonicalUser.plan] ? sourceUser.plan : canonicalUser.plan;
  const mergeId = randomUUID();
  await client.query(
    `insert into account_merge_records(id,source_user_id,canonical_user_id,status,evidence,conflict_resolution,idempotency_key,initiated_by)
     values($1,$2,$3,'pending',$4,$5,$6,$7)`,
    [mergeId, sourceUserId, canonicalUserId, JSON.stringify(evidence), JSON.stringify({ canonicalAccount: 'verified_phone_owner' }), `wechat:${sourceUserId}:${canonicalUserId}`, initiatedBy],
  );

  await revokeUserSessions(client, sourceUserId, { reason: 'account_merged' });
  await client.query('update users set plan=$2,updated_at=now() where id=$1', [canonicalUserId, mergedPlan]);
  await client.query('update auth_challenges set consumed_at=now() where user_id=$1 and consumed_at is null', [sourceUserId]);
  await client.query('update oauth_tokens set revoked_at=coalesce(revoked_at,now()) where user_id=$1', [sourceUserId]);
  await mergeContacts(client, sourceUserId, canonicalUserId);
  await mergeExternalIdentities(client, sourceUserId, canonicalUserId);
  await mergeUsage(client, sourceUserId, canonicalUserId);
  await mergeCredits(client, sourceUserId, canonicalUserId);
  for (const table of ['user_consents','resume_optimizations','ats_assessments','app_events','user_social_accounts','oauth_authorization_codes','oauth_tokens','orders','interview_reviews','user_sessions']) {
    await moveSimpleRows(client, table, sourceUserId, canonicalUserId);
  }
  await client.query('update admin_recovery_requests set target_user_id=$2 where target_user_id=$1', [sourceUserId, canonicalUserId]);
  await client.query(
    `update users set email=null,phone=null,status='closed',auth_version=auth_version+1,
     security_version=security_version+1,updated_at=now() where id=$1`,
    [sourceUserId],
  );
  await client.query('update account_merge_records set status=\'completed\',completed_at=now() where id=$1', [mergeId]);
  return { merged: true, canonicalUserId, mergeId };
}
