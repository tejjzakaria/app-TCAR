-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Activity log: every action in the portal, and who did it, for the Logs page.
--
-- Before: public.audit_log recorded changes to most tables, but seven tables
-- logged nothing, imported tables logged no additions, entries only had a row
-- id ("which driver?"), and nothing recorded signing in or out.
--
-- After:
--   * every table logs every addition, change and deletion;
--   * each entry names what it is about (the driver, partner, vehicle,
--     statement, ...) and the person's name as it was at the time;
--   * imports and bulk deletions are one entry ("812 shifts added"), not one
--     per row;
--   * the app logs events the database cannot see: signing in and out, two-step
--     sign-in set up or a wrong code, password changed, a statement PDF opened;
--   * changes made outside the app (the import script) are logged as "System";
--   * only Admin reads the log; nobody can change or delete it.
--
-- Private details (driver_private) still log only which fields changed, never
-- the values.

begin;

-- ── More context per entry ───────────────────────────────────────────────

alter table public.audit_log
  add column actor_name text,
  add column subject text,     -- what the entry is about: "Jan de Vries", "FedEx", "VDB14R"
  add column event text,       -- for app events: signed_in, signed_out, ...
  add column row_count int,    -- for imports and bulk deletions
  drop constraint audit_log_action_check,
  add constraint audit_log_action_check check (action in ('INSERT', 'UPDATE', 'DELETE', 'VIEW', 'EVENT'));
create index audit_log_actor_idx on public.audit_log (actor_email, at desc);
create index audit_log_table_idx on public.audit_log (table_name, at desc);

-- ── What an entry is about ───────────────────────────────────────────────

create or replace function private.audit_subject(tbl text, r jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_driver text := (select d.full_name from public.drivers d where d.id = nullif(r ->> 'driver_id', '')::uuid);
  v_depot text := (
    select p.name || ' ' || dp.city from public.depots dp join public.partners p on p.id = dp.partner_id
    where dp.id = r ->> 'depot_id'
  );
begin
  return case tbl
    when 'drivers' then r ->> 'full_name'
    when 'applications' then r ->> 'full_name'
    when 'team_members' then coalesce(r ->> 'full_name', r ->> 'email')
    when 'profiles' then r ->> 'full_name'
    when 'partners' then r ->> 'name'
    when 'depots' then (select p.name from public.partners p where p.id = r ->> 'partner_id') || ' ' || (r ->> 'city')
    when 'company_settings' then 'Company details'
    when 'notification_prefs' then r ->> 'key'
    when 'vehicles' then r ->> 'plate'
    when 'vehicle_assignments' then concat_ws(' · ',
      (select v.plate from public.vehicles v where v.id = nullif(r ->> 'vehicle_id', '')::uuid), v_driver)
    when 'fuel_cards' then concat_ws(' · ', '•••• ' || (r ->> 'card_last4'), v_driver)
    when 'invoices' then r ->> 'number'
    when 'partner_statements' then concat_ws(' ', r ->> 'partner_name', r ->> 'invoice_number')
    when 'partner_statement_routes' then (
      select concat_ws(' ', s.partner_name, s.invoice_number) from public.partner_statements s
      where s.id = nullif(r ->> 'statement_id', '')::uuid
    )
    when 'partner_statement_lines' then (
      select concat_ws(' ', s.partner_name, s.invoice_number)
      from public.partner_statement_routes rt join public.partner_statements s on s.id = rt.statement_id
      where rt.id = nullif(r ->> 'route_id', '')::uuid
    )
    when 'pay_codes' then concat_ws(' ', r ->> 'code', r ->> 'label')
    when 'payroll_periods' then concat_ws(' ', r ->> 'employer', (r ->> 'period') || '/' || (r ->> 'year'))
    when 'payroll_lines' then concat_ws(' · ', v_driver, r ->> 'pay_code')
    when 'bank_transactions' then concat_ws(' · ', r ->> 'booked_on', r ->> 'amount')
    when 'partner_work' then concat_ws(' · ', (select p.name from public.partners p where p.id = r ->> 'partner_id'), r ->> 'work_date', r ->> 'route')
    when 'report_months' then r ->> 'month'
    when 'partner_retention' then r ->> 'partner_id'
    when 'roster_days' then concat_ws(' · ', v_depot, r ->> 'day')
    when 'partner_requests' then concat_ws(' · ', v_depot, r ->> 'starts_on')
    else coalesce(v_driver, v_depot)
  end;
end;
$$;

-- One entry. Fills in who did it, as they were known at that moment.
create or replace function private.audit_write(
  act text, tbl text, rec text, subj text, diff jsonb, evt text default null, n int default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(auth.jwt() ->> 'email');
begin
  insert into public.audit_log (actor_id, actor_email, actor_name, actor_role, action, table_name, record_id, subject, changes, event, row_count)
  values (
    auth.uid(),
    v_email,
    case when v_email is null then 'System'
         else (select t.full_name from public.team_members t where lower(t.email) = v_email limit 1) end,
    case when v_email is null then 'System' else private.staff_role() end,
    act, tbl, rec, subj, diff, evt, n
  );
end;
$$;

-- ── Row triggers: one entry per added, changed or deleted row ────────────

create or replace function private.audit_row()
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

  perform private.audit_write(
    tg_op,
    tg_table_name,
    coalesce(r ->> 'id', r ->> 'driver_id', r ->> 'code', r ->> 'depot_id', r ->> 'user_id', r ->> 'month', r ->> 'partner_id'),
    private.audit_subject(tg_table_name, r),
    diff
  );
  return null;
end;
$$;

-- ── Statement triggers: imports and bulk deletions as one entry ──────────

create or replace function private.audit_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  total int;
  first jsonb;
begin
  select count(*), (array_agg(to_jsonb(c)))[1] into total, first from changed c;
  if total = 0 then
    return null;
  end if;
  perform private.audit_write(
    tg_op,
    tg_table_name,
    case when total = 1 then coalesce(first ->> 'id', first ->> 'driver_id') end,
    private.audit_subject(tg_table_name, first),
    case when total = 1 then first else jsonb_build_object('first', first) end,
    null,
    total
  );
  return null;
end;
$$;

-- ── Triggers on every table ──────────────────────────────────────────────

do $$
declare
  t text;
  -- Imported or deleted in bulk: one entry per statement for additions and deletions.
  bulk text[] := array[
    'partner_statement_routes', 'partner_statement_lines', 'shifts', 'partner_work', 'payroll_lines',
    'leave_taken', 'bank_transactions'
  ];
begin
  for t in
    select c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> 'audit_log'
  loop
    execute format('drop trigger if exists audit on public.%I', t);
    execute format('drop trigger if exists audit_insert on public.%I', t);
    execute format('drop trigger if exists audit_delete on public.%I', t);
    if t = any (bulk) then
      execute format('create trigger audit after update on public.%I for each row execute function private.audit_row()', t);
      execute format(
        'create trigger audit_insert after insert on public.%I referencing new table as changed for each statement execute function private.audit_rows()', t
      );
      execute format(
        'create trigger audit_delete after delete on public.%I referencing old table as changed for each statement execute function private.audit_rows()', t
      );
    else
      execute format(
        'create trigger audit after insert or update or delete on public.%I for each row execute function private.audit_row()', t
      );
    end if;
  end loop;
end $$;

-- ── Reveals name the driver ──────────────────────────────────────────────

create or replace function public.log_sensitive_view(driver uuid, field text)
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
  perform private.audit_write(
    'VIEW', 'driver_private', driver::text,
    (select d.full_name from public.drivers d where d.id = driver),
    jsonb_build_object('field', field)
  );
end;
$$;

-- ── Events from the app ──────────────────────────────────────────────────

-- Records something the database cannot see by itself. Sign-in events work
-- before two-step sign-in is finished; the rest need a full session. At most
-- 60 events a minute per person.
create function public.log_event(event text, subject text default null, details jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(auth.jwt() ->> 'email');
  sign_in boolean := event in ('signed_in', 'signed_out', 'mfa_enrolled', 'mfa_failed', 'password_changed');
begin
  if not sign_in and event not in ('opened_file') then
    raise exception 'Unknown event.' using errcode = '22023';
  end if;
  if private.staff_role() is null or (not sign_in and not private.is_staff()) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if octet_length(coalesce(details::text, '')) > 2000 or char_length(coalesce(subject, '')) > 200 then
    raise exception 'Too much detail.' using errcode = '22001';
  end if;
  if (select count(*) from public.audit_log a where a.actor_email = v_email and a.action = 'EVENT' and a.at > now() - interval '1 minute') >= 60 then
    return; -- quietly drop a flood
  end if;
  perform private.audit_write('EVENT', case when sign_in then 'session' else coalesce(details ->> 'table', 'app') end,
    details ->> 'record', subject, details, event);
end;
$$;

revoke all on function public.log_event(text, text, jsonb) from public, anon;
grant execute on function public.log_event(text, text, jsonb) to authenticated;
revoke all on function private.audit_subject(text, jsonb), private.audit_write(text, text, text, text, jsonb, text, int) from public, anon, authenticated;

-- ── People who appear in the log, for the Logs page filter (Admin only) ──

create function public.audit_actors()
returns table (email text, name text, entries bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select a.actor_email, max(a.actor_name), count(*)
  from public.audit_log a
  where private.has_role(variadic '{}'::text[])
  group by a.actor_email
  order by max(a.actor_name) nulls last
$$;
revoke all on function public.audit_actors() from public, anon;
grant execute on function public.audit_actors() to authenticated;

-- Existing entries: fill in names where possible.
update public.audit_log a
set actor_name = coalesce(a.actor_name, (select t.full_name from public.team_members t where lower(t.email) = lower(a.actor_email) limit 1))
where a.actor_name is null and a.actor_email is not null;

commit;
