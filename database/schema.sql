create table if not exists optimization_records (
  id bigserial primary key,
  role text not null,
  keywords text[] not null default '{}',
  match_score integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  phone text unique,
  password_hash text,
  display_name text,
  plan text not null default 'free',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table users add column if not exists phone text;
alter table users add column if not exists password_hash text;
alter table users add column if not exists updated_at timestamptz not null default now();
alter table users add column if not exists auth_version integer not null default 0;
create unique index if not exists users_phone_unique on users (phone) where phone is not null;

create table if not exists user_consents (
  id bigserial primary key,
  user_id uuid not null references users(id) on delete cascade,
  agreement_version text not null,
  terms_accepted boolean not null default false,
  privacy_accepted boolean not null default false,
  ip_address text,
  user_agent text,
  accepted_at timestamptz not null default now()
);

create index if not exists user_consents_user_id_idx on user_consents (user_id);

create table if not exists usage_quotas (
  user_id uuid not null references users(id) on delete cascade,
  period text not null,
  resume_optimize_used integer not null default 0 check (resume_optimize_used >= 0),
  interview_review_used integer not null default 0 check (interview_review_used >= 0),
  career_photo_used integer not null default 0 check (career_photo_used >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, period)
);

alter table usage_quotas add column if not exists career_photo_used integer not null default 0;

create table if not exists resume_optimizations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  job_title text,
  company text,
  job_requirements text not null,
  resume_content text not null,
  optimize_mode text not null,
  model text not null,
  optimized_content text not null,
  highlighted_content text,
  keywords jsonb not null default '[]'::jsonb,
  improvements jsonb not null default '[]'::jsonb,
  match_score integer not null default 0,
  ats_analysis jsonb not null default '{}'::jsonb,
  status text not null default 'completed',
  created_at timestamptz not null default now()
);
alter table resume_optimizations add column if not exists ats_analysis jsonb not null default '{}'::jsonb;

create index if not exists resume_optimizations_user_created_idx
  on resume_optimizations (user_id, created_at desc);

create table if not exists ats_assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  job_title text,
  company text,
  job_requirements text not null,
  resume_content text not null,
  model text not null,
  overall_score integer not null default 0 check (overall_score between 0 and 100),
  report jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists ats_assessments_user_created_idx
  on ats_assessments (user_id, created_at desc);

create table if not exists ai_provider_configs (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  name text not null,
  base_url text not null,
  default_model text not null,
  api_key_encrypted text not null default '',
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists job_categories (
  id text primary key,
  name text not null,
  description text not null default '',
  common_keywords jsonb not null default '[]'::jsonb,
  enabled boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists job_roles (
  id text primary key,
  category_id text not null references job_categories(id) on delete restrict,
  name text not null,
  description text not null default '',
  aliases jsonb not null default '[]'::jsonb,
  keywords jsonb not null default '[]'::jsonb,
  enabled boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists job_roles_category_idx on job_roles(category_id, sort_order);

create table if not exists ats_rule_sets (
  id text primary key,
  category_id text not null references job_categories(id) on delete restrict,
  dimensions jsonb not null default '{}'::jsonb,
  impact_patterns jsonb not null default '[]'::jsonb,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists credit_accounts (
  user_id uuid primary key references users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  lifetime_earned integer not null default 0 check (lifetime_earned >= 0),
  lifetime_spent integer not null default 0 check (lifetime_spent >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists credit_transactions (
  id bigserial primary key,
  user_id uuid not null references users(id) on delete cascade,
  amount integer not null,
  balance_after integer not null check (balance_after >= 0),
  transaction_type text not null,
  reason text not null,
  reference_type text,
  reference_id text,
  created_at timestamptz not null default now()
);
create index if not exists credit_transactions_user_created_idx on credit_transactions(user_id, created_at desc);

create table if not exists app_events (
  id bigserial primary key,
  user_id uuid references users(id) on delete set null,
  event_type text not null,
  entity_type text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);

create table if not exists user_social_accounts (
  id bigserial primary key,
  user_id uuid not null references users(id) on delete cascade,
  provider text not null,
  provider_user_id text not null,
  union_id text,
  nickname text,
  avatar_url text,
  raw_profile jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_user_id)
);
create index if not exists user_social_accounts_user_id_idx on user_social_accounts (user_id);


create table if not exists oauth_clients (
  client_id text primary key,
  client_secret_hash text not null,
  client_name text not null,
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);

create table if not exists oauth_authorization_codes (
  id bigserial primary key,
  code_hash text unique not null,
  client_id text not null references oauth_clients(client_id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  redirect_uri text not null,
  scope text not null,
  code_challenge text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists oauth_authorization_codes_lookup_idx
  on oauth_authorization_codes (client_id, code_hash);

create table if not exists oauth_tokens (
  id bigserial primary key,
  client_id text not null references oauth_clients(client_id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  access_token_hash text unique not null,
  refresh_token_hash text unique not null,
  scope text not null,
  access_expires_at timestamptz not null,
  refresh_expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists oauth_tokens_user_client_idx on oauth_tokens (user_id, client_id);

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  plan text not null check (plan in ('pro', 'ultimate')),
  billing_cycle text not null check (billing_cycle in ('monthly', 'yearly')),
  amount integer not null check (amount >= 0),
  currency text not null default 'CNY',
  provider text not null default 'manual',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  contact text,
  remark text,
  admin_note text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_user_created_idx on orders (user_id, created_at desc);
create index if not exists orders_status_idx on orders (status);

create table if not exists interview_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  company text not null,
  position text not null,
  industry text not null default '其他',
  interview_date date not null,
  model text not null,
  overall_rating integer not null default 0 check (overall_rating between 0 and 100),
  summary text not null default '',
  improvements jsonb not null default '[]'::jsonb,
  status text not null default 'completed',
  created_at timestamptz not null default now()
);
create index if not exists interview_reviews_user_created_idx on interview_reviews (user_id, created_at desc);

create table if not exists interview_review_questions (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references interview_reviews(id) on delete cascade,
  question text not null,
  answer text not null,
  score integer not null default 0 check (score between 0 and 100),
  analysis text not null default '',
  suggestion text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists interview_review_questions_review_created_idx
  on interview_review_questions (review_id, created_at asc);
