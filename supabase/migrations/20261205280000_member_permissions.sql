-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Per-person permissions instead of fixed roles.
--
-- Before: team_members.role (Admin, HR, Recruiter, Planner, Finance) decided
-- what someone could read and change, through private.has_role(...) in every
-- policy.
--
-- After:
--   team_members.full_access  everything, including managing the team.
--   team_members.access       per area: {"drivers": 3, "fleet": 1, ...}
--                             0 none, 1 view, 2 edit (add/change), 3 edit + delete.
--   private.may(area, level)  the check every policy now uses.
--
-- Area keys match lib/access.ts. Everyone keeps exactly the access their role
-- gave them, translated to areas (Admin becomes full access). The role column
-- is removed. Names of drivers, partners and depots, and placements, stay
-- readable to everyone on the team so other pages can show them.
-- At least one active member always keeps full access.

begin;

-- ── New columns, filled from the old roles ───────────────────────────────

alter table public.team_members
  add column full_access boolean not null default false,
  add column access jsonb not null default '{}'::jsonb,
  add constraint team_members_access_is_object check (jsonb_typeof(access) = 'object');

update public.team_members
set full_access = (role = 'Admin'),
    access = case role
      when 'HR' then '{"drivers":3,"private":2,"applications":3,"documents":3,"contracts":3,"leave":3,"planning":1,"placements":3,"partners":1,"fleet":1,"hours":1,"deductions":1,"payroll":1}'
      when 'Recruiter' then '{"drivers":2,"applications":3,"documents":3,"planning":2,"placements":3,"partners":1,"fleet":1,"hours":1}'
      when 'Planner' then '{"drivers":1,"documents":1,"planning":3,"placements":3,"partners":2,"fleet":3,"hours":2}'
      when 'Finance' then '{"drivers":1,"private":1,"documents":1,"contracts":1,"leave":3,"planning":1,"placements":1,"partners":1,"fleet":2,"hours":3,"partner_work":3,"invoicing":3,"deductions":3,"payroll":3,"bank":3,"reports":1,"company":2}'
      else '{}'
    end::jsonb;

-- ── Access helpers ───────────────────────────────────────────────────────

-- Signed in with two-step sign-in, on the team, and at this level in the area
-- (full access always passes). Level 9 means "full access only".
create function private.may(area text, lvl int)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    and exists (
      select 1
      from public.team_members t
      where t.active
        and lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
        and (t.full_access
             or case when t.access ->> area ~ '^[0-3]$' then (t.access ->> area)::int else 0 end >= lvl)
    )
$$;

-- What the activity log records as the person's access ("role" before).
create or replace function private.staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when t.full_access then 'Full access' else 'Custom access' end
  from public.team_members t
  where t.active and lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1
$$;

create or replace function private.keep_an_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.team_members where full_access and active) then
    raise exception 'Keep at least one active member with full access.' using errcode = 'P0001';
  end if;
  return null;
end;
$$;

-- Kept for older sessions; "role" is now the access label.
create or replace function public.my_staff_status()
returns table (on_team boolean, role text, full_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id is not null, case when t.full_access then 'Full access' when t.id is not null then 'Custom access' end, t.full_name
  from (select 1) as one
  left join public.team_members t on t.active and lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1
$$;

-- The signed-in person's permissions, for the app.
create function public.my_staff_access()
returns table (on_team boolean, full_access boolean, access jsonb, full_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id is not null, coalesce(t.full_access, false), coalesce(t.access, '{}'::jsonb), t.full_name
  from (select 1) as one
  left join public.team_members t on t.active and lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1
$$;

create or replace function public.log_sensitive_view(driver uuid, field text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.may('private', 1) then
    raise exception 'Not allowed to view private details.' using errcode = '42501';
  end if;
  if field not in ('bsn', 'iban', 'id_number') then
    raise exception 'Unknown field.' using errcode = '22023';
  end if;
  perform private.audit_write(
    'VIEW', 'driver_private', driver::text,
    (select d.full_name from public.drivers d where d.id = driver),
    jsonb_build_object('field', field)
  );
end;
$$;

create or replace function public.audit_actors()
returns table (email text, name text, entries bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select a.actor_email, max(a.actor_name), count(*)
  from public.audit_log a
  where private.may('logs', 1)
  group by a.actor_email
  order by max(a.actor_name) nulls last
$$;

revoke all on function private.may(text, int) from public, anon;
grant execute on function private.may(text, int) to authenticated;
revoke all on function public.my_staff_access() from public, anon;
grant execute on function public.my_staff_access() to authenticated;

-- ── Policies: replace every role check with an area check ────────────────

do $$
declare r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename not in ('profiles', 'notification_prefs', 'notification_reads')
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
  for r in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (coalesce(qual, '') || coalesce(with_check, '')) ~ '(driver-documents|partner-statements)'
  loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;
end $$;

-- view: null = everyone on the team; otherwise this level in the area.
-- edit: level to add and change rows; remove: level to delete. 9 = full access only.
create function pg_temp.secure(t text, area text, view_lvl int, edit_lvl int, remove_lvl int)
returns void
language plpgsql
as $$
declare
  can_view text := case when view_lvl is null then '(select private.is_staff())'
                        else format('(select private.may(%L, %s))', area, view_lvl) end;
begin
  execute format('create policy "Can view" on public.%I for select to authenticated using (%s)', t, can_view);
  if edit_lvl is not null then
    execute format('create policy "Can add" on public.%I for insert to authenticated with check ((select private.may(%L, %s)))', t, area, edit_lvl);
    execute format('create policy "Can change" on public.%I for update to authenticated using ((select private.may(%L, %s))) with check ((select private.may(%L, %s)))', t, area, edit_lvl, area, edit_lvl);
  end if;
  if remove_lvl is not null then
    execute format('create policy "Can remove" on public.%I for delete to authenticated using ((select private.may(%L, %s)))', t, area, remove_lvl);
  end if;
end;
$$;

--                    table                      area            view  edit  remove
select pg_temp.secure('team_members',             'team',         null, 9,    9);
select pg_temp.secure('company_settings',         'company',      null, 2,    9);
select pg_temp.secure('drivers',                  'drivers',      null, 2,    3);
select pg_temp.secure('driver_external_ids',      'drivers',      null, 2,    3);
select pg_temp.secure('driver_flags',             'drivers',      1,    3,    3);
select pg_temp.secure('driver_private',           'private',      1,    2,    2);
select pg_temp.secure('applications',             'applications', 1,    2,    3);
select pg_temp.secure('driver_documents',         'documents',    1,    2,    3);
select pg_temp.secure('driver_contracts',         'contracts',    1,    2,    3);
select pg_temp.secure('driver_housing',           'contracts',    1,    2,    3);
select pg_temp.secure('leave_balances',           'leave',        1,    2,    3);
select pg_temp.secure('leave_taken',              'leave',        1,    2,    3);
select pg_temp.secure('roster_days',              'planning',     1,    2,    3);
select pg_temp.secure('partner_requests',         'planning',     1,    2,    3);
select pg_temp.secure('placements',               'placements',   null, 2,    3);
select pg_temp.secure('partners',                 'partners',     null, 2,    3);
select pg_temp.secure('depots',                   'partners',     null, 2,    3);
select pg_temp.secure('vehicles',                 'fleet',        1,    2,    3);
select pg_temp.secure('vehicle_assignments',      'fleet',        1,    2,    3);
select pg_temp.secure('fuel_cards',               'fleet',        1,    2,    3);
select pg_temp.secure('driver_items',             'fleet',        1,    2,    3);
select pg_temp.secure('timesheets',               'hours',        1,    2,    3);
select pg_temp.secure('shifts',                   'hours',        1,    2,    3);
select pg_temp.secure('partner_work',             'partner_work', 1,    2,    3);
select pg_temp.secure('invoices',                 'invoicing',    1,    2,    3);
select pg_temp.secure('partner_statements',       'invoicing',    1,    2,    3);
select pg_temp.secure('partner_statement_routes', 'invoicing',    1,    2,    3);
select pg_temp.secure('partner_statement_lines',  'invoicing',    1,    2,    3);
select pg_temp.secure('driver_charges',           'deductions',   1,    2,    3);
select pg_temp.secure('driver_charge_payments',   'deductions',   1,    2,    3);
select pg_temp.secure('pay_codes',                'payroll',      null, 2,    3);
select pg_temp.secure('payroll_periods',          'payroll',      1,    2,    3);
select pg_temp.secure('payroll_lines',            'payroll',      1,    2,    3);
select pg_temp.secure('bank_transactions',        'bank',         1,    2,    3);
select pg_temp.secure('report_months',            'reports',      1,    9,    9);
select pg_temp.secure('partner_retention',        'reports',      1,    9,    9);
select pg_temp.secure('audit_log',                'logs',         1,    null, null);

drop function pg_temp.secure(text, text, int, int, int);

-- Files: document scans need Documents "Edit"; statement PDFs follow Invoicing.
create policy "Documents: open files" on storage.objects for select to authenticated
  using (bucket_id = 'driver-documents' and (select private.may('documents', 2)));
create policy "Documents: upload files" on storage.objects for insert to authenticated
  with check (bucket_id = 'driver-documents' and (select private.may('documents', 2)));
create policy "Documents: delete files" on storage.objects for delete to authenticated
  using (bucket_id = 'driver-documents' and (select private.may('documents', 3)));
create policy "Statements: open files" on storage.objects for select to authenticated
  using (bucket_id = 'partner-statements' and (select private.may('invoicing', 1)));
create policy "Statements: upload files" on storage.objects for insert to authenticated
  with check (bucket_id = 'partner-statements' and (select private.may('invoicing', 2)));
create policy "Statements: delete files" on storage.objects for delete to authenticated
  using (bucket_id = 'partner-statements' and (select private.may('invoicing', 3)));

-- ── Roles are gone ───────────────────────────────────────────────────────

drop function private.has_role(text[]);
alter table public.team_members drop column role;

-- Safety net: never end up with nobody who can manage the team.
do $$
begin
  if not exists (select 1 from public.team_members where full_access and active) then
    raise exception 'No active member would have full access.';
  end if;
end $$;

commit;
