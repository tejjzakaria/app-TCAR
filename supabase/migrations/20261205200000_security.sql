-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Security groundwork, before any real personal data is imported.
--
-- Before: every table allowed any signed-in user to read, add, change and
-- delete everything, and roles were labels only.
--
-- After:
--   1. Only active people on the team list get in. A signed-in account whose
--      email is not on public.team_members sees nothing.
--   2. Every request must come from a session that passed two-step sign-in
--      (authenticator app code, "aal2"). A stolen password alone reads nothing,
--      even straight through the API.
--   3. Roles are enforced per table (Admin can do everything):
--        HR         people data, private details, documents, applications
--        Recruiter  applications, drivers, documents, placements
--        Planner    partners, depots, placements, requests, roster, hours
--        Finance    invoices, partner statements, driver pay, reports, hours
--      Everyone on the team can read the operational tables (drivers, partners,
--      placements, roster, hours).
--   4. public.driver_private holds BSN, IBAN, ID numbers, address and the like.
--      Only HR, Finance and Admin can read it. BSN, IBAN and ID number are
--      stored encrypted by the app (the key never reaches the database); the
--      table refuses anything that is not ciphertext.
--   5. public.audit_log records every change to people, pay and settings, and
--      every time someone reveals a BSN, IBAN or ID number. Only Admin reads it;
--      nobody can edit or delete it.
--   6. Storage: statement PDFs for Finance only; a private bucket for driver
--      documents (ID scans etc.) for HR and Recruiters.
--   7. The last active Admin cannot be removed or demoted.
--
-- The accounts that exist when this runs are added to the team list as Admin
-- (if they are not on it yet), so nobody is locked out.

begin;

-- ── Team list: HR role, active flag, bootstrap ───────────────────────────

alter table public.team_members add column active boolean not null default true;
alter table public.team_members drop constraint team_members_role_check;
alter table public.team_members
  add constraint team_members_role_check check (role in ('Admin', 'HR', 'Recruiter', 'Planner', 'Finance'));
create unique index team_members_email_lower_key on public.team_members (lower(email));

insert into public.team_members (full_name, email, role, mfa, sort)
select coalesce(nullif(p.full_name, ''), split_part(u.email, '@', 1)), lower(u.email), 'Admin', false, 0
from auth.users u
left join public.profiles p on p.id = u.id
where u.email is not null
  and not exists (select 1 from public.team_members t where lower(t.email) = lower(u.email));

-- ── Access helpers (schema "private" is not exposed through the API) ─────

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- The signed-in user's role, or null when they are not an active team member.
create function private.staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select t.role
  from public.team_members t
  where t.active and lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1
$$;

-- On the team and signed in with two-step sign-in.
create function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and private.staff_role() is not null
$$;

-- On the team with one of these roles (Admin always passes), signed in with two-step sign-in.
create function private.has_role(variadic roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    and coalesce(private.staff_role() = 'Admin' or private.staff_role() = any (roles), false)
$$;

revoke all on all functions in schema private from public, anon;
grant execute on function private.staff_role(), private.is_staff(), private.has_role(text[]) to authenticated;

-- ── Private driver details ───────────────────────────────────────────────

create table public.driver_private (
  driver_id uuid primary key references public.drivers (id) on delete cascade,
  date_of_birth date,
  nationality text,
  address text,
  postcode text,
  city text,
  country text,
  private_email text,
  -- Encrypted by the app ("v1:..."); the last four characters are kept for display.
  bsn_enc text check (bsn_enc is null or bsn_enc like 'v1:%'),
  bsn_last4 text check (char_length(bsn_last4) <= 4),
  iban_enc text check (iban_enc is null or iban_enc like 'v1:%'),
  iban_last4 text check (char_length(iban_last4) <= 4),
  id_type text check (id_type in ('Passport', 'ID card', 'Residence permit')),
  id_number_enc text check (id_number_enc is null or id_number_enc like 'v1:%'),
  id_number_last4 text check (char_length(id_number_last4) <= 4),
  id_expires_on date,
  work_permit text,
  work_permit_until date,
  emergency_name text,
  emergency_phone text,
  emergency_relation text,
  updated_at timestamptz not null default now()
);
comment on table public.driver_private is
  'Private driver details. HR, Finance and Admin only. BSN, IBAN and ID number are encrypted by the app.';

-- ── Audit log ────────────────────────────────────────────────────────────

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  actor_role text,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE', 'VIEW')),
  table_name text not null,
  record_id text,
  changes jsonb
);
create index on public.audit_log (at desc);
create index on public.audit_log (table_name, record_id);

-- Writes one audit row per changed row. For driver_private only the names of
-- the changed fields are kept, never the values.
create function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  n jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  secret boolean := tg_table_name = 'driver_private';
  diff jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, case when secret then 'null'::jsonb else jsonb_build_object('from', o -> k, 'to', n -> k) end)
    into diff
    from jsonb_object_keys(n) as k
    where (o -> k) is distinct from (n -> k);
    if diff is null then
      return null; -- nothing changed
    end if;
  elsif tg_op = 'INSERT' then
    diff := case
      when secret then (select jsonb_object_agg(k, 'null'::jsonb) from jsonb_object_keys(n) as k where n -> k <> 'null'::jsonb)
      else n
    end;
  else
    diff := case when secret then null else o end;
  end if;

  insert into public.audit_log (actor_id, actor_email, actor_role, action, table_name, record_id, changes)
  values (
    auth.uid(),
    auth.jwt() ->> 'email',
    private.staff_role(),
    tg_op,
    tg_table_name,
    coalesce(r ->> 'id', r ->> 'driver_id', r ->> 'depot_id'),
    diff
  );
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'team_members', 'company_settings', 'partners', 'depots', 'drivers', 'driver_private', 'driver_documents',
    'applications', 'placements', 'timesheets', 'invoices', 'partner_statements'
  ] loop
    execute format(
      'create trigger audit after insert or update or delete on public.%I for each row execute function private.audit_row()', t
    );
  end loop;
end $$;
-- Statement routes: only driver assignments and pay (imports add dozens of rows at once).
create trigger audit after update on public.partner_statement_routes
  for each row execute function private.audit_row();

-- Called by the app right before it decrypts a BSN, IBAN or ID number for someone.
create function public.log_sensitive_view(driver uuid, field text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role('HR', 'Finance') then
    raise exception 'Not allowed to view private details.' using errcode = '42501';
  end if;
  if field not in ('bsn', 'iban', 'id_number') then
    raise exception 'Unknown field.' using errcode = '22023';
  end if;
  insert into public.audit_log (actor_id, actor_email, actor_role, action, table_name, record_id, changes)
  values (auth.uid(), auth.jwt() ->> 'email', private.staff_role(), 'VIEW', 'driver_private', driver::text, jsonb_build_object('field', field));
end;
$$;

-- ── Status for the sign-in flow (works before two-step sign-in) ──────────

-- Whether the signed-in account is on the team, and its role. Only ever about yourself.
create function public.my_staff_status()
returns table (on_team boolean, role text, full_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id is not null, t.role, t.full_name
  from (select 1) as one
  left join public.team_members t
    on t.active and lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1
$$;

-- Which team members have set up two-step sign-in (read from Supabase Auth). Staff only.
create function public.team_mfa_status()
returns table (email text, enrolled boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select lower(u.email), exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified')
  from auth.users u
  where private.is_staff()
$$;

revoke execute on function public.log_sensitive_view(uuid, text), public.my_staff_status(), public.team_mfa_status() from public, anon;
grant execute on function public.log_sensitive_view(uuid, text), public.my_staff_status(), public.team_mfa_status() to authenticated;

-- ── Keep at least one Admin ──────────────────────────────────────────────

create function private.keep_an_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.team_members where role = 'Admin' and active) then
    raise exception 'Keep at least one active Admin on the team.' using errcode = 'P0001';
  end if;
  return null;
end;
$$;
create trigger keep_an_admin after update or delete on public.team_members
  for each statement execute function private.keep_an_admin();

-- ── Row Level Security: replace every "any signed-in user" policy ────────

do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- read: null = everyone on the team; otherwise these roles (plus Admin).
-- write: roles that may add and change rows; remove: roles that may delete.
create function pg_temp.secure(t text, read text[], write text[], remove text[])
returns void
language plpgsql
as $$
declare
  rule text := case when read is null then '(select private.is_staff())'
                    else format('(select private.has_role(variadic %L::text[]))', read) end;
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('create policy "Team can read" on public.%I for select to authenticated using (%s)', t, rule);
  if write is not null then
    rule := format('(select private.has_role(variadic %L::text[]))', write);
    execute format('create policy "Allowed roles can add" on public.%I for insert to authenticated with check (%s)', t, rule);
    execute format('create policy "Allowed roles can change" on public.%I for update to authenticated using (%s) with check (%s)', t, rule, rule);
  end if;
  if remove is not null then
    rule := format('(select private.has_role(variadic %L::text[]))', remove);
    execute format('create policy "Allowed roles can remove" on public.%I for delete to authenticated using (%s)', t, rule);
  end if;
end;
$$;

--                     table                      read                       write                              remove
select pg_temp.secure('team_members',             null,                      '{}',                              '{}');
select pg_temp.secure('company_settings',         null,                      '{Finance}',                       '{}');
select pg_temp.secure('partners',                 null,                      '{Planner}',                       '{}');
select pg_temp.secure('depots',                   null,                      '{Planner}',                       '{}');
select pg_temp.secure('drivers',                  null,                      '{HR,Recruiter}',                  '{HR}');
select pg_temp.secure('driver_documents',         null,                      '{HR,Recruiter}',                  '{HR,Recruiter}');
select pg_temp.secure('applications',             '{HR,Recruiter}',          '{HR,Recruiter}',                  '{HR,Recruiter}');
select pg_temp.secure('placements',               null,                      '{HR,Recruiter,Planner}',          '{HR,Recruiter,Planner}');
select pg_temp.secure('partner_requests',         null,                      '{Planner,Recruiter}',             '{Planner}');
select pg_temp.secure('roster_days',              null,                      '{Planner,Recruiter}',             '{Planner}');
select pg_temp.secure('timesheets',               null,                      '{Planner,Finance}',               '{Finance}');
select pg_temp.secure('invoices',                 '{Finance}',               '{Finance}',                       '{Finance}');
select pg_temp.secure('report_months',            '{Finance}',               '{Finance}',                       '{Finance}');
select pg_temp.secure('partner_retention',        '{Finance}',               '{Finance}',                       '{Finance}');
select pg_temp.secure('partner_statements',       '{Finance}',               '{Finance}',                       '{Finance}');
select pg_temp.secure('partner_statement_routes', '{Finance}',               '{Finance}',                       '{Finance}');
select pg_temp.secure('partner_statement_lines',  '{Finance}',               '{Finance}',                       '{Finance}');
select pg_temp.secure('driver_private',           '{HR,Finance}',            '{HR}',                            '{HR}');
select pg_temp.secure('audit_log',                '{}',                      null,                              null);

-- Profiles: your own, or everyone's when you are on the team. Only your own name can change.
alter table public.profiles enable row level security;
create policy "Own profile or team" on public.profiles for select to authenticated
  using ((select auth.uid()) = id or (select private.is_staff()));
create policy "Edit own name" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;

-- Notification settings: your own, while on the team.
alter table public.notification_prefs enable row level security;
create policy "Own notification settings" on public.notification_prefs for all to authenticated
  using ((select auth.uid()) = user_id and (select private.is_staff()))
  with check ((select auth.uid()) = user_id and (select private.is_staff()));

-- ── Table privileges ─────────────────────────────────────────────────────

revoke all on public.driver_private, public.audit_log from anon, public;
grant select, insert, update, delete on public.driver_private to authenticated;
revoke all on public.audit_log from authenticated;
grant select on public.audit_log to authenticated;
-- Tables and functions made later are not open to anonymous visitors by default.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from anon, public;

-- ── Storage ──────────────────────────────────────────────────────────────

drop policy if exists "Staff can read partner statements" on storage.objects;
drop policy if exists "Staff can upload partner statements" on storage.objects;
drop policy if exists "Staff can remove partner statements" on storage.objects;

create policy "Finance can read partner statements" on storage.objects for select to authenticated
  using (bucket_id = 'partner-statements' and (select private.has_role('Finance')));
create policy "Finance can upload partner statements" on storage.objects for insert to authenticated
  with check (bucket_id = 'partner-statements' and (select private.has_role('Finance')));
create policy "Finance can remove partner statements" on storage.objects for delete to authenticated
  using (bucket_id = 'partner-statements' and (select private.has_role('Finance')));

-- ID scans, licences, VOGs and other driver documents.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-documents', 'driver-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/heic'])
on conflict (id) do nothing;

create policy "HR and recruiters can read driver documents" on storage.objects for select to authenticated
  using (bucket_id = 'driver-documents' and (select private.has_role('HR', 'Recruiter')));
create policy "HR and recruiters can upload driver documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'driver-documents' and (select private.has_role('HR', 'Recruiter')));
create policy "HR can remove driver documents" on storage.objects for delete to authenticated
  using (bucket_id = 'driver-documents' and (select private.has_role('HR')));

-- Helper functions made above: callable only by signed-in users (and the triggers).
revoke all on all functions in schema private from public, anon;
grant execute on function private.staff_role(), private.is_staff(), private.has_role(text[]) to authenticated;

commit;
