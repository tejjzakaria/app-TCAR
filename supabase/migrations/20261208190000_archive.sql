-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991

-- Archiving drivers and vehicles: they leave the Drivers and Fleet lists and
-- the pickers, but every row stays, so hours, payroll, invoices and the
-- placement history keep pointing at them. Restoring puts them back as they were.
--
--   * drivers/vehicles.archived_at, archived_reason: set when archived.
--   * archive_drivers() / archive_vehicles(): archive the ones that are safe to
--     archive and report the others with the reason:
--       amazon   - placed with Amazon / an Amazon partner van (never archived)
--       recent   - worked or used in the last 30 days, or planned ahead
--       placed   - driver still has a placement
--       assigned - van still has a current driver or depot
--     With force, recent, placed and assigned ones are archived as well, and
--     their open placements and van assignments end today. Amazon ones never are.
--   * restore_drivers() / restore_vehicles(): put them back.
--
-- The functions run as the signed-in person, so the drivers and fleet rules
-- decide who may archive. The safety checks read the activity tables as the
-- owner, so a person who cannot see hours still cannot archive someone who
-- worked last week.

begin;

alter table public.drivers
  add column if not exists archived_at timestamptz,
  add column if not exists archived_reason text check (archived_reason is null or char_length(archived_reason) <= 300);
alter table public.vehicles
  add column if not exists archived_at timestamptz,
  add column if not exists archived_reason text check (archived_reason is null or char_length(archived_reason) <= 300);

comment on column public.drivers.archived_at is 'When the driver was archived: hidden from the lists and pickers, history kept. Null for current drivers.';
comment on column public.drivers.archived_reason is 'Why the driver was archived.';
comment on column public.vehicles.archived_at is 'When the vehicle was archived: hidden from the lists and pickers, history kept. Null for current vehicles.';
comment on column public.vehicles.archived_reason is 'Why the vehicle was archived.';

-- ── Safety checks ────────────────────────────────────────────────────────

-- Why each of these drivers should not be archived without a second look:
-- one row per driver and reason, with a detail (partner, last day).
create or replace function private.driver_archive_blockers(ids uuid[])
returns table (id uuid, why text, detail text)
language sql
stable
security definer
set search_path = ''
as $$
  select x.id, x.why, x.detail
  from (
  -- Placed with Amazon now or later.
  select p.driver_id, 'amazon', max(pa.name)
  from public.placements p
  join public.depots d on d.id = p.depot_id
  join public.partners pa on pa.id = d.partner_id
  where p.driver_id = any (ids)
    and (p.ends_on is null or p.ends_on >= current_date)
    and (pa.id = 'amazon' or pa.name ilike 'amazon%')
  group by p.driver_id
  union all
  -- Still placed somewhere else.
  select p.driver_id, 'placed', string_agg(distinct pa.name || ' · ' || d.city, ', ')
  from public.placements p
  join public.depots d on d.id = p.depot_id
  join public.partners pa on pa.id = d.partner_id
  where p.driver_id = any (ids)
    and (p.ends_on is null or p.ends_on >= current_date)
    and not (pa.id = 'amazon' or pa.name ilike 'amazon%')
  group by p.driver_id
  union all
  -- Worked in the last 30 days, or planned from then on (future days included).
  select w.driver_id, 'recent', max(w.day)::text
  from (
    select s.driver_id, s.work_date as day from public.shifts s where s.driver_id = any (ids) and s.work_date >= current_date - 30
    union all
    select s.driver_id, s.day from public.plan_shifts s where s.driver_id = any (ids) and s.day >= current_date - 30
    union all
    select c.driver_id, (c.clock_in_at at time zone 'Europe/Amsterdam')::date from public.shift_clocks c
      where c.driver_id = any (ids) and c.clock_in_at >= now() - interval '30 days'
    union all
    select v.driver_id, v.day from public.van_checks v where v.driver_id = any (ids) and v.day >= current_date - 30
    union all
    select w.driver_id, w.work_date from public.partner_work w where w.driver_id = any (ids) and w.work_date >= current_date - 30
    union all
    select f.driver_id, f.occurred_on from public.fuel_transactions f where f.driver_id = any (ids) and f.occurred_on >= current_date - 30
  ) w
  group by w.driver_id
  ) x (id, why, detail)
  -- A team member with Drivers access, or a direct database session (no API
  -- token at all, e.g. a one-off archive run by the owner).
  where private.may('drivers', 1) or auth.jwt() is null
$$;

-- The same for vehicles.
create or replace function private.vehicle_archive_blockers(ids uuid[])
returns table (id uuid, why text, detail text)
language sql
stable
security definer
set search_path = ''
as $$
  select x.id, x.why, x.detail
  from (
  -- An Amazon partner van: owned by the partner, rented from Amazon, or at an Amazon depot now.
  select v.id, 'amazon', coalesce(nullif(v.provider, ''), v.ownership)
  from public.vehicles v
  where v.id = any (ids)
    and (v.ownership = 'Partner' or v.provider ilike '%amazon%'
         or exists (
           select 1
           from public.vehicle_assignments a
           join public.depots d on d.id = a.depot_id
           where a.vehicle_id = v.id
             and (a.ends_on is null or a.ends_on >= current_date)
             and d.partner_id = 'amazon'
         ))
  union all
  -- Still has a current driver or depot.
  select a.vehicle_id, 'assigned', string_agg(distinct coalesce(dr.full_name, d.city, '—'), ', ')
  from public.vehicle_assignments a
  left join public.drivers dr on dr.id = a.driver_id
  left join public.depots d on d.id = a.depot_id
  where a.vehicle_id = any (ids)
    and (a.ends_on is null or a.ends_on >= current_date)
    and (d.partner_id is distinct from 'amazon')
  group by a.vehicle_id
  union all
  -- Driven, checked or fuelled in the last 30 days, or planned from then on.
  select u.vehicle_id, 'recent', max(u.day)::text
  from (
    select s.vehicle_id, s.day from public.plan_shifts s where s.vehicle_id = any (ids) and s.day >= current_date - 30
    union all
    select c.vehicle_id, c.day from public.van_checks c where c.vehicle_id = any (ids) and c.day >= current_date - 30
    union all
    select f.vehicle_id, f.occurred_on from public.fuel_transactions f where f.vehicle_id = any (ids) and f.occurred_on >= current_date - 30
  ) u
  group by u.vehicle_id
  ) x (id, why, detail)
  where private.may('fleet', 1) or auth.jwt() is null
$$;

revoke all on function private.driver_archive_blockers(uuid[]) from public, anon;
revoke all on function private.vehicle_archive_blockers(uuid[]) from public, anon;
grant execute on function private.driver_archive_blockers(uuid[]) to authenticated;
grant execute on function private.vehicle_archive_blockers(uuid[]) to authenticated;

-- ── Archive and restore ──────────────────────────────────────────────────

-- Archives the drivers that are safe to archive. Returns
--   { archived: [id], skipped: [{ id, name, why, detail }] }
-- With force, only Amazon drivers are skipped; open placements and van
-- assignments of the others end today.
create or replace function public.archive_drivers(ids uuid[], reason text default null, force boolean default false)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  skipped jsonb;
  done uuid[];
begin
  if not private.may('drivers', 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(array_length(ids, 1), 0) > 1000 then
    raise exception 'at most 1000 drivers at once' using errcode = '22023';
  end if;

  -- Ones a forced archive still keeps: Amazon; else everything that blocks.
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', d.full_name, 'why', b.why, 'detail', b.detail) order by d.full_name, b.why), '[]'::jsonb)
  into skipped
  from private.driver_archive_blockers(ids) b
  join public.drivers d on d.id = b.id
  where d.archived_at is null
    and (not force or b.why = 'amazon');

  if force and exists (
    select 1 from private.driver_archive_blockers(ids) b
    where b.why = 'placed' and not exists (select 1 from jsonb_array_elements(skipped) s where (s ->> 'id')::uuid = b.id)
  ) and not private.may('placements', 2) then
    raise exception 'ending placements needs edit rights on Placements' using errcode = '42501', hint = 'placements';
  end if;

  with ok as (
    select d.id
    from public.drivers d
    where d.id = any (ids)
      and d.archived_at is null
      and not exists (select 1 from jsonb_array_elements(skipped) s where (s ->> 'id')::uuid = d.id)
  ),
  upd as (
    update public.drivers d
    set archived_at = now(), archived_reason = nullif(btrim(reason), '')
    from ok
    where d.id = ok.id
    returning d.id
  )
  select coalesce(array_agg(upd.id), '{}') into done from upd;

  if force and coalesce(array_length(done, 1), 0) > 0 then
    -- Placements that started end today; ones that start later end the day they start.
    update public.placements p
    set ends_on = greatest(p.starts_on, current_date)
    where p.driver_id = any (done) and (p.ends_on is null or p.ends_on > greatest(p.starts_on, current_date));
    if private.may('fleet', 2) then
      update public.vehicle_assignments a
      set ends_on = greatest(a.starts_on, current_date)
      where a.driver_id = any (done) and (a.ends_on is null or a.ends_on > greatest(a.starts_on, current_date));
    end if;
  end if;

  return jsonb_build_object('archived', to_jsonb(done), 'skipped', skipped);
end;
$$;

create or replace function public.archive_vehicles(ids uuid[], reason text default null, force boolean default false)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  skipped jsonb;
  done uuid[];
begin
  if not private.may('fleet', 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(array_length(ids, 1), 0) > 1000 then
    raise exception 'at most 1000 vehicles at once' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', v.plate, 'why', b.why, 'detail', b.detail) order by v.plate, b.why), '[]'::jsonb)
  into skipped
  from private.vehicle_archive_blockers(ids) b
  join public.vehicles v on v.id = b.id
  where v.archived_at is null
    and (not force or b.why = 'amazon');

  with ok as (
    select v.id
    from public.vehicles v
    where v.id = any (ids)
      and v.archived_at is null
      and not exists (select 1 from jsonb_array_elements(skipped) s where (s ->> 'id')::uuid = v.id)
  ),
  upd as (
    update public.vehicles v
    set archived_at = now(), archived_reason = nullif(btrim(reason), '')
    from ok
    where v.id = ok.id
    returning v.id
  )
  select coalesce(array_agg(upd.id), '{}') into done from upd;

  if force and coalesce(array_length(done, 1), 0) > 0 then
    update public.vehicle_assignments a
    set ends_on = greatest(a.starts_on, current_date)
    where a.vehicle_id = any (done) and (a.ends_on is null or a.ends_on > greatest(a.starts_on, current_date));
  end if;

  return jsonb_build_object('archived', to_jsonb(done), 'skipped', skipped);
end;
$$;

-- Puts archived drivers back. Ended placements stay ended. Returns how many.
create or replace function public.restore_drivers(ids uuid[])
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n int;
begin
  if not private.may('drivers', 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.drivers d set archived_at = null, archived_reason = null
  where d.id = any (ids) and d.archived_at is not null;
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function public.restore_vehicles(ids uuid[])
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n int;
begin
  if not private.may('fleet', 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.vehicles v set archived_at = null, archived_reason = null
  where v.id = any (ids) and v.archived_at is not null;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.archive_drivers(uuid[], text, boolean) from public, anon;
revoke all on function public.archive_vehicles(uuid[], text, boolean) from public, anon;
revoke all on function public.restore_drivers(uuid[]) from public, anon;
revoke all on function public.restore_vehicles(uuid[]) from public, anon;
grant execute on function public.archive_drivers(uuid[], text, boolean) to authenticated;
grant execute on function public.archive_vehicles(uuid[], text, boolean) to authenticated;
grant execute on function public.restore_drivers(uuid[]) to authenticated;
grant execute on function public.restore_vehicles(uuid[]) to authenticated;

commit;
