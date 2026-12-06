-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Planning for some depots only.
--
--   team_members.planning_depots   null: Planning reaches every depot (as before).
--                                  A list of depot ids: Planning (at the level in
--                                  access.planning) reaches only those depots.
--   private.may_plan(depot, lvl)   Planning at this level for this depot.
--   private.may_plan_all(lvl)      Planning at this level for every depot.
--
-- The standard week, day changes and planned shifts of other depots are hidden
-- and cannot be changed. Publishing a week shows every depot's plan to the
-- drivers, so it needs Planning for every depot. Availability and the drivers'
-- links belong to a driver, not a depot, and stay with Planning as before.
--
-- planning_busy_elsewhere tells a planner which drivers are already planned at
-- a depot they cannot see (driver and day only), so nobody is planned twice.
-- Full access passes every check, as everywhere.

begin;

alter table public.team_members
  add column planning_depots text[]
  constraint team_members_planning_depots_size check (planning_depots is null or cardinality(planning_depots) between 1 and 200);
comment on column public.team_members.planning_depots is
  'Depots this person may plan (null = every depot). The level comes from access.planning.';

-- ── Access helpers ───────────────────────────────────────────────────────

create function private.may_plan(depot text, lvl int)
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
             or (case when t.access ->> 'planning' ~ '^[0-3]$' then (t.access ->> 'planning')::int else 0 end >= lvl
                 and (t.planning_depots is null or depot = any (t.planning_depots))))
    )
$$;

create function private.may_plan_all(lvl int)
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
             or (case when t.access ->> 'planning' ~ '^[0-3]$' then (t.access ->> 'planning')::int else 0 end >= lvl
                 and t.planning_depots is null))
    )
$$;

-- The depots of someone with a depot limit who reaches this level (empty otherwise).
-- Policies use it with may_plan_all, so the person is looked up once per query.
create function private.plan_depots(lvl int)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select t.planning_depots
    from public.team_members t
    where coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      and t.active
      and lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and not t.full_access
      and case when t.access ->> 'planning' ~ '^[0-3]$' then (t.access ->> 'planning')::int else 0 end >= lvl
    limit 1
  ), '{}'::text[])
$$;

revoke all on function private.may_plan(text, int) from public, anon;
revoke all on function private.may_plan_all(int) from public, anon;
grant execute on function private.may_plan(text, int) to authenticated;
grant execute on function private.may_plan_all(int) to authenticated;
revoke all on function private.plan_depots(int) from public, anon;
grant execute on function private.plan_depots(int) to authenticated;

-- The signed-in person's permissions, now with their planning depots.
drop function public.my_staff_access();
create function public.my_staff_access()
returns table (on_team boolean, full_access boolean, access jsonb, full_name text, planning_depots text[])
language sql
stable
security definer
set search_path = ''
as $$
  select t.id is not null, coalesce(t.full_access, false), coalesce(t.access, '{}'::jsonb), t.full_name,
         case when coalesce(t.full_access, false) then null else t.planning_depots end
  from (select 1) as one
  left join public.team_members t on t.active and lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1
$$;
revoke all on function public.my_staff_access() from public, anon;
grant execute on function public.my_staff_access() to authenticated;

-- ── Policies on the depot's plan ─────────────────────────────────────────

-- Every depot at this level, or this depot in the person's list.
create function pg_temp.reach(lvl int)
returns text
language sql
as $$
  select format('((select private.may_plan_all(%1$s)) or depot_id = any ((select private.plan_depots(%1$s))::text[]))', lvl)
$$;

do $$
declare
  r record;
begin
  for r in
    select * from (values
      -- table          view  edit  remove
      ('depot_week',    1,    2,    3),
      ('roster_days',   1,    2,    2),
      ('plan_shifts',   1,    2,    2)
    ) as t (tbl, view_lvl, edit_lvl, remove_lvl)
  loop
    execute format('drop policy "Can view" on public.%I', r.tbl);
    execute format('drop policy "Can add" on public.%I', r.tbl);
    execute format('drop policy "Can change" on public.%I', r.tbl);
    execute format('drop policy "Can remove" on public.%I', r.tbl);
    execute format('create policy "Can view" on public.%I for select to authenticated using (%s)', r.tbl, pg_temp.reach(r.view_lvl));
    execute format('create policy "Can add" on public.%I for insert to authenticated with check (%s)', r.tbl, pg_temp.reach(r.edit_lvl));
    execute format('create policy "Can change" on public.%I for update to authenticated using (%s) with check (%s)', r.tbl, pg_temp.reach(r.edit_lvl), pg_temp.reach(r.edit_lvl));
    execute format('create policy "Can remove" on public.%I for delete to authenticated using (%s)', r.tbl, pg_temp.reach(r.remove_lvl));
  end loop;
end $$;

drop function pg_temp.reach(int);

-- Publishing shows every depot's plan to the drivers.
drop policy "Can add" on public.plan_weeks;
drop policy "Can change" on public.plan_weeks;
drop policy "Can remove" on public.plan_weeks;
create policy "Can add" on public.plan_weeks for insert to authenticated with check ((select private.may_plan_all(2)));
create policy "Can change" on public.plan_weeks for update to authenticated
  using ((select private.may_plan_all(2))) with check ((select private.may_plan_all(2)));
create policy "Can remove" on public.plan_weeks for delete to authenticated using ((select private.may_plan_all(3)));

-- ── Drivers planned at depots the planner cannot see ─────────────────────

create function public.planning_busy_elsewhere(week_start date)
returns table (driver_id uuid, day date)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select t.full_access, t.planning_depots
    from public.team_members t
    where t.active and lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    limit 1
  )
  select distinct s.driver_id, s.day
  from public.plan_shifts s, mine m
  where private.may('planning', 1)
    and not m.full_access
    and m.planning_depots is not null
    and s.day between week_start and week_start + 6
    and s.status <> 'cancelled'
    and not (s.depot_id = any (m.planning_depots))
$$;
comment on function public.planning_busy_elsewhere(date) is
  'Driver and day of shifts that week at depots the caller may not plan (empty without a depot limit).';
revoke all on function public.planning_busy_elsewhere(date) from public, anon;
grant execute on function public.planning_busy_elsewhere(date) to authenticated;

-- ── Confirming hours: only for the depots the person plans ───────────────

create or replace function public.settle_plan_shifts(items jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  it jsonb;
  ps public.plan_shifts;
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
  today date := private.nl_today();
  n int := 0;
begin
  if not (private.may('planning', 2) and private.may('hours', 2)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(items) is distinct from 'array' then
    raise exception 'items must be a list' using errcode = '22023';
  end if;
  if jsonb_array_length(items) not between 1 and 500 then
    raise exception 'items must be a list of 1 to 500' using errcode = '22023';
  end if;

  for it in select value from jsonb_array_elements(items) loop
    select * into ps from public.plan_shifts
    where id = (it ->> 'id')::uuid and status <> 'cancelled'
    for update;
    if not found then
      raise exception 'gone' using errcode = 'P0002';
    end if;
    if not private.may_plan(ps.depot_id, 2) then
      raise exception 'not allowed' using errcode = '42501';
    end if;
    if ps.day > today then
      raise exception 'future' using errcode = '22023';
    end if;

    select approved into locked from public.shifts
    where source = 'Planning' and source_ref = ps.id::text;
    if coalesce(locked, false) then
      raise exception 'approved' using errcode = 'P0001';
    end if;

    outcome := it ->> 'outcome';
    if outcome = 'worked' then
      t_start := (it ->> 'startsAt')::time;
      t_end := (it ->> 'endsAt')::time;
      pause := coalesce((it ->> 'breakMinutes')::int, 0);
      if t_start is null or t_end is null or pause not between 0 and 600 then
        raise exception 'times' using errcode = '22023';
      end if;
      -- Dutch local time; an end before the start is the next morning.
      from_ts := (ps.day + t_start) at time zone 'Europe/Amsterdam';
      to_ts := ((ps.day + case when t_end <= t_start then 1 else 0 end) + t_end) at time zone 'Europe/Amsterdam';
      worked := round((extract(epoch from to_ts - from_ts) / 60 - pause) / 60.0, 2);
      if worked <= 0 or worked > 24 then
        raise exception 'hours' using errcode = '22023';
      end if;
      select vehicle_class into van_class from public.vehicles where id = ps.vehicle_id;

      insert into public.shifts (
        driver_id, depot_id, work_date, route, vehicle_class, starts_at, ends_at, break_minutes, hours, source, source_ref, note
      ) values (
        ps.driver_id, ps.depot_id, ps.day, ps.route, van_class, from_ts, to_ts, pause, worked, 'Planning', ps.id::text, ps.note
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
        note = excluded.note
      returning id into worked_id;

      update public.plan_shifts set status = 'confirmed', shift_id = worked_id where id = ps.id;
    elsif outcome in ('no_show', 'planned') then
      delete from public.shifts where source = 'Planning' and source_ref = ps.id::text;
      update public.plan_shifts set status = outcome, shift_id = null where id = ps.id;
    else
      raise exception 'outcome' using errcode = '22023';
    end if;
    n := n + 1;
  end loop;

  return n;
end;
$$;

commit;
