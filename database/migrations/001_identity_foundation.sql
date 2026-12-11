-- Unified identity, sessions, and administrator security foundation.
alter table users alter column email drop not null;
alter table users add column if not exists status text not null default 'active';
alter table users add column if not exists security_version integer not null default 0;
alter table users add column if not exists last_login_at timestamptz;
do $$ begin
  alter table users add constraint users_status_check check (status in ('active','suspended','closed'));
exception when duplicate_object then null; end $$;

create table if not exists user_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  contact_type text not null check (contact_type in ('phone','email')),
  contact_value text not null,
  normalized_value text not null,
  is_primary boolean not null default false,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (contact_type, normalized_value)
);
create index if not exists user_contacts_user_idx on user_contacts(user_id);
create unique index if not exists user_contacts_one_primary_per_type_idx on user_contacts(user_id, contact_type) where is_primary;

insert into user_contacts (user_id, contact_type, contact_value, normalized_value, is_primary)
select id, 'phone', phone, phone, true from users where phone is not null and phone <> ''
on conflict (contact_type, normalized_value) do nothing;
insert into user_contacts (user_id, contact_type, contact_value, normalized_value, is_primary)
select id, 'email', email, lower(email), true from users
where email is not null and email <> '' and email not like '%@phone.local' and email not like 'wechat_%@wechat.local'
on conflict (contact_type, normalized_value) do nothing;

create table if not exists password_credentials (
  user_id uuid primary key references users(id) on delete cascade,
  password_hash text not null,
  algorithm text not null default 'bcrypt',
  must_change boolean not null default false,
  temporary_expires_at timestamptz,
  changed_at timestamptz not null default now(),
  disabled_at timestamptz
);
insert into password_credentials (user_id, password_hash, algorithm, changed_at)
select id, password_hash, 'bcrypt', coalesce(updated_at, created_at, now()) from users where password_hash is not null
on conflict (user_id) do nothing;

create table if not exists external_identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  provider text not null,
  issuer text not null default '',
  subject text not null,
  union_id text,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(provider, issuer, subject)
);
create index if not exists external_identities_user_idx on external_identities(user_id);
create unique index if not exists external_identities_union_idx on external_identities(provider, union_id) where union_id is not null;
insert into external_identities (user_id, provider, issuer, subject, union_id, display_name, avatar_url, created_at, updated_at)
select user_id, provider, '', provider_user_id, union_id, nickname, avatar_url, created_at, updated_at
from user_social_accounts on conflict (provider, issuer, subject) do nothing;

create table if not exists auth_challenges (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('phone','email','wechat','admin')),
  destination text not null,
  purpose text not null,
  secret_hash text not null,
  user_id uuid references users(id) on delete cascade,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  request_ip text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists auth_challenges_lookup_idx on auth_challenges(channel, destination, purpose, created_at desc);

create table if not exists external_auth_transactions (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  state_hash text not null unique,
  redirect_path text not null default '/',
  browser_nonce_hash text not null,
  provider_subject text,
  provider_payload jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  device_name text,
  ip text,
  user_agent text,
  last_seen_at timestamptz not null default now(),
  idle_expires_at timestamptz not null,
  absolute_expires_at timestamptz not null,
  revoked_at timestamptz,
  revoke_reason text,
  created_at timestamptz not null default now()
);
create index if not exists user_sessions_user_active_idx on user_sessions(user_id, created_at desc) where revoked_at is null;

create table if not exists account_merge_records (
  id uuid primary key default gen_random_uuid(),
  source_user_id uuid not null,
  canonical_user_id uuid not null references users(id) on delete restrict,
  status text not null check (status in ('pending','completed','failed')),
  evidence jsonb not null default '{}'::jsonb,
  conflict_resolution jsonb not null default '{}'::jsonb,
  idempotency_key text not null unique,
  initiated_by text not null,
  error_message text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists admin_accounts (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  display_name text not null,
  password_hash text not null,
  role text not null check (role in ('support','operator','security','super_admin','auditor')),
  totp_secret_encrypted text,
  totp_enabled boolean not null default false,
  last_totp_step bigint,
  status text not null default 'active' check (status in ('active','suspended')),
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists admin_sessions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references admin_accounts(id) on delete cascade,
  token_hash text not null unique,
  ip text,
  user_agent text,
  last_seen_at timestamptz not null default now(),
  idle_expires_at timestamptz not null,
  absolute_expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists admin_sessions_admin_idx on admin_sessions(admin_id, created_at desc);

create table if not exists admin_recovery_requests (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references users(id) on delete cascade,
  request_type text not null check (request_type in ('self_service','temporary_password')),
  reason text not null,
  ticket_reference text,
  requested_by uuid not null references admin_accounts(id),
  approved_by uuid references admin_accounts(id),
  status text not null default 'pending' check (status in ('pending','approved','rejected','executed','expired')),
  expires_at timestamptz,
  executed_at timestamptz,
  created_at timestamptz not null default now(),
  check (approved_by is null or approved_by <> requested_by)
);

create table if not exists admin_audit_events (
  id bigserial primary key,
  actor_admin_id uuid references admin_accounts(id) on delete set null,
  admin_session_id uuid references admin_sessions(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  reason text,
  approval_request_id uuid references admin_recovery_requests(id) on delete set null,
  before_state jsonb not null default '{}'::jsonb,
  after_state jsonb not null default '{}'::jsonb,
  request_id text,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_events_created_idx on admin_audit_events(created_at desc);
