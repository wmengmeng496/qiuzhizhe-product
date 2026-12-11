import { Router } from 'express';
import { z } from 'zod';
import { recordAdminAudit, requireAdminPermission, requireAdminSession } from './admin-auth.js';
import { asyncHandler, ApiError } from './errors.js';
import { query, withTransaction } from './db.js';
import { adjustCredits } from './credits.js';
import { listModelConfigs, saveModelConfig } from './admin-config.js';
import { listAdminAtsLibrary, refreshAtsLibrary, saveCategory, saveRole, saveRuleSet } from './ats-repository.js';
import { revokeUserSessions } from './auth-session.js';

const router = Router();
router.use(requireAdminSession());

const stringList = z.array(z.string().trim().min(1).max(120)).max(100);
const slug = z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,63}$/);

router.get('/session', (_req, res) => res.json({ success: true, admin: true }));

router.get('/overview', requireAdminPermission('users.read'), asyncHandler(async (_req, res) => {
  const [users, orders, events, optimizations, credits] = await Promise.all([
    query("select count(*)::int total,count(*) filter(where created_at>=now()-interval '7 days')::int new_seven_days,count(*) filter(where status='suspended')::int suspended from users"),
    query("select count(*)::int total,count(*) filter(where status='pending')::int pending,coalesce(sum(amount) filter(where status='approved'),0)::int approved_amount from orders"),
    query("select count(*)::int total,count(*) filter(where created_at>=now()-interval '24 hours')::int last_day from admin_audit_events"),
    query("select count(*)::int total,count(*) filter(where created_at>=now()-interval '7 days')::int last_seven_days from resume_optimizations"),
    query('select coalesce(sum(balance),0)::int balance,coalesce(sum(lifetime_spent),0)::int spent from credit_accounts'),
  ]);
  res.json({ success: true, overview: { users: users.rows[0], orders: orders.rows[0], audit: events.rows[0], optimizations: optimizations.rows[0], credits: credits.rows[0] } });
}));

router.get('/models', requireAdminPermission('users.read'), asyncHandler(async (_req, res) => {
  res.json({ success: true, items: await listModelConfigs() });
}));

router.put('/models', requireAdminPermission('models.manage'), asyncHandler(async (req, res) => {
  const input = z.object({
    id: z.string().uuid().optional(),
    provider: z.enum(['openai', 'generic-chat-completion-api', 'toapis']),
    name: z.string().trim().min(2).max(80),
    baseUrl: z.string().url().max(500),
    defaultModel: z.string().trim().min(1).max(120),
    apiKey: z.string().trim().min(8).max(1000).optional().or(z.literal('')),
    enabled: z.boolean().default(true),
  }).parse(req.body);
  const saved = await withTransaction(async (client) => {
    const before = input.id ? (await client.query('select id,provider,name,base_url,default_model,enabled from ai_provider_configs where id=$1 for update', [input.id])).rows[0] || {} : {};
    const item = await saveModelConfig({ ...input, apiKey: input.apiKey || undefined }, client);
    await recordAdminAudit(client, { req, action: 'model_config.updated', targetType: 'ai_provider', targetId: item.id, before, after: item });
    return item;
  });
  res.json({ success: true, item: saved });
}));

router.get('/ats-library', requireAdminPermission('users.read'), asyncHandler(async (_req, res) => {
  res.json({ success: true, library: await listAdminAtsLibrary() });
}));

router.put('/ats-library/categories/:id', requireAdminPermission('users.update'), asyncHandler(async (req, res) => {
  const id = slug.parse(req.params.id);
  const input = z.object({ name: z.string().trim().min(1).max(80), description: z.string().trim().max(500).default(''), commonKeywords: stringList, enabled: z.boolean(), sortOrder: z.number().int().min(0).max(9999).default(0) }).parse(req.body);
  await withTransaction(async (client) => {
    const before = (await client.query('select * from job_categories where id=$1 for update', [id])).rows[0] || {};
    await saveCategory({ id, ...input }, client, false);
    await recordAdminAudit(client, { req, action: 'ats.category.updated', targetType: 'job_category', targetId: id, before, after: input });
  });
  await refreshAtsLibrary();
  res.json({ success: true, library: await listAdminAtsLibrary() });
}));

router.put('/ats-library/roles/:id', requireAdminPermission('users.update'), asyncHandler(async (req, res) => {
  const id = slug.parse(req.params.id);
  const input = z.object({ categoryId: slug, name: z.string().trim().min(1).max(80), description: z.string().trim().max(500).default(''), aliases: stringList, keywords: stringList, enabled: z.boolean(), sortOrder: z.number().int().min(0).max(9999).default(0) }).parse(req.body);
  await withTransaction(async (client) => {
    const before = (await client.query('select * from job_roles where id=$1 for update', [id])).rows[0] || {};
    await saveRole({ id, ...input }, client, false);
    await recordAdminAudit(client, { req, action: 'ats.role.updated', targetType: 'job_role', targetId: id, before, after: input });
  });
  await refreshAtsLibrary();
  res.json({ success: true, library: await listAdminAtsLibrary() });
}));

router.put('/ats-library/rules/:id', requireAdminPermission('users.update'), asyncHandler(async (req, res) => {
  const id = slug.parse(req.params.id);
  const dimension = z.object({ label: z.string().trim().min(1).max(80), weight: z.number().int().min(0).max(100) });
  const input = z.object({ categoryId: slug, dimensions: z.record(z.string(), dimension), impactPatterns: stringList, enabled: z.boolean() }).superRefine((value, ctx) => {
    if (Object.values(value.dimensions).reduce((sum, item) => sum + item.weight, 0) !== 100) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['dimensions'], message: 'ATS 维度权重总和必须为 100' });
  }).parse(req.body);
  await withTransaction(async (client) => {
    const before = (await client.query('select * from ats_rule_sets where id=$1 for update', [id])).rows[0] || {};
    await saveRuleSet({ id, ...input }, client, false);
    await recordAdminAudit(client, { req, action: 'ats.rules.updated', targetType: 'ats_rule_set', targetId: id, before, after: input });
  });
  await refreshAtsLibrary();
  res.json({ success: true, library: await listAdminAtsLibrary() });
}));

router.get('/users', requireAdminPermission('users.read'), asyncHandler(async (req, res) => {
  const search = String(req.query.search || '').trim();
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));
  const result = await query(
    `select u.id,u.email,u.phone,u.display_name,u.plan,u.status,u.created_at,u.updated_at,u.last_login_at,
       coalesce(c.balance,0)::int credit_balance,coalesce(c.lifetime_earned,0)::int lifetime_earned,
       coalesce(c.lifetime_spent,0)::int lifetime_spent,coalesce(q.resume_optimize_used,0)::int resume_used,
       coalesce(q.interview_review_used,0)::int interview_used,coalesce(q.career_photo_used,0)::int photo_used
     from users u left join credit_accounts c on c.user_id=u.id
     left join usage_quotas q on q.user_id=u.id and q.period=to_char(now(),'YYYY-MM')
     where $1='' or coalesce(u.email,'') ilike '%'||$1||'%' or coalesce(u.phone,'') ilike '%'||$1||'%' or coalesce(u.display_name,'') ilike '%'||$1||'%'
     order by u.created_at desc limit $2`, [search, limit],
  );
  res.json({ success: true, items: result.rows });
}));

router.get('/users/:id/security', requireAdminPermission('users.read'), asyncHandler(async (req, res) => {
  const [user, contacts, identities, sessions] = await Promise.all([
    query('select id,email,phone,display_name,plan,status,created_at,last_login_at from users where id=$1', [req.params.id]),
    query('select contact_type,contact_value,verified_at,is_primary,created_at from user_contacts where user_id=$1 order by contact_type,is_primary desc', [req.params.id]),
    query('select provider,issuer,subject,union_id,display_name,created_at from external_identities where user_id=$1 order by created_at', [req.params.id]),
    query('select id,device_name,ip,last_seen_at,created_at,absolute_expires_at from user_sessions where user_id=$1 and revoked_at is null order by last_seen_at desc', [req.params.id]),
  ]);
  if (!user.rowCount) throw new ApiError(404, '用户不存在');
  res.json({ success: true, user: user.rows[0], contacts: contacts.rows, identities: identities.rows, sessions: sessions.rows });
}));

router.patch('/users/:id/plan', requireAdminPermission('users.update'), asyncHandler(async (req, res) => {
  const input = z.object({ plan: z.enum(['free', 'pro', 'ultimate']), reason: z.string().trim().min(2).max(300).default('后台套餐调整') }).parse(req.body);
  const user = await withTransaction(async (client) => {
    const beforeResult = await client.query('select id,email,display_name,plan,status,created_at from users where id=$1 for update', [req.params.id]);
    if (!beforeResult.rowCount) throw new ApiError(404, '用户不存在');
    const result = await client.query('update users set plan=$1,updated_at=now() where id=$2 returning id,email,display_name,plan,status,created_at', [input.plan, req.params.id]);
    await recordAdminAudit(client, { req, action: 'user.plan.updated', targetType: 'user', targetId: req.params.id, reason: input.reason, before: beforeResult.rows[0], after: result.rows[0] });
    return result.rows[0];
  });
  res.json({ success: true, user });
}));

router.patch('/users/:id/status', requireAdminPermission('users.update'), asyncHandler(async (req, res) => {
  const input = z.object({ status: z.enum(['active', 'suspended']), reason: z.string().trim().min(3).max(500) }).parse(req.body);
  const user = await withTransaction(async (client) => {
    const beforeResult = await client.query('select id,email,phone,display_name,status from users where id=$1 for update', [req.params.id]);
    if (!beforeResult.rowCount) throw new ApiError(404, '用户不存在');
    if (beforeResult.rows[0].status === 'closed') throw new ApiError(409, '已关闭账号不能恢复');
    const result = await client.query('update users set status=$2,security_version=security_version+1,updated_at=now() where id=$1 returning id,email,phone,display_name,status', [req.params.id, input.status]);
    if (input.status === 'suspended') await revokeUserSessions(client, req.params.id, { reason: 'admin_suspended' });
    await recordAdminAudit(client, { req, action: `user.${input.status}`, targetType: 'user', targetId: req.params.id, reason: input.reason, before: beforeResult.rows[0], after: result.rows[0] });
    return result.rows[0];
  });
  res.json({ success: true, user });
}));

router.post('/users/:id/sessions/revoke', requireAdminPermission('sessions.revoke'), asyncHandler(async (req, res) => {
  const input = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);
  const revoked = await withTransaction(async (client) => {
    const user = await client.query('select id,status from users where id=$1 for update', [req.params.id]);
    if (!user.rowCount) throw new ApiError(404, '用户不存在');
    const count = await revokeUserSessions(client, req.params.id, { reason: 'admin_force_logout' });
    await recordAdminAudit(client, { req, action: 'user.sessions.revoked', targetType: 'user', targetId: req.params.id, reason: input.reason, after: { revokedSessions: count } });
    return count;
  });
  res.json({ success: true, revoked });
}));

router.post('/users/:id/credits', requireAdminPermission('credits.update'), asyncHandler(async (req, res) => {
  const input = z.object({ amount: z.number().int().min(-1000000).max(1000000).refine((value) => value !== 0), reason: z.string().trim().min(2).max(300) }).parse(req.body);
  const account = await withTransaction(async (client) => {
    const exists = await client.query('select id from users where id=$1 for update', [req.params.id]);
    if (!exists.rowCount) throw new ApiError(404, '用户不存在');
    const before = await client.query('select balance,lifetime_earned,lifetime_spent from credit_accounts where user_id=$1', [req.params.id]);
    const updated = await adjustCredits(client, { userId: req.params.id, amount: input.amount, reason: input.reason });
    await recordAdminAudit(client, { req, action: 'user.credits.adjusted', targetType: 'user', targetId: req.params.id, reason: input.reason, before: before.rows[0] || {}, after: updated });
    return updated;
  });
  res.json({ success: true, account });
}));

router.get('/credits', requireAdminPermission('users.read'), asyncHandler(async (req, res) => {
  const search = String(req.query.search || '').trim();
  const limit = Math.min(500, Math.max(1, Number(req.query.limit || 100)));
  const result = await query(`select t.id,t.amount,t.balance_after,t.transaction_type,t.reason,t.reference_type,t.reference_id,t.created_at,u.id user_id,u.email,u.display_name from credit_transactions t join users u on u.id=t.user_id where $1='' or coalesce(u.email,'') ilike '%'||$1||'%' or t.reason ilike '%'||$1||'%' or t.transaction_type ilike '%'||$1||'%' order by t.created_at desc limit $2`, [search, limit]);
  res.json({ success: true, items: result.rows });
}));

router.get('/orders', requireAdminPermission('users.read'), asyncHandler(async (req, res) => {
  const search = String(req.query.search || '').trim();
  const result = await query(`select o.*,u.email,u.display_name from orders o join users u on u.id=o.user_id where $1='' or coalesce(u.email,'') ilike '%'||$1||'%' or o.status=$1 order by o.created_at desc limit 200`, [search]);
  res.json({ success: true, items: result.rows });
}));

router.patch('/orders/:id', requireAdminPermission('users.update'), asyncHandler(async (req, res) => {
  const input = z.object({ status: z.enum(['pending', 'approved', 'rejected', 'cancelled']), adminNote: z.string().trim().max(500).default(''), reason: z.string().trim().min(2).max(300).default('后台订单处理') }).parse(req.body);
  const order = await withTransaction(async (client) => {
    const before = await client.query('select * from orders where id=$1 for update', [req.params.id]);
    if (!before.rowCount) throw new ApiError(404, '订单不存在');
    const result = await client.query("update orders set status=$1,admin_note=$2,approved_at=case when $1='approved' then now() else approved_at end,updated_at=now() where id=$3 returning *", [input.status, input.adminNote, req.params.id]);
    if (input.status === 'approved') await client.query('update users set plan=$1,updated_at=now() where id=$2', [result.rows[0].plan, result.rows[0].user_id]);
    await recordAdminAudit(client, { req, action: `order.${input.status}`, targetType: 'order', targetId: req.params.id, reason: input.reason, before: before.rows[0], after: result.rows[0] });
    return result.rows[0];
  });
  res.json({ success: true, order });
}));

router.get('/usage', requireAdminPermission('users.read'), asyncHandler(async (req, res) => {
  const search = String(req.query.search || '').trim();
  const result = await query(`select q.period,q.resume_optimize_used,q.interview_review_used,q.career_photo_used,q.updated_at,u.id user_id,u.email,u.display_name from usage_quotas q join users u on u.id=q.user_id where $1='' or coalesce(u.email,'') ilike '%'||$1||'%' order by q.period desc,q.updated_at desc limit 500`, [search]);
  res.json({ success: true, items: result.rows });
}));

router.get('/events', requireAdminPermission('audit.read'), asyncHandler(async (req, res) => {
  const search = String(req.query.search || '').trim();
  const result = await query(`select e.id,e.action,e.target_type,e.target_id,e.reason,e.before_state,e.after_state,e.ip,e.created_at,a.username actor_username,a.display_name actor_name from admin_audit_events e left join admin_accounts a on a.id=e.actor_admin_id where $1='' or e.action ilike '%'||$1||'%' or coalesce(a.username,'') ilike '%'||$1||'%' or coalesce(e.target_id,'') ilike '%'||$1||'%' order by e.created_at desc limit 500`, [search]);
  res.json({ success: true, items: result.rows });
}));

export default router;
