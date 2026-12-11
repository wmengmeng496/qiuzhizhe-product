import { ApiError } from './errors.js';

export async function getCreditAccount(client, userId) {
  const result = await client.query(
    `insert into credit_accounts (user_id, balance) values ($1, 0)
     on conflict (user_id) do update set user_id = excluded.user_id
     returning user_id, balance, lifetime_earned, lifetime_spent, updated_at`,
    [userId],
  );
  return result.rows[0];
}

export async function adjustCredits(client, { userId, amount, type = 'admin_adjustment', reason, referenceType = null, referenceId = null }) {
  const account = await getCreditAccount(client, userId);
  const nextBalance = Number(account.balance) + Number(amount);
  if (nextBalance < 0) throw new ApiError(400, '积分余额不足，不能调整为负数');
  const updated = await client.query(
    `update credit_accounts set balance=$2,
       lifetime_earned=lifetime_earned + case when $3 > 0 then $3 else 0 end,
       lifetime_spent=lifetime_spent + case when $3 < 0 then -$3 else 0 end,
       updated_at=now() where user_id=$1
     returning user_id, balance, lifetime_earned, lifetime_spent, updated_at`,
    [userId, nextBalance, amount],
  );
  await client.query(
    `insert into credit_transactions (user_id, amount, balance_after, transaction_type, reason, reference_type, reference_id)
     values ($1,$2,$3,$4,$5,$6,$7)`,
    [userId, amount, nextBalance, type, reason, referenceType, referenceId],
  );
  return updated.rows[0];
}
