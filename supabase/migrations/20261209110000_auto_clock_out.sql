-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Auto clock-out at the planned end (decided 2026-12-09).
--
-- A driver who is still clocked in when the planned end of their shift has
-- passed is clocked out by the database, with the planned end as the
-- clock-out time, also when nobody has the app open:
--   * the end is the shift's own end time, else the depot's end time for that
--     day (roster_days, else the standard week in depot_week);
--   * an end at or before the start is the next morning (a night shift);
--   * no end anywhere, or an end before the clock-in (they clocked in after
--     the shift was over): 12 hours after clocking in;
--   * never later than 14 hours after clocking in, as a safety net;
--   * the break is the usual one by the Working Hours Act for the time
--     between clock-in and clock-out: 30 min past 5.5 hours, 45 past 10;
--   * shift_clocks.auto_out marks it, so the driver app and the office can
--     tell it from a driver's own clock-out, and the driver gets a push
--     (kind clock_auto).
-- Overtime is not recorded: the office changes the end in Confirm hours.
-- A driver who slides to clock out after the planned end, before the timer
-- got to it, is clocked out at the planned end in the same way (their break
-- kept when it fits).
--
-- Every clock belongs to a planned shift (shift_clocks.plan_shift_id), so a
-- driver can never be clocked in without one.
--
-- A new timer, clock-tick, runs every minute. push-send has the new text:
-- redeploy it (supabase functions deploy push-send --no-verify-jwt).

begin;

-- ── The mark ─────────────────────────────────────────────────────────────

alter table public.shift_clocks add column auto_out boolean not null default false;
comment on column public.shift_clocks.auto_out is
  'True when the database clocked the driver out at the planned end of the shift, because they had not clocked out themselves.';

-- The timer looks at the clocks still open: few rows.
create index shift_clocks_open on public.shift_clocks (clock_in_at) where clock_out_at is null;

-- ── When ─────────────────────────────────────────────────────────────────

-- When the database clocks out the driver of shift `s` who clocked in at
-- `clocked_in`: always after the clock-in.
create function private.auto_clock_out_at(s public.plan_shifts, clocked_in timestamptz)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select least(
    case
      when e.end_at is not null and e.end_at > clocked_in then e.end_at
      else clocked_in + interval '12 hours'
    end,
    clocked_in + interval '14 hours'
  )
  from (
    select ((s.day + t.ends) at time zone 'Europe/Amsterdam')
           + case when t.starts is not null and t.ends <= t.starts then interval '1 day' else interval '0' end as end_at
    from (
      select
        coalesce(s.ends_at, rd.ends_at, dw.ends_at) as ends,
        coalesce(s.starts_at, rd.starts_at, dw.starts_at) as starts
      from (select 1) one
      left join public.roster_days rd on rd.depot_id = s.depot_id and rd.day = s.day
      left join public.depot_week dw on dw.depot_id = s.depot_id and dw.weekday = extract(isodow from s.day)::int
    ) t
  ) e
$$;
revoke all on function private.auto_clock_out_at(public.plan_shifts, timestamptz) from public, anon, authenticated;

-- The break the Working Hours Act asks for, for this much time at work.
create function private.usual_break(worked interval)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when worked > interval '10 hours' then 45 when worked > interval '5 hours 30 minutes' then 30 else 0 end
$$;
revoke all on function private.usual_break(interval) from public, anon, authenticated;

-- ── The timer ────────────────────────────────────────────────────────────

alter table public.push_queue drop constraint push_queue_kind_check;
alter table public.push_queue add constraint push_queue_kind_check check (kind in (
  'reminder_evening', 'reminder_soon', 'week_published',
  'shift_added', 'shift_changed', 'shift_cancelled',
  'doc_rejected', 'doc_accepted', 'doc_expiring',
  'hours_approved', 'payslip', 'welcome', 'message',
  'leave_decided', 'swap_request', 'swap_update',
  'team_sick', 'team_late', 'team_damage', 'team_request', 'team_weekly',
  'clock_auto'
));

-- Clocks out everyone whose planned end has passed, and tells them.
create function private.clock_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  with due as (
    select k.plan_shift_id, x.out_at
    from public.shift_clocks k
    join public.plan_shifts s on s.id = k.plan_shift_id
    cross join lateral (select private.auto_clock_out_at(s, k.clock_in_at) as out_at) x
    where k.clock_out_at is null
      and x.out_at <= now()
    for update of k skip locked
  ),
  done as (
    update public.shift_clocks k
    set clock_out_at = due.out_at,
        break_minutes = private.usual_break(due.out_at - k.clock_in_at),
        auto_out = true
    from due
    where k.plan_shift_id = due.plan_shift_id
      and k.clock_out_at is null
    returning k.plan_shift_id, k.driver_id, k.clock_out_at, k.break_minutes
  )
  insert into public.push_queue (driver_id, kind, data, dedupe_key)
  select
    d.driver_id,
    'clock_auto',
    jsonb_build_object(
      'shift', private.push_shift_json(s),
      'out', to_char(d.clock_out_at at time zone 'Europe/Amsterdam', 'HH24:MI'),
      'break_minutes', d.break_minutes
    ),
    'clock_auto:' || d.plan_shift_id
  from done d
  join public.plan_shifts s on s.id = d.plan_shift_id
  where private.push_has_phone(d.driver_id)
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;

  if n > 0 then
    perform private.push_kick();
  end if;
end;
$$;
revoke all on function private.clock_tick() from public, anon, authenticated;

select cron.schedule('clock-tick', '* * * * *', 'select private.clock_tick()');

-- ── The driver app ───────────────────────────────────────────────────────

-- Same as in 20261206180000_driver_van_check, plus in the clock: whether the
-- database clocked out (auto) and, while clocked in, when it will (auto_at).
create or replace function private.driver_shift_json(ps public.plan_shifts)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', ps.id,
    'day', ps.day,
    'partner', p.name,
    'depot', dp.city,
    'district', dp.district,
    'route', ps.route,
    'vehicle', v.plate,
    'starts_at', to_char(ps.starts_at, 'HH24:MI'),
    'ends_at', to_char(ps.ends_at, 'HH24:MI'),
    'note', ps.note,
    'check', (
      select jsonb_build_object(
        'id', c.id,
        'plate', c.plate,
        'method', c.method,
        'matched', c.matched,
        'photos', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(c.photos) k),
        'damage', c.damage,
        'damage_note', c.damage_note,
        'completed_at', c.completed_at
      )
      from public.van_checks c where c.plan_shift_id = ps.id
    ),
    'clock', (
      select jsonb_build_object(
        'in', k.clock_in_at,
        'out', k.clock_out_at,
        'break_minutes', k.break_minutes,
        'auto', k.auto_out,
        'auto_at', case when k.clock_out_at is null then private.auto_clock_out_at(ps, k.clock_in_at) end
      )
      from public.shift_clocks k where k.plan_shift_id = ps.id
    )
  )
  from public.depots dp
  join public.partners p on p.id = dp.partner_id
  left join public.vehicles v on v.id = ps.vehicle_id
  where dp.id = ps.depot_id
$$;

-- Same as in 20261206180000_driver_van_check, except: past the planned end
-- the clock-out is the planned end (auto), and after an automatic clock-out
-- the driver hears so.
create or replace function public.driver_clock_out(shift uuid, break_minutes int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ps public.plan_shifts := private.my_workable_shift(shift);
  k public.shift_clocks;
  out_at timestamptz;
  auto boolean;
  pause int := driver_clock_out.break_minutes;
begin
  if pause is null or pause < 0 or pause > 600 then
    raise exception 'Invalid break.' using errcode = '22023';
  end if;
  select * into k from public.shift_clocks s where s.plan_shift_id = ps.id for update;
  if k.plan_shift_id is null then
    raise exception 'Not clocked in.' using errcode = '55000';
  end if;
  if k.clock_out_at is not null then
    if k.auto_out then
      raise exception 'Clocked out automatically at the planned end.' using errcode = '55000';
    end if;
    raise exception 'Already clocked out.' using errcode = '55000';
  end if;
  out_at := least(now(), private.auto_clock_out_at(ps, k.clock_in_at));
  auto := out_at < now();
  if pause >= extract(epoch from out_at - k.clock_in_at) / 60 then
    if not auto then
      raise exception 'The break is longer than the shift.' using errcode = '22023';
    end if;
    pause := private.usual_break(out_at - k.clock_in_at);
  end if;
  update public.shift_clocks s
  set clock_out_at = out_at, break_minutes = pause, auto_out = auto
  where s.plan_shift_id = ps.id
  returning * into k;
  return jsonb_build_object('in', k.clock_in_at, 'out', k.clock_out_at, 'break_minutes', k.break_minutes, 'auto', k.auto_out);
end;
$$;

commit;
