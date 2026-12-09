-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- A sick driver who is better again (decided 2026-12-09): the office records
-- it in Planning, or the driver says so in the app. Until now a report only
-- had an expected back date, which the office could move but nobody could
-- confirm, and "not sure" reports never ended.
--
--   sick_reports.recovered_at   when someone said the driver is better
--   sick_reports.recovered_by   who: a team member's email, or 'driver'
--
-- Recovering sets back_on to the first day they work again, so everything
-- that already reads back_on (the planning board, the team leader's views,
-- leave and swaps) sees the sickness end there. That day may now be the first
-- sick day itself (better before the sickness started: no sick days).
-- Their shifts the report cancelled come back from that day on (today and
-- later), unless a shift overlapping it was planned in the meantime. When the
-- driver says it after the office handled the report, the planner may have
-- given the route away, so the shifts stay cancelled then.
--
--   staff_sick_recovered(report, back_day, restore)   Planning "Edit"
--   driver_sick_recovered(report, back_day)           the driver: today or tomorrow

alter table public.sick_reports
  add column if not exists recovered_at timestamptz,
  add column if not exists recovered_by text check (recovered_by is null or length(recovered_by) <= 200);
comment on column public.sick_reports.recovered_at is 'When someone said the driver is better; back_on is then the first day they work again.';
comment on column public.sick_reports.recovered_by is 'Who said the driver is better: a team member''s email, or ''driver''.';

-- back_on may now equal starts_on (better before the first sick day).
do $$
declare
  c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.sick_reports'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%back_on > starts_on%'
  loop
    execute format('alter table public.sick_reports drop constraint %I', c);
  end loop;
end $$;
alter table public.sick_reports
  add constraint sick_reports_back_after_start check (back_on is null or back_on >= starts_on);

-- Records the recovery and puts cancelled shifts back from `back_day` on. Returns how many came back.
create function private.sick_recover(report uuid, back_day date, who text, restore boolean)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.sick_reports;
  today date := private.nl_today();
  n int := 0;
begin
  select * into r from public.sick_reports where id = report for update;
  if not found or r.withdrawn_at is not null then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if r.recovered_at is not null or (r.back_on is not null and r.back_on <= today and r.starts_on < today) then
    raise exception 'already back' using errcode = '55000';
  end if;
  if back_day is null or back_day < r.starts_on or back_day > greatest(today, r.starts_on) + 1 then
    raise exception 'day out of range' using errcode = '22023';
  end if;

  update public.sick_reports
     set back_on = back_day, recovered_at = now(), recovered_by = left(who, 200)
   where id = r.id;

  if restore then
    with back_on_plan as (
      update public.plan_shifts p
         set status = 'planned'
       where p.id = any (r.released)
         and p.status = 'cancelled'
         and p.day >= back_day
         and p.day >= today
         and not private.shift_overlaps(p)
      returning p.id
    )
    select count(*) into n from back_on_plan;
  end if;
  return n;
end;
$$;
revoke all on function private.sick_recover(uuid, date, text, boolean) from public, anon, authenticated;

-- Planning "Edit": the driver is better from `back_day` (the first sick day up to the day after
-- today, or after the first sick day when that is still to come).
-- A report nobody handled yet counts as handled: there is nothing left to cover.
create function public.staff_sick_recovered(report uuid, back_day date, restore boolean default true)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  who text := lower(coalesce(auth.jwt() ->> 'email', ''));
  n int;
begin
  if not private.may('planning', 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  n := private.sick_recover(report, back_day, who, coalesce(restore, true));
  update public.sick_reports
     set handled_at = now(), handled_by = who
   where id = report and handled_at is null;
  return n;
end;
$$;
revoke all on function public.staff_sick_recovered(uuid, date, boolean) from public, anon;
grant execute on function public.staff_sick_recovered(uuid, date, boolean) to authenticated;

-- The driver: "I'm better", working again today or tomorrow (never before the
-- first sick day). Shifts come back only while the office has not handled the
-- report yet. Returns the report as the app shows it.
create function public.driver_sick_recovered(report uuid, back_day date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  today date := private.nl_today();
  r public.sick_reports;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into r from public.sick_reports x where x.id = report and x.driver_id = me;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if back_day is null or back_day < greatest(today, r.starts_on) or back_day > greatest(today, r.starts_on) + 1 then
    raise exception 'day out of range' using errcode = '22023';
  end if;
  perform private.sick_recover(r.id, back_day, 'driver', r.handled_at is null);
  select * into r from public.sick_reports where id = report;
  return private.sick_report_json(r);
end;
$$;
revoke all on function public.driver_sick_recovered(uuid, date) from public, anon;
grant execute on function public.driver_sick_recovered(uuid, date) to authenticated;

-- As in 20261206220000_driver_hours_documents_sick, plus whether and when the
-- driver is better, and whether they can still say so.
create or replace function private.sick_report_json(r public.sick_reports)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id,
    'starts_on', r.starts_on,
    'back', r.back,
    'back_on', r.back_on,
    'note', r.note,
    'callback', r.callback,
    'created_at', r.created_at,
    'handled', r.handled_at is not null,
    'can_undo', r.withdrawn_at is null and r.handled_at is null and r.recovered_at is null and r.created_at > now() - interval '2 hours',
    'recovered', r.recovered_at is not null,
    'recovered_by_office', r.recovered_at is not null and r.recovered_by is distinct from 'driver',
    'can_recover', r.withdrawn_at is null and r.recovered_at is null,
    'released', (
      select coalesce(jsonb_agg(jsonb_build_object('day', s.day, 'route', s.route, 'depot', dp.city) order by s.day), '[]'::jsonb)
      from public.plan_shifts s
      join public.depots dp on dp.id = s.depot_id
      where s.id = any (r.released)
    )
  )
$$;
revoke all on function private.sick_report_json(public.sick_reports) from public, anon, authenticated;
