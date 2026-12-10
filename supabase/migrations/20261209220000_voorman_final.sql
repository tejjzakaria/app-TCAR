-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Team leader actions are final (decided 2026-12-10): nothing a team leader
-- does waits for or can be undone by the office.
--
--   1. Leave and swaps a team leader decided can no longer be reopened by
--      the office: leave_reopen and swap_reopen go. Who decided stays on the
--      row (decided_by, decided_by_voorman).
--   2. A team leader may change their own shifts and decide their own leave
--      and swaps, like any other driver's of their depots.
--   3. A team leader plans weeks the office has not published yet. Drivers
--      still see a week only once it is published, and edits in such a week
--      send no pushes (push_day_live).
--   4. A team leader may change the van of a shift after the driver clocked
--      in. Other changes (times, driver, removing) still stop at clock-in:
--      the clock is the driver's hours.
--   5. A team leader approves their depots' hours: per shift, the worked
--      times and break (from the clock, else the plan) or a no-show. That is
--      Confirm hours and Approve in one step, so the hours are final for
--      payroll and the driver gets the usual "hours approved" push. Approved
--      hours can't be changed by a team leader afterwards.
--
--   shifts.approved_by           who approved: a team member's email, or
--                                "<name> (voorman)"
--   shifts.approved_by_voorman   the team leader who approved, else null
--
--   voorman_hours(day)           a day's shifts at their depots, with clock and hours
--   voorman_hours_save(items)    confirm + approve, or mark a no-show

-- ── 1. No reopening ────────────────────────────────────────────────────

drop function if exists public.leave_reopen(uuid);
drop function if exists public.swap_reopen(uuid);

-- ── 2–4. Own shifts, unpublished weeks, van after clock-in ─────────────

create or replace function private.voorman_shift(shift uuid, allow_past boolean default false)
returns public.plan_shifts
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  depots text[] := private.my_voorman_depots();
  ps public.plan_shifts;
begin
  if me is null or cardinality(depots) = 0 then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  select * into ps from public.plan_shifts s where s.id = shift for update;
  if ps.id is null or not (ps.depot_id = any (depots)) then
    raise exception 'Shift not found.' using errcode = 'P0002';
  end if;
  if not allow_past and ps.day < private.nl_today() then
    raise exception 'This day has passed.' using errcode = '55000';
  end if;
  return ps;
end;
$$;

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

create or replace function public.voorman_set_van(shift uuid, vehicle uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  depots text[] := private.my_voorman_depots();
  ps public.plan_shifts;
  ps_new public.plan_shifts;
  other public.plan_shifts;
  other_new public.plan_shifts;
begin
  if me is null or cardinality(depots) = 0 then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;

  select * into ps from public.plan_shifts s where s.id = shift for update;
  if ps.id is null or not (ps.depot_id = any (depots)) then
    raise exception 'Shift not found.' using errcode = 'P0002';
  end if;
  if ps.status <> 'planned' then
    raise exception 'This shift can no longer be changed.' using errcode = '55000';
  end if;
  if ps.day < private.nl_today() then
    raise exception 'This day has passed.' using errcode = '55000';
  end if;
  if not exists (select 1 from public.vehicles v where v.id = vehicle and v.status = 'Active' and v.archived_at is null) then
    raise exception 'Unknown van.' using errcode = 'P0002';
  end if;
  if ps.vehicle_id is not distinct from vehicle then
    return jsonb_build_object('swapped_with', null);
  end if;

  select * into other from public.plan_shifts s
  where s.vehicle_id = vehicle and s.day = ps.day and s.status <> 'cancelled' and s.id <> ps.id
  order by s.starts_at nulls last
  limit 1
  for update;

  if other.id is not null then
    if not (other.depot_id = any (depots)) then
      raise exception 'This van is planned at another depot.' using errcode = '55000';
    end if;
    if other.status <> 'planned' or exists (select 1 from public.shift_clocks k where k.plan_shift_id = other.id) then
      raise exception 'This van is already in use.' using errcode = '55000';
    end if;
    update public.plan_shifts s set vehicle_id = ps.vehicle_id where s.id = other.id returning * into other_new;
    perform private.push_van_changed(other, other_new);
  end if;

  update public.plan_shifts s set vehicle_id = vehicle where s.id = ps.id returning * into ps_new;
  perform private.push_van_changed(ps, ps_new);
  perform private.push_kick();

  return jsonb_build_object('swapped_with', case when other.id is not null then private.driver_short_name(other.driver_id) end);
end;
$$;

create or replace function private.voorman_may_leave(driver uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.my_driver_id() is not null
    and private.voorman_sees(driver)
$$;

create or replace function private.voorman_may_swap(w public.shift_swaps)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.my_driver_id() is not null
    and w.depot_id = any (private.my_voorman_depots())
$$;

create or replace function public.voorman_requests()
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
  return jsonb_build_object(
    'leave', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', r.id,
          'driver', btrim(d.full_name),
          'kind', r.kind,
          'starts_on', r.starts_on,
          'ends_on', r.ends_on,
          'note', r.note,
          'created_at', r.created_at,
          'shifts', (
            select coalesce(jsonb_agg(jsonb_build_object('day', s.day, 'depot', dp.city, 'route', s.route) order by s.day), '[]'::jsonb)
            from public.plan_shifts s join public.depots dp on dp.id = s.depot_id
            where s.driver_id = r.driver_id and s.status = 'planned' and s.day between r.starts_on and r.ends_on
          )
        ) order by r.starts_on), '[]'::jsonb)
      from public.leave_requests r
      join public.drivers d on d.id = r.driver_id
      where r.status = 'pending'
        and r.driver_id in (select private.team_of(depots))
    ),
    'swaps', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', w.id,
          'from', btrim(fd.full_name),
          'to', btrim(td.full_name),
          'shift', w.shift,
          'depot_id', w.depot_id,
          'note', w.note,
          'answered_at', w.answered_at
        ) order by w.answered_at), '[]'::jsonb)
      from public.shift_swaps w
      join public.drivers fd on fd.id = w.from_driver
      join public.drivers td on td.id = w.to_driver
      where w.status = 'accepted' and w.depot_id = any (depots)
    )
  );
end;
$$;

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
    where d.id in (select private.team_of(depots))
  );
end;
$$;

create or replace function public.voorman_week(week_start date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  depots text[] := private.my_voorman_depots();
  today date := private.nl_today();
  monday date := coalesce(week_start, today - (extract(isodow from today)::int - 1));
  published timestamptz;
begin
  if me is null or cardinality(depots) = 0 then
    return null;
  end if;
  if extract(isodow from monday) <> 1 then
    raise exception 'Not a Monday.' using errcode = '22023';
  end if;
  select w.published_at into published from public.plan_weeks w where w.week_start = monday;

  return jsonb_build_object(
    'today', today,
    'now', to_char(now() at time zone 'Europe/Amsterdam', 'HH24:MI'),
    'week_start', monday,
    'published', published is not null,
    'shifts', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id,
          'day', s.day,
          'depot_id', s.depot_id,
          'driver_id', s.driver_id,
          'driver', btrim(d.full_name),
          'phone', d.phone,
          'mine', s.driver_id = me,
          'route', s.route,
          'vehicle_id', s.vehicle_id,
          'vehicle', v.plate,
          'starts_at', to_char(s.starts_at, 'HH24:MI'),
          'ends_at', to_char(s.ends_at, 'HH24:MI'),
          'note', s.note,
          'status', s.status,
          'off', case when s.status = 'cancelled' then (
            case
              when exists (select 1 from public.sick_reports r where r.driver_id = s.driver_id and r.withdrawn_at is null and s.id = any (r.released)) then 'sick'
              when exists (select 1 from public.leave_requests r where r.driver_id = s.driver_id and r.status = 'approved' and s.id = any (r.released)) then 'leave'
            end
          ) end,
          'check', (
            select jsonb_build_object('id', c.id, 'plate', c.plate, 'matched', c.matched, 'damage', c.damage, 'damage_note', c.damage_note,
                                      'done_at', c.completed_at,
                                      'photos', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(c.photos) k))
            from public.van_checks c where c.plan_shift_id = s.id
          ),
          'clock', (
            select jsonb_build_object('in', k.clock_in_at, 'out', k.clock_out_at)
            from public.shift_clocks k where k.plan_shift_id = s.id
          )
        ) order by s.day, s.starts_at nulls last, btrim(d.full_name)), '[]'::jsonb)
      from public.plan_shifts s
      join public.drivers d on d.id = s.driver_id
      left join public.vehicles v on v.id = s.vehicle_id
      where s.depot_id = any (depots)
        and s.day between monday and monday + 6
        -- Taken off the day by the office or a team leader: gone. Calling in
        -- sick or approved leave still shows as Sick / Leave.
        and (
          s.status <> 'cancelled'
          or exists (select 1 from public.sick_reports r where r.driver_id = s.driver_id and r.withdrawn_at is null and s.id = any (r.released))
          or exists (select 1 from public.leave_requests r where r.driver_id = s.driver_id and r.status = 'approved' and s.id = any (r.released))
        )
    )
  );
end;
$$;

-- ── 5. Hours ───────────────────────────────────────────────────────────

alter table public.shifts
  add column if not exists approved_by text check (approved_by is null or length(approved_by) <= 200),
  add column if not exists approved_by_voorman uuid references public.drivers (id) on delete set null;
comment on column public.shifts.approved_by is 'Who approved the hours: a team member''s email, or "<name> (voorman)". Null while not approved.';
comment on column public.shifts.approved_by_voorman is 'The team leader who approved the hours in the driver app, else null.';

-- Keeps approved_by in step with approved, whoever flips it (the Hours page,
-- an import, or a team leader, who fills both columns themselves).
create or replace function private.shift_approved_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.approved then
    new.approved_by := null;
    new.approved_by_voorman := null;
  elsif (tg_op = 'INSERT' or not old.approved) and new.approved_by_voorman is null then
    new.approved_by := coalesce(auth.jwt() ->> 'email', new.approved_by);
  end if;
  return new;
end;
$$;
revoke all on function private.shift_approved_by() from public, anon, authenticated;

drop trigger if exists approved_by on public.shifts;
create trigger approved_by before insert or update of approved on public.shifts
  for each row execute function private.shift_approved_by();

-- A day's shifts at the team leader's depots: planned times, the driver's
-- clock and the hours confirmed so far. Times are Dutch local "HH:MM".
create or replace function public.voorman_hours(day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  depots text[] := private.my_voorman_depots();
  today date := private.nl_today();
begin
  if me is null or cardinality(depots) = 0 then
    return null;
  end if;
  if day is null or day > today then
    raise exception 'This day has not come yet.' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'day', day,
    'today', today,
    'shifts', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id,
          'depot_id', s.depot_id,
          'driver', btrim(d.full_name),
          'mine', s.driver_id = me,
          'route', s.route,
          'vehicle', v.plate,
          'starts_at', to_char(s.starts_at, 'HH24:MI'),
          'ends_at', to_char(s.ends_at, 'HH24:MI'),
          'status', s.status,
          'clock', (
            select jsonb_build_object(
              'in', to_char(k.clock_in_at at time zone 'Europe/Amsterdam', 'HH24:MI'),
              'out', to_char(k.clock_out_at at time zone 'Europe/Amsterdam', 'HH24:MI'),
              'break', case when k.clock_out_at is not null then k.break_minutes end,
              'auto', k.auto_out)
            from public.shift_clocks k where k.plan_shift_id = s.id
          ),
          'worked', (
            select jsonb_build_object(
              'starts_at', to_char(w.starts_at at time zone 'Europe/Amsterdam', 'HH24:MI'),
              'ends_at', to_char(w.ends_at at time zone 'Europe/Amsterdam', 'HH24:MI'),
              'break', w.break_minutes,
              'hours', w.hours,
              'approved', w.approved,
              'approved_by', w.approved_by)
            from public.shifts w where w.source = 'Planning' and w.source_ref = s.id::text
          )
        ) order by s.starts_at nulls last, btrim(d.full_name)), '[]'::jsonb)
      from public.plan_shifts s
      join public.drivers d on d.id = s.driver_id
      left join public.vehicles v on v.id = s.vehicle_id
      where s.depot_id = any (depots)
        and s.day = voorman_hours.day
        and s.status in ('planned', 'confirmed', 'no_show')
    )
  );
end;
$$;
revoke all on function public.voorman_hours(date) from public, anon;
grant execute on function public.voorman_hours(date) to authenticated;

-- Confirms and approves hours at the team leader's depots in one step, the
-- way Planning's Confirm hours and the Hours page's Approve do together.
-- items: [{"id", "outcome": "worked", "startsAt": "HH:MM", "endsAt": "HH:MM",
-- "breakMinutes": 30} | {"id", "outcome": "no_show"}]. Returns how many.
create or replace function public.voorman_hours_save(items jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  depots text[] := private.my_voorman_depots();
  label text := private.voorman_label();
  today date := private.nl_today();
  it jsonb;
  ps public.plan_shifts;
  k public.shift_clocks;
  outcome text;
  t_start time;
  t_end time;
  pause int;
  from_ts timestamptz;
  to_ts timestamptz;
  worked numeric;
  van_class text;
  worked_id uuid;
  locked boolean;
  n int := 0;
begin
  if me is null or cardinality(depots) = 0 then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 1 and 200 then
    raise exception 'items must be a list of 1 to 200' using errcode = '22023';
  end if;

  for it in select value from jsonb_array_elements(items) loop
    select * into ps from public.plan_shifts
    where id = (it ->> 'id')::uuid and status <> 'cancelled'
    for update;
    if ps.id is null or not (ps.depot_id = any (depots)) then
      raise exception 'Shift not found.' using errcode = 'P0002';
    end if;
    if ps.day > today then
      raise exception 'This day has not come yet.' using errcode = '22023';
    end if;
    if ps.day < today - 42 then
      raise exception 'Too long ago.' using errcode = '55000';
    end if;

    select approved into locked from public.shifts
    where source = 'Planning' and source_ref = ps.id::text;
    if coalesce(locked, false) then
      raise exception 'Already approved.' using errcode = 'P0001';
    end if;

    select * into k from public.shift_clocks c where c.plan_shift_id = ps.id;
    outcome := it ->> 'outcome';
    if outcome = 'worked' then
      if k.plan_shift_id is not null and k.clock_out_at is null then
        raise exception 'Still clocked in.' using errcode = '55000';
      end if;
      t_start := (it ->> 'startsAt')::time;
      t_end := (it ->> 'endsAt')::time;
      pause := coalesce((it ->> 'breakMinutes')::int, 0);
      if t_start is null or t_end is null or pause not between 0 and 600 then
        raise exception 'Check the times and the break.' using errcode = '22023';
      end if;
      -- Dutch local time; an end before the start is the next morning.
      from_ts := (ps.day + t_start) at time zone 'Europe/Amsterdam';
      to_ts := ((ps.day + case when t_end <= t_start then 1 else 0 end) + t_end) at time zone 'Europe/Amsterdam';
      worked := round((extract(epoch from to_ts - from_ts) / 60 - pause) / 60.0, 2);
      if worked <= 0 or worked > 24 then
        raise exception 'Check the times and the break.' using errcode = '22023';
      end if;
      select vehicle_class into van_class from public.vehicles where id = ps.vehicle_id;

      insert into public.shifts (
        driver_id, depot_id, work_date, route, vehicle_class, starts_at, ends_at, break_minutes, hours, source, source_ref, note,
        approved, approved_by, approved_by_voorman
      ) values (
        ps.driver_id, ps.depot_id, ps.day, ps.route, van_class, from_ts, to_ts, pause, worked, 'Planning', ps.id::text, ps.note,
        true, label, me
      )
      on conflict (source, source_ref) do update set
        driver_id = excluded.driver_id,
        depot_id = excluded.depot_id,
        work_date = excluded.work_date,
        route = excluded.route,
        vehicle_class = excluded.vehicle_class,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at,
        break_minutes = excluded.break_minutes,
        hours = excluded.hours,
        note = excluded.note,
        approved = true,
        approved_by = excluded.approved_by,
        approved_by_voorman = excluded.approved_by_voorman
      returning id into worked_id;

      update public.plan_shifts set status = 'confirmed', shift_id = worked_id where id = ps.id;
    elsif outcome = 'no_show' then
      if k.plan_shift_id is not null then
        raise exception 'Already clocked in.' using errcode = '55000';
      end if;
      delete from public.shifts where source = 'Planning' and source_ref = ps.id::text;
      update public.plan_shifts set status = 'no_show', shift_id = null where id = ps.id;
    else
      raise exception 'Unknown outcome.' using errcode = '22023';
    end if;
    n := n + 1;
  end loop;

  return n;
end;
$$;
revoke all on function public.voorman_hours_save(jsonb) from public, anon;
grant execute on function public.voorman_hours_save(jsonb) to authenticated;
