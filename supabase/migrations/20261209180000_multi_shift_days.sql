-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Several shifts for one driver on one day (decided 2026-12-09).
--
-- A driver can drive more than one route a day, each with its own van, e.g.
-- route A in van 1 in the morning and route B in van 2 in the afternoon. Each
-- planned shift already had its own van check, clock, breaks and timecard;
-- what assumed one shift a day changes here:
--
--   * Planning: a driver may be planned several times on one day, also at
--     the same depot (the unique index plan_shifts_one_per_depot_day goes).
--     Overlapping times are allowed in Planning (the portal warns).
--   * Driver app: driver_today() also returns every shift of today
--     (`shifts`), and the driver may start any of them that is not done yet
--     (`shift` stays the suggested one: clocked in, else a van check under
--     way, else the first not clocked out by start time). Only one shift is
--     clocked in at a time: checking or clocking in for another shift is
--     refused until the open one is clocked out ("Clock out of your other
--     shift first.", hint: its route). A unique index keeps it so.
--   * Breaks count per day (Working Hours Act): the usual break at an
--     automatic clock-out, or when the driver's break does not fit, counts
--     all time clocked that day and the breaks of the day's other shifts;
--     the 5½ hour reminder counts the day's earlier shifts too, and is only
--     sent when no break was taken that day. Breaks are still taken inside a
--     shift.
--   * Swaps and the team leader: "planned that day" no longer means busy;
--     only a shift whose planned times overlap does (a shift without times,
--     and without depot times, counts as overlapping). The team leader's
--     driver picker lists where someone is planned already
--     (voorman_drivers.planned).
--   * A withdrawn sick report or a reopened leave request brings back a
--     cancelled shift unless an overlapping one was planned in the meantime.
--   * Team leader KPIs: a fine (per driver per day) and an incident (per
--     driver, depot and day) count once, on the driver's first shift that
--     day, instead of once per shift.
--
-- Needs 20261209160000_van_check_steps and 20261209170000_shift_breaks first.
-- push-send now names the route in "shift changed/cancelled" (a driver may
-- have two shifts that day): redeploy it.

begin;

-- ── Planning ─────────────────────────────────────────────────────────────

drop index if exists public.plan_shifts_one_per_depot_day;

-- When a planned shift runs, in Dutch local time: its own times, else the
-- depot's for that day (roster_days, else the standard week). An end at or
-- before the start is the next morning. Null when a time is not known.
create function private.plan_shift_span(s public.plan_shifts)
returns tsrange
language sql
stable
security definer
set search_path = ''
as $$
  select case when t.starts is null or t.ends is null then null else
    tsrange(s.day + t.starts, s.day + t.ends + case when t.ends <= t.starts then interval '1 day' else interval '0' end, '[)')
  end
  from (
    select
      coalesce(s.starts_at, rd.starts_at, dw.starts_at) as starts,
      coalesce(s.ends_at, rd.ends_at, dw.ends_at) as ends
    from (select 1) one
    left join public.roster_days rd on rd.depot_id = s.depot_id and rd.day = s.day
    left join public.depot_week dw on dw.depot_id = s.depot_id and dw.weekday = extract(isodow from s.day)::int
  ) t
$$;
revoke all on function private.plan_shift_span(public.plan_shifts) from public, anon, authenticated;

-- Whether s.driver_id has another shift (not cancelled, not s itself) on
-- s.day whose times overlap s. Unknown times count as overlapping.
create function private.shift_overlaps(s public.plan_shifts)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.plan_shifts o
    cross join lateral (select private.plan_shift_span(o) as span) os
    cross join lateral (select private.plan_shift_span(s) as span) ss
    where o.driver_id = s.driver_id
      and o.day = s.day
      and o.status <> 'cancelled'
      and o.id is distinct from s.id
      and (os.span is null or ss.span is null or os.span && ss.span)
  )
$$;
revoke all on function private.shift_overlaps(public.plan_shifts) from public, anon, authenticated;

-- True when `driver` cannot take shift `s`: a shift of their own that day
-- overlaps it, or they are sick, on leave or said they can't work.
create function private.driver_busy_for_shift(driver uuid, s public.plan_shifts)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c public.plan_shifts := s;
begin
  c.driver_id := driver;
  return private.shift_overlaps(c) or private.driver_busy_reason(driver, s.day) is not null;
end;
$$;
revoke all on function private.driver_busy_for_shift(uuid, public.plan_shifts) from public, anon, authenticated;

-- ── One shift clocked in at a time ───────────────────────────────────────

create unique index shift_clocks_one_open_per_driver on public.shift_clocks (driver_id) where clock_out_at is null;

-- The shift the app suggests: one still clocked in (also from yesterday, for a
-- shift past midnight), else one whose van check is under way, else today's
-- first not clocked out by start time, else today's last one. Only shifts in
-- a published week.
create or replace function private.driver_current_shift(me uuid)
returns public.plan_shifts
language sql
stable
security definer
set search_path = ''
as $$
  select s.*
  from public.plan_shifts s
  join public.plan_weeks w on w.week_start = s.day - (extract(isodow from s.day)::int - 1)
  left join public.shift_clocks k on k.plan_shift_id = s.id
  where s.driver_id = me
    and w.published_at is not null
    and s.status <> 'cancelled'
    and (
      s.day = private.nl_today()
      or (s.day = private.nl_today() - 1 and k.clock_in_at is not null and k.clock_out_at is null)
    )
  order by
    (k.clock_in_at is not null and k.clock_out_at is null) desc,
    (k.plan_shift_id is null and exists (select 1 from public.van_checks c where c.plan_shift_id = s.id)) desc,
    (k.clock_out_at is null) desc,
    case when k.clock_out_at is null then s.starts_at end asc nulls last,
    s.starts_at desc nulls last,
    s.created_at
  limit 1
$$;

-- The shifts the driver may work on now: today's (not cancelled, in a
-- published week) and one from yesterday still clocked in, in order.
create function private.driver_today_shifts(me uuid)
returns setof public.plan_shifts
language sql
stable
security definer
set search_path = ''
as $$
  select s.*
  from public.plan_shifts s
  join public.plan_weeks w on w.week_start = s.day - (extract(isodow from s.day)::int - 1)
  left join public.shift_clocks k on k.plan_shift_id = s.id
  where s.driver_id = me
    and w.published_at is not null
    and s.status <> 'cancelled'
    and (
      s.day = private.nl_today()
      or (s.day = private.nl_today() - 1 and k.clock_in_at is not null and k.clock_out_at is null)
    )
  order by s.day, s.starts_at nulls last, s.created_at
$$;
revoke all on function private.driver_today_shifts(uuid) from public, anon, authenticated;

-- A shift the driver may check or clock for: one of theirs for now (see
-- driver_today_shifts), not settled by the office yet, and, before it is
-- clocked in, no other shift of theirs still clocked in.
create or replace function private.my_workable_shift(shift uuid)
returns public.plan_shifts
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  ps public.plan_shifts;
  open_shift public.plan_shifts;
begin
  if me is null then
    raise exception 'Not signed in as a driver.' using errcode = '42501';
  end if;
  select * into ps from private.driver_today_shifts(me) t where t.id = shift;
  if ps.id is null then
    raise exception 'This is not your shift for today.' using errcode = 'P0002';
  end if;
  if ps.status <> 'planned' then
    raise exception 'The office has already settled this shift.' using errcode = '55000';
  end if;
  if not exists (select 1 from public.shift_clocks k where k.plan_shift_id = ps.id) then
    select s.* into open_shift
    from public.shift_clocks k
    join public.plan_shifts s on s.id = k.plan_shift_id
    where k.driver_id = me and k.clock_out_at is null and k.plan_shift_id <> ps.id
    limit 1;
    if open_shift.id is not null then
      raise exception 'Clock out of your other shift first.' using
        errcode = '55000',
        hint = coalesce(open_shift.route, (select d.district from public.depots d where d.id = open_shift.depot_id), '');
    end if;
  end if;
  return ps;
end;
$$;

-- ── Breaks per day ───────────────────────────────────────────────────────

-- What the driver's other clocked-out shifts of s.day hold: the time between
-- clock-in and clock-out, and their break minutes.
create function private.day_other_clocks(s public.plan_shifts, out worked interval, out pause int)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(k.clock_out_at - k.clock_in_at), interval '0'), coalesce(sum(k.break_minutes), 0)::int
  from public.plan_shifts o
  join public.shift_clocks k on k.plan_shift_id = o.id
  where o.driver_id = s.driver_id
    and o.day = s.day
    and o.id <> s.id
    and o.status <> 'cancelled'
    and k.clock_out_at is not null
$$;
revoke all on function private.day_other_clocks(public.plan_shifts) from public, anon, authenticated;

-- The usual break (Working Hours Act) for shift s clocked from from_at to
-- to_at, counting the whole day: the break for all time clocked that day,
-- less the breaks of the day's other shifts.
create function private.usual_day_break(s public.plan_shifts, from_at timestamptz, to_at timestamptz)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, private.usual_break((to_at - from_at) + d.worked) - d.pause)
  from private.day_other_clocks(s) d
$$;
revoke all on function private.usual_day_break(public.plan_shifts, timestamptz, timestamptz) from public, anon, authenticated;

-- ── The driver app ───────────────────────────────────────────────────────

-- As in 20261206180000_driver_van_check, plus `shifts`: every shift the driver
-- may work on now, each with `earlier` (the minutes clocked and the break of
-- that day's other clocked-out shifts, for the break reminder).
create or replace function public.driver_today()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  ps public.plan_shifts;
begin
  if me is null then
    return null;
  end if;
  ps := private.driver_current_shift(me);
  return jsonb_build_object(
    'today', private.nl_today(),
    'now', now(),
    'shift', case when ps.id is null then null else private.driver_shift_json(ps) end,
    'shifts', (
      select coalesce(jsonb_agg(
        private.driver_shift_json(t) || jsonb_build_object('earlier', jsonb_build_object(
          'worked_minutes', floor(extract(epoch from d.worked) / 60)::int,
          'break_minutes', d.pause
        ))
        order by t.day, t.starts_at nulls last, t.created_at
      ), '[]'::jsonb)
      from private.driver_today_shifts(me) t
      cross join lateral private.day_other_clocks(t) d
    )
  );
end;
$$;

-- ── Clock-out and the timer: the usual break per day ─────────────────────

-- Same as in 20261209170000_shift_breaks, except: when the entered break does
-- not fit past the planned end, the usual break counts the whole day.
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
  recorded int;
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
  if k.timecard_due and k.timecard_path is null then
    raise exception 'Upload the timecard first.' using errcode = '55000';
  end if;
  out_at := least(now(), private.auto_clock_out_at(ps, k.clock_in_at));
  auto := out_at < now();
  perform private.close_breaks(ps.id, out_at, 'clock_out');
  recorded := private.recorded_break(ps.id, k.clock_in_at, out_at);
  if recorded is not null then
    pause := private.fit_break(recorded, k.clock_in_at, out_at);
  elsif pause >= extract(epoch from out_at - k.clock_in_at) / 60 then
    if not auto then
      raise exception 'The break is longer than the shift.' using errcode = '22023';
    end if;
    pause := private.fit_break(private.usual_day_break(ps, k.clock_in_at, out_at), k.clock_in_at, out_at);
  end if;
  update public.shift_clocks s
  set clock_out_at = out_at, break_minutes = pause, auto_out = auto
  where s.plan_shift_id = ps.id
  returning * into k;
  return jsonb_build_object(
    'in', k.clock_in_at, 'out', k.clock_out_at, 'break_minutes', k.break_minutes, 'auto', k.auto_out,
    'breaks', private.driver_breaks_json(ps.id)
  );
end;
$$;

-- Same as in 20261209170000_shift_breaks, except: the usual break counts the
-- whole day, and the reminder comes after 5½ hours clocked that day (all
-- shifts) when no break was taken that day.
create or replace function private.clock_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  pause int;
  n int := 0;
  m int;
begin
  for r in
    select k.plan_shift_id, k.driver_id, k.clock_in_at, x.out_at, s as ps
    from public.shift_clocks k
    join public.plan_shifts s on s.id = k.plan_shift_id
    cross join lateral (select private.auto_clock_out_at(s, k.clock_in_at) as out_at) x
    where k.clock_out_at is null
      and x.out_at <= now()
    for update of k skip locked
  loop
    perform private.close_breaks(r.plan_shift_id, r.out_at, 'auto');
    pause := private.fit_break(
      coalesce(private.recorded_break(r.plan_shift_id, r.clock_in_at, r.out_at), private.usual_day_break(r.ps, r.clock_in_at, r.out_at)),
      r.clock_in_at, r.out_at
    );
    update public.shift_clocks k
    set clock_out_at = r.out_at, break_minutes = pause, auto_out = true
    where k.plan_shift_id = r.plan_shift_id and k.clock_out_at is null;
    if found and private.push_has_phone(r.driver_id) then
      insert into public.push_queue (driver_id, kind, data, dedupe_key)
      select
        r.driver_id,
        'clock_auto',
        jsonb_build_object(
          'shift', private.push_shift_json(s),
          'out', to_char(r.out_at at time zone 'Europe/Amsterdam', 'HH24:MI'),
          'break_minutes', pause
        ),
        'clock_auto:' || r.plan_shift_id
      from public.plan_shifts s
      where s.id = r.plan_shift_id
      on conflict (dedupe_key) do nothing;
      get diagnostics m = row_count;
      n := n + m;
    end if;
  end loop;

  -- 5½ hours clocked that day without a break, and not about to be clocked out.
  with due as (
    update public.shift_clocks k
    set break_reminded_at = now()
    from public.plan_shifts s
    cross join lateral private.day_other_clocks(s) d
    where s.id = k.plan_shift_id
      and k.clock_out_at is null
      and k.break_reminded_at is null
      and (now() - k.clock_in_at) + d.worked >= interval '5 hours 30 minutes'
      and d.pause = 0
      and not exists (select 1 from public.shift_breaks b where b.plan_shift_id = k.plan_shift_id)
      and private.auto_clock_out_at(s, k.clock_in_at) > now() + interval '15 minutes'
    returning k.plan_shift_id, k.driver_id, k.clock_in_at
  )
  insert into public.push_queue (driver_id, kind, data, dedupe_key)
  select
    d.driver_id,
    'break_reminder',
    jsonb_build_object(
      'shift', private.push_shift_json(s),
      'in', to_char(d.clock_in_at at time zone 'Europe/Amsterdam', 'HH24:MI')
    ),
    'break_reminder:' || d.plan_shift_id
  from due d
  join public.plan_shifts s on s.id = d.plan_shift_id
  where private.push_has_phone(d.driver_id)
  on conflict (dedupe_key) do nothing;
  get diagnostics m = row_count;
  n := n + m;

  if n > 0 then
    perform private.push_kick();
  end if;
end;
$$;

-- ── Swaps, leave, sick and the team leader: overlapping shifts only ──────

-- As in 20261209080000_voorman_phase2, except: being planned that day is no
-- longer a reason (see private.shift_overlaps for that). 'unavailable',
-- 'leave', 'sick', or null when free. except_shift is no longer used.
create or replace function private.driver_busy_reason(driver uuid, d date, except_shift uuid default null)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.sick_reports s
      where s.driver_id = driver and s.withdrawn_at is null
        and d >= s.starts_on and d < coalesce(s.back_on, greatest(s.starts_on + 1, private.nl_today() + 1))
    ) then 'sick'
    when exists (
      select 1 from public.leave_requests r
      where r.driver_id = driver and r.status = 'approved' and d between r.starts_on and r.ends_on
    ) then 'leave'
    when exists (
      select 1 from public.driver_availability a where a.driver_id = driver and a.day = d and not a.available
    ) then 'unavailable'
  end
$$;

-- As in 20261209080000_voorman_phase2, except: `busy` no longer says
-- 'planned' (a driver may take more than one shift a day), and `planned`
-- lists the shifts they already have that day ({ id, depot, starts_at,
-- ends_at, route }, by start). planned_at stays: the first one's city.
create or replace function public.voorman_drivers(day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  depots text[] := private.my_voorman_depots();
begin
  if me is null or cardinality(depots) = 0 then
    return null;
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id,
        'name', btrim(d.full_name),
        'licences', d.licences,
        'busy', private.driver_busy_reason(d.id, voorman_drivers.day),
        'planned_at', (
          select dp.city from public.plan_shifts p join public.depots dp on dp.id = p.depot_id
          where p.driver_id = d.id and p.day = voorman_drivers.day and p.status <> 'cancelled'
          order by p.starts_at nulls last, p.created_at
          limit 1
        ),
        'planned', (
          select coalesce(jsonb_agg(jsonb_build_object(
              'id', p.id,
              'depot', dp.city,
              'starts_at', to_char(p.starts_at, 'HH24:MI'),
              'ends_at', to_char(p.ends_at, 'HH24:MI'),
              'route', p.route
            ) order by p.starts_at nulls last, p.created_at), '[]'::jsonb)
          from public.plan_shifts p join public.depots dp on dp.id = p.depot_id
          where p.driver_id = d.id and p.day = voorman_drivers.day and p.status <> 'cancelled'
        )
      ) order by btrim(d.full_name)), '[]'::jsonb)
    from public.drivers d
    where d.id in (select private.team_of(depots)) and d.id <> me
  );
end;
$$;

-- As in 20261209080000_voorman_phase2, except: a driver who already has a
-- shift that day may get another, as long as the times do not overlap
-- (23505, detail 'overlap'). Sick, leave or "can't work" still refuse (detail
-- the reason).
create or replace function public.voorman_shift_save(
  shift uuid,
  day date,
  depot text,
  driver uuid,
  starts_at time,
  ends_at time,
  route text default null,
  note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  depots text[] := private.my_voorman_depots();
  ps public.plan_shifts;
  clean_route text := left(nullif(regexp_replace(btrim(coalesce(voorman_shift_save.route, '')), '\s+', ' ', 'g'), ''), 61);
  clean_note text := nullif(btrim(coalesce(voorman_shift_save.note, '')), '');
  why text;
  cand public.plan_shifts;
  new_id uuid;
begin
  if me is null or cardinality(depots) = 0 then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if not (depot = any (depots)) then
    raise exception 'Not one of your depots.' using errcode = '42501';
  end if;
  if day is null or day < private.nl_today() then
    raise exception 'This day has passed.' using errcode = '55000';
  end if;
  if not private.week_published(day) then
    raise exception 'This week is not published yet.' using errcode = '55000';
  end if;
  if driver = me then
    raise exception 'Ask the office to change your own shift.' using errcode = '42501';
  end if;
  if not exists (select 1 from private.team_of(depots) as t where t = driver) then
    raise exception 'Not a driver of your depots.' using errcode = 'P0002';
  end if;
  if length(clean_route) > 60 then
    raise exception 'Route too long.' using errcode = '22023';
  end if;
  if length(clean_note) > 500 then
    raise exception 'Note too long.' using errcode = '22023';
  end if;

  if shift is not null then
    ps := private.voorman_shift(shift);
    if ps.status <> 'planned' then
      raise exception 'This shift can no longer be changed.' using errcode = '55000';
    end if;
    if exists (select 1 from public.shift_clocks k where k.plan_shift_id = ps.id) then
      raise exception 'Already clocked in.' using errcode = '55000';
    end if;
  end if;

  why := private.driver_busy_reason(driver, day, shift);
  if why is not null then
    raise exception 'This driver is not free that day.' using errcode = '23505', detail = why;
  end if;
  cand.id := shift;
  cand.day := voorman_shift_save.day;
  cand.depot_id := depot;
  cand.driver_id := driver;
  cand.starts_at := voorman_shift_save.starts_at;
  cand.ends_at := voorman_shift_save.ends_at;
  if private.shift_overlaps(cand) then
    raise exception 'This driver has another shift at that time.' using errcode = '23505', detail = 'overlap';
  end if;

  perform set_config('tc.voorman', 'on', true);
  if shift is null then
    insert into public.plan_shifts (day, depot_id, driver_id, route, starts_at, ends_at, note)
    values (voorman_shift_save.day, depot, driver, clean_route, voorman_shift_save.starts_at, voorman_shift_save.ends_at, clean_note)
    returning plan_shifts.id into new_id;
  else
    update public.plan_shifts s
    set day = voorman_shift_save.day,
        depot_id = depot,
        driver_id = driver,
        route = clean_route,
        starts_at = voorman_shift_save.starts_at,
        ends_at = voorman_shift_save.ends_at,
        note = clean_note
    where s.id = ps.id
    returning s.id into new_id;
  end if;
  perform set_config('tc.voorman', 'off', true);
  perform private.push_kick();
  return new_id;
end;
$$;

-- As in 20261207220000_driver_leave_swaps, except: "free" means no shift of
-- their own overlaps this one (and not sick, on leave or "can't work").
create or replace function public.driver_swap_colleagues(shift uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  s public.plan_shifts;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into s from public.plan_shifts p where p.id = shift and p.driver_id = me;
  if s.id is null or s.status <> 'planned' or not private.push_day_live(s.day) then
    raise exception 'shift not open' using errcode = '55000';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
    from (
      select d.id, private.driver_short_name(d.id) as name
      from public.drivers d
      join public.driver_logins l on l.driver_id = d.id
      where d.id <> me
        and d.employment in ('Onboarding', 'Active')
        and (exists (
          select 1 from public.placements pl
          where pl.driver_id = d.id and pl.depot_id = s.depot_id
            and pl.starts_on <= s.day and (pl.ends_on is null or pl.ends_on >= s.day)
        ) or exists (
          select 1 from public.plan_shifts p
          where p.driver_id = d.id and p.depot_id = s.depot_id and p.status <> 'cancelled'
            and p.day between s.day - 56 and s.day + 28
        ))
        and not private.driver_busy_for_shift(d.id, s)
    ) c
  ), '[]'::jsonb);
end;
$$;

-- As in 20261207220000_driver_leave_swaps, except: accepting checks that no
-- shift of their own overlaps this one (instead of none that day).
create or replace function public.driver_swap_answer(swap uuid, accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  w public.shift_swaps;
  s public.plan_shifts;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into w from public.shift_swaps x where x.id = swap and x.to_driver = me for update;
  if w.id is null or w.status <> 'asked' then
    raise exception 'no longer open' using errcode = '55000';
  end if;
  select * into s from public.plan_shifts p where p.id = w.shift_id;
  if accept and (s.id is null or s.status <> 'planned' or s.driver_id <> w.from_driver or not private.push_day_live(s.day)) then
    raise exception 'no longer open' using errcode = '55000';
  end if;
  if accept and private.driver_busy_for_shift(me, s) then
    raise exception 'not free that day' using errcode = '23505';
  end if;

  update public.shift_swaps
  set status = case when accept then 'accepted' else 'declined' end, answered_at = now()
  where id = w.id
  returning * into w;

  perform private.push_add(w.from_driver, 'swap_update',
    jsonb_build_object('event', case when accept then 'accepted' else 'declined' end,
                       'name', private.driver_short_name(me), 'shift', w.shift),
    'swap:' || w.id || ':' || w.status);
  perform private.push_kick();
  return private.swap_json(w, me);
end;
$$;

-- As in 20261209080000_voorman_phase2, except: approving checks that no shift
-- of the colleague overlaps this one (instead of none that day).
create or replace function public.swap_decide(swap uuid, approve boolean, note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.shift_swaps;
  s public.plan_shifts;
  msg text := left(nullif(btrim(swap_decide.note), ''), 500);
  staff boolean;
begin
  select * into w from public.shift_swaps x where x.id = swap for update;
  if w.id is null then
    raise exception 'not found' using errcode = '55000';
  end if;
  staff := private.may_plan(w.depot_id, 2);
  if not staff and not private.voorman_may_swap(w) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if w.status <> 'accepted' then
    raise exception 'no longer open' using errcode = '55000';
  end if;

  if approve then
    select * into s from public.plan_shifts p where p.id = w.shift_id for update;
    if s.id is null or s.status <> 'planned' or s.driver_id <> w.from_driver then
      raise exception 'shift changed' using errcode = '55000';
    end if;
    if private.driver_busy_for_shift(w.to_driver, s) then
      raise exception 'colleague planned that day' using errcode = '23505';
    end if;
  end if;

  update public.shift_swaps
  set status = case when approve then 'approved' else 'rejected' end,
      decided_at = now(),
      decided_by = case when staff then auth.jwt() ->> 'email' else private.voorman_label() end,
      decided_by_voorman = case when staff then null else private.my_driver_id() end,
      decision_note = msg
  where id = w.id;

  if approve then
    perform set_config('tc.push_quiet', 'on', true);
    update public.plan_shifts set driver_id = w.to_driver where id = w.shift_id;
    perform set_config('tc.push_quiet', 'off', true);
    perform private.push_add(w.from_driver, 'swap_update',
      jsonb_build_object('event', 'approved_from', 'name', private.driver_short_name(w.to_driver), 'shift', w.shift),
      'swap:' || w.id || ':approved:from');
    perform private.push_add(w.to_driver, 'swap_update',
      jsonb_build_object('event', 'approved_to', 'name', private.driver_short_name(w.from_driver),
                         'shift', (select private.push_shift_json(p) from public.plan_shifts p where p.id = w.shift_id)),
      'swap:' || w.id || ':approved:to');
  else
    perform private.push_add(w.from_driver, 'swap_update',
      jsonb_build_object('event', 'rejected', 'note', msg, 'shift', w.shift), 'swap:' || w.id || ':rejected:from');
    perform private.push_add(w.to_driver, 'swap_update',
      jsonb_build_object('event', 'rejected', 'note', msg, 'shift', w.shift), 'swap:' || w.id || ':rejected:to');
  end if;
  perform private.push_kick();
end;
$$;

-- As in 20261209080000_voorman_phase2, except: a shift the approval
-- cancelled comes back unless another shift overlapping it was planned since
-- (instead of any other shift that day).
create or replace function public.leave_reopen(request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.leave_requests;
begin
  if not (private.may('planning', 2) or private.may('leave', 2)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into r from public.leave_requests x where x.id = request for update;
  if r.id is null or r.status not in ('approved', 'rejected') then
    raise exception 'not decided' using errcode = '55000';
  end if;

  if r.status = 'approved' then
    delete from public.driver_availability a
    where a.driver_id = r.driver_id and a.day between r.starts_on and r.ends_on
      and not a.available and a.source = 'Office';
    update public.plan_shifts s
    set status = 'planned'
    where s.id = any (r.released)
      and s.status = 'cancelled'
      and s.day >= private.nl_today()
      and not private.shift_overlaps(s);
  end if;

  update public.leave_requests
  set status = 'pending', decided_at = null, decided_by = null, decided_by_voorman = null,
      decision_note = null, released = '{}'
  where id = r.id;
end;
$$;

-- As in 20261209080000_voorman_phase2, except: moving the shift back checks
-- that no shift of the first driver overlaps it (instead of none that day).
create or replace function public.swap_reopen(swap uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.shift_swaps;
  s public.plan_shifts;
  back public.plan_shifts;
begin
  select * into w from public.shift_swaps x where x.id = swap for update;
  if w.id is null or not private.may_plan(w.depot_id, 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if w.status not in ('approved', 'rejected') then
    raise exception 'not decided' using errcode = '55000';
  end if;
  if w.status = 'approved' then
    select * into s from public.plan_shifts p where p.id = w.shift_id for update;
    if s.id is null or s.status <> 'planned' or s.driver_id <> w.to_driver or s.day < private.nl_today()
       or exists (select 1 from public.shift_clocks k where k.plan_shift_id = s.id) then
      raise exception 'shift changed' using errcode = '55000';
    end if;
    back := s;
    back.driver_id := w.from_driver;
    if private.shift_overlaps(back) then
      raise exception 'driver planned that day' using errcode = '23505';
    end if;
    update public.plan_shifts p set driver_id = w.from_driver where p.id = s.id;
  end if;
  update public.shift_swaps
  set status = 'accepted', decided_at = null, decided_by = null, decided_by_voorman = null, decision_note = null
  where id = w.id;
end;
$$;

-- As in 20261206220000_driver_hours_documents_sick, except: without the
-- unique index, a cancelled shift comes back unless a shift overlapping it
-- was planned in the meantime.
create or replace function public.driver_sick_withdraw(report uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  r public.sick_reports;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into r from public.sick_reports x where x.id = report and x.driver_id = me for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if r.withdrawn_at is not null or r.handled_at is not null or r.created_at <= now() - interval '2 hours' then
    raise exception 'too late' using errcode = '55000';
  end if;
  update public.sick_reports set withdrawn_at = now() where id = r.id;
  -- Planned again in the meantime: leave it to the planner.
  update public.plan_shifts p
  set status = 'planned'
  where p.id = any (r.released) and p.status = 'cancelled' and not private.shift_overlaps(p);
end;
$$;

-- ── Team leader KPIs: fines and incidents once per driver-day ───────────

-- As in 20261209100000_voorman_kpis, except: an incident counts on the
-- driver's first shift that day at its depot, and a fine on their first
-- shift that day at the voorman's depots, not on each shift.
create or replace function public.voorman_kpis(weeks int default 4)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  depots text[] := private.my_voorman_depots();
  n int := greatest(1, least(coalesce(voorman_kpis.weeks, 4), 26));
  monday date := private.nl_today() - (extract(isodow from private.nl_today())::int - 1);
  from_day date := monday - 7 * n;
  to_day date := monday - 1;
begin
  if me is null or cardinality(depots) = 0 then
    return null;
  end if;
  return jsonb_build_object(
    'from', from_day,
    'to', to_day,
    'weeks', n,
    'rows', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'driver_id', r.driver_id,
          'name', btrim(d.full_name),
          'me', r.driver_id = me,
          'depot_id', r.depot_id,
          'week', r.week,
          'shifts', r.shifts,
          'timed', r.timed,
          'on_time', r.on_time,
          'no_show', r.no_show,
          'sick', r.sick,
          'damage', r.damage,
          'fines', r.fines
        ) order by r.week, btrim(d.full_name)), '[]'::jsonb)
      from (
        select
          x.driver_id,
          x.depot_id,
          x.week,
          count(*) filter (where x.counts) as shifts,
          count(*) filter (where x.timed) as timed,
          count(*) filter (where x.timed and x.on_time) as on_time,
          count(*) filter (where x.status = 'no_show') as no_show,
          count(*) filter (where x.sick) as sick,
          sum(x.damage) as damage,
          sum(x.fines) as fines
        from (
          select
            s.driver_id,
            s.depot_id,
            s.day - (extract(isodow from s.day)::int - 1) as week,
            s.status,
            s.status in ('planned', 'confirmed', 'no_show') as counts,
            k.clock_in_at is not null and s.starts_at is not null as timed,
            k.clock_in_at <= ((s.day + s.starts_at) at time zone 'Europe/Amsterdam') + interval '15 minutes' as on_time,
            s.status = 'cancelled' and exists (
              select 1 from public.sick_reports sr where s.id = any (sr.released)
            ) as sick,
            case when s.status = 'cancelled' then 0 else
              (select count(*) from public.van_checks c
               where c.plan_shift_id = s.id and c.completed_at is not null and c.damage)
              + case when s.id = (
                  select o.id from public.plan_shifts o
                  where o.driver_id = s.driver_id and o.depot_id = s.depot_id and o.day = s.day and o.status <> 'cancelled'
                  order by o.starts_at nulls last, o.created_at, o.id
                  limit 1
                ) then
                  (select count(*) from public.incidents i
                   where i.driver_id = s.driver_id and i.depot_id = s.depot_id
                     and (i.reported_at at time zone 'Europe/Amsterdam')::date = s.day)
                else 0 end
            end as damage,
            case when s.status = 'cancelled' or s.id <> (
                select o.id from public.plan_shifts o
                where o.driver_id = s.driver_id and o.depot_id = any (depots) and o.day = s.day and o.status <> 'cancelled'
                order by o.starts_at nulls last, o.created_at, o.id
                limit 1
              ) then 0 else
              (select count(*) from public.driver_charges f
               where f.driver_id = s.driver_id and f.kind = 'Traffic fine'
                 and f.status <> 'Waived' and f.occurred_on = s.day)
            end as fines
          from public.plan_shifts s
          left join public.shift_clocks k on k.plan_shift_id = s.id
          where s.depot_id = any (depots)
            and s.day between from_day and to_day
        ) x
        group by x.driver_id, x.depot_id, x.week
      ) r
      join public.drivers d on d.id = r.driver_id
      where r.shifts > 0 or r.sick > 0
    )
  );
end;
$$;

commit;
