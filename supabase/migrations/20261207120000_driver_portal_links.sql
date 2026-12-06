-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver app ↔ portal: things the driver app showed that the office could
-- not act on, or that the office did that never reached the app.
--
--   1. Hours: weekly timesheets now count in the driver app, with the same
--      rule as the portal's Hours page: a driver and depot with a timesheet
--      for a week keeps the timesheet only, so its shifts are not counted
--      twice. A shift that does not say where it was worked counts for the
--      driver's placement that day, when there is exactly one. Approving a
--      timesheet sends the same "hours approved" notification as shifts.
--   2. Van checks: damage and wrong-van reports can be marked handled
--      (handled_at, handled_by). Fleet "Edit" may set only those two columns.
--   3. Payroll periods: exported_at is filled in when a period leaves Open,
--      and cleared when it is opened again. Exported or Closed periods are
--      what the driver app shows as "Paid".

begin;

-- ── 1. Hours: timesheets ─────────────────────────────────────────────────

-- The driver's placement depot on a day, when there is exactly one.
create function private.single_placement_depot(driver uuid, on_day date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when count(distinct p.depot_id) = 1 then min(p.depot_id) end
  from public.placements p
  where p.driver_id = driver
    and p.starts_on <= on_day
    and (p.ends_on is null or p.ends_on >= on_day)
$$;
revoke all on function private.single_placement_depot(uuid, date) from public, anon, authenticated;

-- Hours per worked day between two days: the confirmed or imported shifts,
-- clocked shifts the office has not confirmed yet (never approved), and the
-- days of weekly timesheets. Shifts at a depot with a timesheet that week are
-- left out, as on the portal's Hours page.
create or replace function private.driver_day_hours(me uuid, from_day date, to_day date)
returns table (day date, hours numeric, approved boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with sheets as (
    select t.depot_id, t.week_start, t.hours, t.approved
    from public.timesheets t
    where t.driver_id = me
      and t.week_start between from_day - 6 and to_day
  )
  select s.work_date,
         coalesce(s.hours, greatest(0, round(((extract(epoch from (s.ends_at - s.starts_at)) / 60 - s.break_minutes) / 60)::numeric, 2))),
         s.approved
  from public.shifts s
  where s.driver_id = me
    and s.work_date between from_day and to_day
    and (s.hours is not null or (s.starts_at is not null and s.ends_at is not null))
    and not exists (
      select 1 from sheets t
      where t.week_start = s.work_date - (extract(isodow from s.work_date)::int - 1)
        and t.depot_id = coalesce(s.depot_id, private.single_placement_depot(me, s.work_date))
    )
  union all
  select ps.day,
         greatest(0, round(((extract(epoch from (k.clock_out_at - k.clock_in_at)) / 60 - coalesce(k.break_minutes, 0)) / 60)::numeric, 2)),
         false
  from public.plan_shifts ps
  join public.shift_clocks k on k.plan_shift_id = ps.id
  where ps.driver_id = me
    and ps.day between from_day and to_day
    and ps.status = 'planned'
    and k.clock_out_at is not null
    and not exists (
      select 1 from sheets t
      where t.week_start = ps.day - (extract(isodow from ps.day)::int - 1)
        and t.depot_id = ps.depot_id
    )
  union all
  select t.week_start + (i - 1), t.hours[i]::numeric, t.approved
  from sheets t
  cross join generate_series(1, 7) i
  where coalesce(t.hours[i], 0) > 0
    and t.week_start + (i - 1) between from_day and to_day
$$;
revoke all on function private.driver_day_hours(uuid, date, date) from public, anon, authenticated;

-- "Hours approved" for a timesheet, folded into the same message as shifts.
create function private.push_on_timesheet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  monday date := new.week_start - (extract(isodow from new.week_start)::int - 1);
  total numeric;
begin
  if not new.approved or (tg_op = 'UPDATE' and old.approved) then
    return null;
  end if;
  -- Old weeks coming in from an import are not news.
  if new.week_start < private.nl_today() - 35 or not private.push_has_phone(new.driver_id) then
    return null;
  end if;
  select coalesce(sum(h.hours), 0) into total
  from private.driver_day_hours(new.driver_id, monday, monday + 6) h
  where h.approved;

  insert into public.push_queue as q (driver_id, kind, data, coalesce_key, send_after)
  values (new.driver_id, 'hours_approved',
    jsonb_build_object('week_start', monday, 'hours', total),
    'hours:' || new.driver_id || ':' || monday, now() + interval '5 minutes')
  on conflict (coalesce_key) where sent_at is null and claimed_at is null
  do update set data = excluded.data, send_after = excluded.send_after;
  return null;
end;
$$;

create trigger push after insert or update of approved on public.timesheets
  for each row execute function private.push_on_timesheet();

-- ── 2. Van checks: handled ───────────────────────────────────────────────

alter table public.van_checks
  add column handled_at timestamptz,
  add column handled_by text;
create index van_checks_to_handle on public.van_checks (day)
  where handled_at is null and (damage or not matched);

create policy "Fleet can mark handled" on public.van_checks for update to authenticated
  using ((select private.may('fleet', 2))) with check ((select private.may('fleet', 2)));
grant update (handled_at, handled_by) on public.van_checks to authenticated;

-- ── 3. Payroll periods: when exported ────────────────────────────────────

create function private.payroll_exported_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'Open' then
    new.exported_at := null;
  elsif new.exported_at is null then
    new.exported_at := now();
  end if;
  return new;
end;
$$;

create trigger exported_at before insert or update of status on public.payroll_periods
  for each row execute function private.payroll_exported_at();

commit;
