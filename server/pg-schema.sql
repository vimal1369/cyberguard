create table if not exists companies (
  company_id text primary key,
  name text not null,
  active boolean not null default true,
  join_token text not null default '',
  employee_signup_enabled boolean not null default true
);

create table if not exists users (
  user_id text primary key,
  email text not null unique,
  display_name text not null,
  job_title text not null default '',
  role text not null,
  company_id text not null references companies (company_id),
  password_salt text not null,
  password_hash text not null,
  active boolean not null default true,
  created_at text not null
);

create table if not exists invites (
  token text primary key,
  company_id text not null references companies (company_id),
  role text not null,
  created_at text not null,
  revoked boolean not null default false
);

create table if not exists login_attempts (
  email text primary key,
  count integer not null default 0,
  locked_until bigint not null default 0
);

create table if not exists sessions (
  token text primary key,
  user_id text not null,
  company_id text not null,
  remember boolean not null default false,
  expires_at bigint not null
);

create table if not exists findings (
  company_id text not null,
  finding_key text not null,
  updated_on text not null,
  payload jsonb not null,
  primary key (company_id, finding_key)
);

create table if not exists activity (
  id bigint generated always as identity primary key,
  company_id text not null,
  timestamp text not null,
  payload jsonb not null
);

create index if not exists activity_company_time_idx on activity (company_id, timestamp desc);

create table if not exists import_ledger (
  company_id text not null,
  fingerprint text not null,
  committed_at text not null,
  primary key (company_id, fingerprint)
);
