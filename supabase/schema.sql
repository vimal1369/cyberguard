-- CyberGuard hosted data. Run in the Supabase SQL editor as the project owner.
-- Auth → Providers → Email: turn OFF "Confirm email" so demo and join-link sign-up can sign in immediately.

create extension if not exists pgcrypto;

create table if not exists public.companies (
  company_id text primary key,
  name text not null,
  active boolean not null default true,
  join_token text not null default '',
  employee_signup_enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  display_name text not null,
  job_title text not null default '',
  role text not null check (role in ('admin', 'company_admin', 'company_employee')),
  company_id text not null references public.companies (company_id),
  active_company_id text not null references public.companies (company_id),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.invites (
  token text primary key,
  company_id text not null references public.companies (company_id),
  role text not null check (role in ('company_admin', 'company_employee')),
  created_at timestamptz not null default now(),
  revoked boolean not null default false
);

create table if not exists public.findings (
  company_id text not null references public.companies (company_id),
  finding_key text not null,
  updated_on text not null,
  payload jsonb not null,
  primary key (company_id, finding_key)
);

create table if not exists public.activity (
  id bigint generated always as identity primary key,
  company_id text not null references public.companies (company_id),
  timestamp timestamptz not null default now(),
  payload jsonb not null
);

create index if not exists activity_company_time_idx on public.activity (company_id, timestamp desc);

create table if not exists public.import_ledger (
  company_id text not null references public.companies (company_id),
  fingerprint text not null,
  committed_at text not null,
  primary key (company_id, fingerprint)
);

alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.findings enable row level security;
alter table public.activity enable row level security;

create or replace function public.current_profile()
returns public.profiles
language sql
stable
security definer
set search_path = public
as $$
  select * from public.profiles where user_id = auth.uid() limit 1;
$$;

create or replace function public.data_company_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(p.active_company_id, 'platform'), p.company_id)
  from public.profiles p
  where p.user_id = auth.uid()
  limit 1;
$$;

drop policy if exists companies_select on public.companies;
create policy companies_select on public.companies
  for select to authenticated
  using (
    (select role from public.current_profile()) = 'admin'
    or company_id = (select company_id from public.current_profile())
    or company_id = (select active_company_id from public.current_profile())
  );

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    user_id = auth.uid()
    or (select role from public.current_profile()) = 'admin'
    or (
      (select role from public.current_profile()) = 'company_admin'
      and company_id = (select company_id from public.current_profile())
    )
  );

drop policy if exists invites_select on public.invites;
create policy invites_select on public.invites
  for select to authenticated
  using (
    (select role from public.current_profile()) = 'admin'
    or company_id = (select company_id from public.current_profile())
  );

drop policy if exists findings_all on public.findings;
create policy findings_all on public.findings
  for all to authenticated
  using (company_id = public.data_company_id())
  with check (company_id = public.data_company_id());

drop policy if exists activity_all on public.activity;
create policy activity_all on public.activity
  for all to authenticated
  using (company_id = public.data_company_id())
  with check (company_id = public.data_company_id());

create or replace function public.lookup_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.invites;
  v_company public.companies;
begin
  if p_token is null or length(trim(p_token)) = 0 then
    return null;
  end if;
  select * into v_invite from public.invites where token = trim(p_token) and not revoked;
  if found then
    select * into v_company from public.companies where company_id = v_invite.company_id and active;
    if not found then return null; end if;
    return jsonb_build_object(
      'invite', jsonb_build_object('token', v_invite.token, 'companyId', v_invite.company_id, 'role', v_invite.role, 'createdAt', v_invite.created_at, 'revoked', v_invite.revoked),
      'company', jsonb_build_object('companyId', v_company.company_id, 'name', v_company.name, 'active', v_company.active, 'joinToken', v_company.join_token, 'employeeSignupEnabled', v_company.employee_signup_enabled)
    );
  end if;
  select * into v_company from public.companies
    where join_token = trim(p_token) and active and employee_signup_enabled;
  if not found then return null; end if;
  return jsonb_build_object(
    'invite', jsonb_build_object('token', v_company.join_token, 'companyId', v_company.company_id, 'role', 'company_employee', 'createdAt', v_company.created_at, 'revoked', false),
    'company', jsonb_build_object('companyId', v_company.company_id, 'name', v_company.name, 'active', v_company.active, 'joinToken', v_company.join_token, 'employeeSignupEnabled', v_company.employee_signup_enabled)
  );
end;
$$;

create or replace function public.register_company(p_company_name text, p_display_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_base text;
  v_id text;
  v_token text := encode(gen_random_bytes(16), 'hex');
begin
  if v_uid is null then raise exception 'Sign in required.'; end if;
  if exists (select 1 from public.profiles where user_id = v_uid) then
    raise exception 'This account already belongs to a company.';
  end if;
  if p_company_name is null or length(trim(p_company_name)) = 0 then
    raise exception 'Company name is required.';
  end if;
  if p_display_name is null or length(trim(p_display_name)) = 0 then
    raise exception 'Name is required.';
  end if;
  select email into v_email from auth.users where id = v_uid;
  v_base := trim(both '-' from regexp_replace(lower(trim(p_company_name)), '[^a-z0-9]+', '-', 'g'));
  v_base := substr(coalesce(nullif(v_base, ''), 'company'), 1, 40);
  v_id := v_base;
  if v_id = 'platform' or exists (select 1 from public.companies where company_id = v_id) then
    v_id := v_base || '-' || substr(encode(gen_random_bytes(3), 'hex'), 1, 6);
  end if;
  insert into public.companies (company_id, name, active, join_token, employee_signup_enabled)
    values (v_id, trim(p_company_name), true, v_token, true);
  insert into public.invites (token, company_id, role, revoked)
    values (v_token, v_id, 'company_employee', false);
  insert into public.profiles (user_id, email, display_name, job_title, role, company_id, active_company_id, active)
    values (v_uid, lower(v_email), trim(p_display_name), 'Company admin', 'company_admin', v_id, v_id, true);
  return jsonb_build_object('companyId', v_id, 'joinToken', v_token, 'name', trim(p_company_name));
end;
$$;

create or replace function public.join_invite(p_token text, p_display_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_found jsonb;
  v_role text;
  v_company_id text;
  v_enabled boolean;
begin
  if v_uid is null then raise exception 'Sign in required.'; end if;
  if exists (select 1 from public.profiles where user_id = v_uid) then
    raise exception 'This account already belongs to a company.';
  end if;
  v_found := public.lookup_invite(p_token);
  if v_found is null then raise exception 'This company link is invalid or has been revoked.'; end if;
  v_role := v_found->'invite'->>'role';
  v_company_id := v_found->'invite'->>'companyId';
  v_enabled := (v_found->'company'->>'employeeSignupEnabled')::boolean;
  if v_role = 'company_employee' and not v_enabled then
    raise exception 'This company is not accepting employee sign-ups. Ask an admin to add you.';
  end if;
  select email into v_email from auth.users where id = v_uid;
  insert into public.profiles (user_id, email, display_name, job_title, role, company_id, active_company_id, active)
    values (
      v_uid,
      lower(v_email),
      trim(p_display_name),
      case when v_role = 'company_admin' then 'Company admin' else 'Company employee' end,
      v_role,
      v_company_id,
      v_company_id,
      true
    );
end;
$$;

create or replace function public.provision_user(
  p_user_id uuid,
  p_email text,
  p_display_name text,
  p_role text,
  p_company_id text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
begin
  select * into v_actor from public.current_profile();
  if not found or not v_actor.active then raise exception 'You do not have permission to create this user.'; end if;
  if v_actor.role = 'company_admin' then
    if p_company_id is distinct from v_actor.company_id then
      raise exception 'Company admins can only add users in their own company.';
    end if;
    if p_role = 'admin' then raise exception 'Only a platform admin can create another platform admin.'; end if;
  elsif v_actor.role <> 'admin' then
    raise exception 'You do not have permission to create this user.';
  end if;
  if p_role not in ('admin', 'company_admin', 'company_employee') then
    raise exception 'Unknown role.';
  end if;
  insert into public.profiles (user_id, email, display_name, job_title, role, company_id, active_company_id, active)
    values (
      p_user_id,
      lower(trim(p_email)),
      trim(p_display_name),
      case p_role when 'admin' then 'Admin' when 'company_admin' then 'Company admin' else 'Company employee' end,
      p_role,
      p_company_id,
      case when p_role = 'admin' then 'acme' else p_company_id end,
      true
    );
end;
$$;

create or replace function public.set_user_active(p_user_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_target public.profiles;
begin
  select * into v_actor from public.current_profile();
  select * into v_target from public.profiles where user_id = p_user_id;
  if not found then raise exception 'User was not found.'; end if;
  if v_actor.role = 'admin' then
    null;
  elsif v_actor.role = 'company_admin' and v_target.company_id = v_actor.company_id and v_target.role <> 'admin' then
    null;
  else
    raise exception 'You cannot change this user.';
  end if;
  if v_target.user_id = v_actor.user_id and not p_active then
    raise exception 'You cannot disable your own account.';
  end if;
  update public.profiles set active = p_active where user_id = p_user_id;
end;
$$;

create or replace function public.create_company(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_base text;
  v_id text;
  v_token text := encode(gen_random_bytes(16), 'hex');
begin
  select * into v_actor from public.current_profile();
  if v_actor.role <> 'admin' then raise exception 'Only a platform admin can create companies.'; end if;
  if p_name is null or length(trim(p_name)) = 0 then raise exception 'Company name is required.'; end if;
  v_base := trim(both '-' from regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g'));
  v_base := substr(coalesce(nullif(v_base, ''), 'company'), 1, 40);
  v_id := v_base;
  if v_id = 'platform' or exists (select 1 from public.companies where company_id = v_id) then
    v_id := v_base || '-' || substr(encode(gen_random_bytes(3), 'hex'), 1, 6);
  end if;
  insert into public.companies (company_id, name, active, join_token, employee_signup_enabled)
    values (v_id, trim(p_name), true, v_token, true);
  insert into public.invites (token, company_id, role) values (v_token, v_id, 'company_employee');
  return jsonb_build_object('companyId', v_id, 'name', trim(p_name), 'joinToken', v_token);
end;
$$;

create or replace function public.create_invite(p_role text, p_company_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_company public.companies;
  v_token text := encode(gen_random_bytes(16), 'hex');
  v_company_id text;
begin
  select * into v_actor from public.current_profile();
  if v_actor.role not in ('admin', 'company_admin') then
    raise exception 'You cannot create a company join link.';
  end if;
  v_company_id := case
    when v_actor.role = 'admin' then coalesce(nullif(p_company_id, ''), v_actor.active_company_id)
    else v_actor.company_id
  end;
  if v_actor.role = 'company_admin' and v_company_id <> v_actor.company_id then
    raise exception 'Company admins can only share links for their own company.';
  end if;
  if v_company_id = 'platform' then raise exception 'Choose a company.'; end if;
  select * into v_company from public.companies where company_id = v_company_id;
  if not found then raise exception 'Choose a company.'; end if;
  if p_role not in ('company_admin', 'company_employee') then raise exception 'Unknown role.'; end if;
  insert into public.invites (token, company_id, role) values (v_token, v_company_id, p_role);
  if p_role = 'company_employee' then
    update public.companies set join_token = v_token, employee_signup_enabled = true where company_id = v_company_id;
  end if;
  return jsonb_build_object('token', v_token, 'companyId', v_company_id, 'role', p_role, 'createdAt', now(), 'revoked', false);
end;
$$;

create or replace function public.switch_company(p_company_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
begin
  select * into v_actor from public.current_profile();
  if v_actor.role <> 'admin' then raise exception 'Only a platform admin can switch company.'; end if;
  if not exists (select 1 from public.companies where company_id = p_company_id) then
    raise exception 'Unknown company.';
  end if;
  update public.profiles set active_company_id = p_company_id where user_id = v_actor.user_id;
end;
$$;

create or replace function public.reset_company_workbook()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cid text := public.data_company_id();
begin
  if (select role from public.current_profile()) not in ('admin', 'company_admin') then
    raise exception 'You cannot reset this company.';
  end if;
  delete from public.findings where company_id = v_cid;
  delete from public.activity where company_id = v_cid;
end;
$$;

grant execute on function public.lookup_invite(text) to anon, authenticated;
grant execute on function public.register_company(text, text) to authenticated;
grant execute on function public.join_invite(text, text) to authenticated;
grant execute on function public.provision_user(uuid, text, text, text, text) to authenticated;
grant execute on function public.set_user_active(uuid, boolean) to authenticated;
grant execute on function public.create_company(text) to authenticated;
grant execute on function public.create_invite(text, text) to authenticated;
grant execute on function public.switch_company(text) to authenticated;
grant execute on function public.reset_company_workbook() to authenticated;

insert into public.companies (company_id, name, active, join_token, employee_signup_enabled)
values
  ('platform', 'CyberGuard platform', true, '', false),
  ('acme', 'Acme Infrastructure', true, encode(gen_random_bytes(16), 'hex'), true),
  ('globex', 'Globex Operations', true, encode(gen_random_bytes(16), 'hex'), true)
on conflict (company_id) do nothing;

insert into public.invites (token, company_id, role)
select join_token, company_id, 'company_employee' from public.companies
where company_id in ('acme', 'globex') and join_token <> ''
on conflict (token) do nothing;

-- Demo auth users. Safe to re-run: skips emails that already exist.
create or replace function public.seed_cyberguard_demo_user(
  p_email text,
  p_password text,
  p_display_name text,
  p_role text,
  p_company_id text
)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_id uuid;
begin
  if exists (select 1 from auth.users where email = lower(p_email)) then
    return;
  end if;
  v_id := gen_random_uuid();
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000',
    v_id,
    'authenticated',
    'authenticated',
    lower(p_email),
    crypt(p_password, gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('display_name', p_display_name),
    now(),
    now(),
    '',
    '',
    '',
    ''
  );
  insert into auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  ) values (
    v_id,
    v_id,
    jsonb_build_object('sub', v_id::text, 'email', lower(p_email)),
    'email',
    v_id::text,
    now(),
    now(),
    now()
  );
  insert into public.profiles (
    user_id, email, display_name, job_title, role, company_id, active_company_id, active
  ) values (
    v_id,
    lower(p_email),
    p_display_name,
    case p_role when 'admin' then 'Admin' when 'company_admin' then 'Company admin' else 'Company employee' end,
    p_role,
    p_company_id,
    case when p_role = 'admin' then 'acme' else p_company_id end,
    true
  );
end;
$$;

select public.seed_cyberguard_demo_user('admin@cyberguard.local', 'ChangeMe!Admin1', 'Platform Admin', 'admin', 'platform');
select public.seed_cyberguard_demo_user('admin@acme.example', 'ChangeMe!Company1', 'Priya Acme', 'company_admin', 'acme');
select public.seed_cyberguard_demo_user('engineer@acme.example', 'ChangeMe!Employee1', 'Ravi Engineer', 'company_employee', 'acme');
select public.seed_cyberguard_demo_user('admin@globex.example', 'ChangeMe!Company1', 'Lee Globex', 'company_admin', 'globex');

revoke all on function public.seed_cyberguard_demo_user(text, text, text, text, text) from public, anon, authenticated;
