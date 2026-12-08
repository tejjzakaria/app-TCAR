-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver app: the voorman (team leader) role, phase 1 (decided 2026-12-08).
--
-- A voorman is one of our drivers. The office turns the role on from the
-- driver page and picks the depots they lead. They keep driving, with their own
-- driver pages, and get a Team side in the app:
--
--   Board   the planned shifts at their depots in a published week, with the
--           van check and the clock of each one, and who is sick or on leave.
--           They can change the van of a shift (swapping with another shift
--           at their depots when that van is planned there).
--   Team    the drivers of their depots: photo, phone and licences.
--
--   driver_roles         the role of a driver (only 'voorman' for now).
--   driver_role_depots   the depots a voorman leads (several voormen per depot is fine).
--
-- As everywhere in the driver app, a driver account reads no tables. It works
-- only through these functions, which find the driver from auth.uid() and
-- check every shift, driver and van against private.my_voorman_depots():
--
--   driver_team_role()               the role and depots of the signed-in driver, or null
--   voorman_week(week_start)         the Board
--   voorman_vans(day)                vans to pick from on that day, and where each is planned
--   voorman_set_van(shift, vehicle)  changes the van (or swaps it), and tells the driver(s)
--   voorman_team()                   the Team list
--   voorman_team_photo(driver)       a team driver's accepted selfie
--
-- For the office: driver_role_set(driver, depots) (Drivers, edit). Staff with
-- Drivers "view" read both tables.
--
-- What a voorman never sees: BSN, ID numbers, IBAN, address, pay, rates,
-- contracts, invoicing, payslips. They cannot change their own shifts.
--
-- A van change is pushed to the driver as "shift changed" with the van in it:
-- push_shift_json now carries the van's plate, and push-send shows it (deploy
-- supabase/functions/push-send with this migration).

begin;

-- ── Tables ───────────────────────────────────────────────────────────────

create table public.driver_roles (
  driver_id uuid primary key references public.drivers (id) on delete cascade,
  role text not null check (role in ('voorman')),
  set_at timestamptz not null default now(),
  set_by text
);
comment on table public.driver_roles is 'A driver''s role in the driver app beyond driving (voorman = team leader).';

create table public.driver_role_depots (
  driver_id uuid not null references public.driver_roles (driver_id) on delete cascade,
  depot_id text not null references public.depots (id) on delete cascade,
  primary key (driver_id, depot_id)
);
create index on public.driver_role_depots (depot_id);
comment on table public.driver_role_depots is 'The depots a voorman leads.';

alter table public.driver_roles enable row level security;
alter table public.driver_role_depots enable row level security;
create policy "Team can read" on public.driver_roles for select to authenticated using ((select private.may('drivers', 1)));
create policy "Team can read" on public.driver_role_depots for select to authenticated using ((select private.may('drivers', 1)));
-- Written only through driver_role_set.
revoke all on public.driver_roles, public.driver_role_depots from anon, authenticated;
grant select on public.driver_roles, public.driver_role_depots to authenticated;
grant all on public.driver_roles, public.driver_role_depots to service_role;

create trigger audit after insert or update or delete on public.driver_roles
  for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.driver_role_depots
  for each row execute function private.audit_row();

-- ── The office side ──────────────────────────────────────────────────────

-- Makes the driver a voorman of these depots, changes the depots, or (with an
-- empty list or null) ends the role.
create function public.driver_role_set(driver uuid, depots text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted text[] := (select coalesce(array_agg(distinct x), '{}') from unnest(coalesce(depots, '{}')) as x where x is not null);
begin
  if not private.may('drivers', 2) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.drivers d where d.id = driver) then
    raise exception 'Unknown driver.' using errcode = 'P0002';
  end if;

  if cardinality(wanted) = 0 then
    delete from public.driver_roles r where r.driver_id = driver;
    return;
  end if;
  if cardinality(wanted) > 50 then
    raise exception 'Too many depots.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(wanted) as x where not exists (select 1 from public.depots dp where dp.id = x)) then
    raise exception 'Unknown depot.' using errcode = 'P0002';
  end if;

  insert into public.driver_roles as r (driver_id, role, set_by)
  values (driver, 'voorman', auth.jwt() ->> 'email')
  on conflict (driver_id) do update set role = excluded.role
  where r.role is distinct from excluded.role;

  delete from public.driver_role_depots rd where rd.driver_id = driver and rd.depot_id <> all (wanted);
  insert into public.driver_role_depots (driver_id, depot_id)
  select driver, x from unnest(wanted) as x
  on conflict do nothing;
end;
$$;

-- ── Helpers ──────────────────────────────────────────────────────────────

-- The depots the signed-in driver leads, or an empty list.
create function private.my_voorman_depots()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(rd.depot_id order by rd.depot_id), '{}')
  from public.driver_role_depots rd
  join public.driver_roles r on r.driver_id = rd.driver_id
  where r.driver_id = private.my_driver_id()
    and r.role = 'voorman'
$$;

-- The drivers of these depots: placed there today, or planned there from a
-- week ago to two weeks ahead. Only drivers who work with us.
create function private.team_of(depots text[])
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.id
  from public.drivers d
  where d.employment in ('Onboarding', 'Active')
    and cardinality(depots) > 0
    and (
      exists (
        select 1 from public.placements pl
        where pl.driver_id = d.id
          and pl.depot_id = any (depots)
          and pl.starts_on <= private.nl_today()
          and (pl.ends_on is null or pl.ends_on >= private.nl_today())
      )
      or exists (
        select 1 from public.plan_shifts s
        where s.driver_id = d.id
          and s.depot_id = any (depots)
          and s.day between private.nl_today() - 7 and private.nl_today() + 14
      )
    )
$$;

-- Whether the signed-in voorman leads this driver.
create function private.voorman_sees(driver uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.team_of(private.my_voorman_depots()) as t where t = driver)
$$;

-- Why a driver is off on a day: 'sick', 'leave' or null. A sick report without
-- a day back counts until today.
create function private.driver_off_reason(driver uuid, d date)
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
  end
$$;

-- The shift as notifications show it, now with the van's plate.
create or replace function private.push_shift_json(s public.plan_shifts)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'day', s.day,
    'starts_at', to_char(s.starts_at, 'HH24:MI'),
    'ends_at', to_char(s.ends_at, 'HH24:MI'),
    'route', s.route,
    'depot', (select dp.city from public.depots dp where dp.id = s.depot_id),
    'vehicle', (select v.plate from public.vehicles v where v.id = s.vehicle_id)
  )
$$;

-- ── The voorman ──────────────────────────────────────────────────────────

-- The role and depots of the signed-in driver; null for a driver without a role.
create function public.driver_team_role()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when cardinality(x.depots) > 0 then jsonb_build_object(
    'role', 'voorman',
    'depots', (
      select coalesce(jsonb_agg(jsonb_build_object('id', dp.id, 'partner', p.name, 'city', dp.city, 'district', dp.district)
               order by p.name, dp.sort, dp.city), '[]'::jsonb)
      from public.depots dp
      join public.partners p on p.id = dp.partner_id
      where dp.id = any (x.depots)
    )
  ) end
  from (select private.my_voorman_depots() as depots) x
$$;

-- The Board: every shift at the voorman's depots in one published week (this
-- week when week_start is null), with its van check and clock. Times of day
-- are in Dutch time; check and clock times are timestamps.
create function public.voorman_week(week_start date default null)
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
    'shifts', case when published is null then '[]'::jsonb else (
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
          'status', s.status,
          -- A cancelled shift says why, when calling in sick or approved leave cancelled it.
          'off', case when s.status = 'cancelled' then (
            case
              when exists (select 1 from public.sick_reports r where r.driver_id = s.driver_id and r.withdrawn_at is null and s.id = any (r.released)) then 'sick'
              when exists (select 1 from public.leave_requests r where r.driver_id = s.driver_id and r.status = 'approved' and s.id = any (r.released)) then 'leave'
            end
          ) end,
          'check', (
            select jsonb_build_object('plate', c.plate, 'matched', c.matched, 'damage', c.damage, 'done_at', c.completed_at)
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
    ) end
  );
end;
$$;

-- The vans a voorman can pick on a day: every van in use, with the shift it
-- is planned for that day (mine = at one of their depots, so it can be swapped).
create function public.voorman_vans(day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  depots text[] := private.my_voorman_depots();
begin
  if private.my_driver_id() is null or cardinality(depots) = 0 then
    return null;
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', v.id,
        'plate', v.plate,
        'label', nullif(btrim(concat_ws(' ', v.make, v.model)), ''),
        'planned', (
          select jsonb_build_object(
            'shift_id', s.id,
            'driver', private.driver_short_name(s.driver_id),
            'route', s.route,
            'depot_id', s.depot_id,
            'mine', s.depot_id = any (depots)
          )
          from public.plan_shifts s
          where s.vehicle_id = v.id and s.day = voorman_vans.day and s.status <> 'cancelled'
          order by s.starts_at nulls last
          limit 1
        )
      ) order by v.plate), '[]'::jsonb)
    from public.vehicles v
    where v.status = 'Active' and v.archived_at is null
  );
end;
$$;

-- Tells a driver their van changed (when the day is live and they have a phone
-- that takes notifications). Coalesces with other news about the shift.
create function private.push_van_changed(was public.plan_shifts, now_s public.plan_shifts)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if now_s.status = 'planned' and private.push_day_live(now_s.day) then
    perform private.push_shift_event(now_s.driver_id, now_s.id, 'shift_changed', private.push_shift_json(now_s), private.push_shift_json(was));
  end if;
end;
$$;

-- Changes the van of a shift at the voorman's depots. When the van is planned
-- for another shift that day at their depots, the two shifts swap vans.
-- Returns {"swapped_with": "Sara B."} or {"swapped_with": null}.
create function public.voorman_set_van(shift uuid, vehicle uuid)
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
  if ps.driver_id = me then
    raise exception 'Ask the office to change your own shift.' using errcode = '42501';
  end if;
  if ps.status <> 'planned' then
    raise exception 'This shift can no longer be changed.' using errcode = '55000';
  end if;
  if ps.day < private.nl_today() then
    raise exception 'This day has passed.' using errcode = '55000';
  end if;
  if not exists (
    select 1 from public.plan_weeks w
    where w.week_start = ps.day - (extract(isodow from ps.day)::int - 1) and w.published_at is not null
  ) then
    raise exception 'This week is not published yet.' using errcode = '55000';
  end if;
  if exists (select 1 from public.shift_clocks k where k.plan_shift_id = ps.id) then
    raise exception 'Already clocked in.' using errcode = '55000';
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
    if other.driver_id = me then
      raise exception 'Ask the office to change your own shift.' using errcode = '42501';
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

-- The Team list: the drivers of the voorman's depots with what a team leader
-- needs (photo, phone, licences, where they are placed) and today's plan.
create function public.voorman_team()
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
  return jsonb_build_object(
    'today', today,
    'drivers', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', d.id,
          'name', btrim(d.full_name),
          'phone', d.phone,
          'licences', d.licences,
          'me', d.id = me,
          -- Only the file name: it keys the picture in the phone's cache.
          'photo', (
            select regexp_replace(doc.file_path, '^.*/', '')
            from public.driver_documents doc
            where doc.driver_id = d.id and doc.doc_type = 'Selfie' and doc.uploaded and doc.file_path is not null
            limit 1
          ),
          'depots', (
            select coalesce(jsonb_agg(distinct pl.depot_id), '[]'::jsonb)
            from public.placements pl
            where pl.driver_id = d.id and pl.depot_id = any (depots)
              and pl.starts_on <= today and (pl.ends_on is null or pl.ends_on >= today)
          ),
          'today', (
            select jsonb_build_object('depot_id', s.depot_id, 'starts_at', to_char(s.starts_at, 'HH24:MI'), 'route', s.route)
            from public.plan_shifts s
            where s.driver_id = d.id and s.day = today and s.status <> 'cancelled'
            order by (s.depot_id = any (depots)) desc, s.starts_at nulls last
            limit 1
          ),
          'off', private.driver_off_reason(d.id, today)
        ) order by btrim(d.full_name)), '[]'::jsonb)
      from public.drivers d
      where d.id in (select private.team_of(depots))
    )
  );
end;
$$;

-- A team driver's accepted selfie (the storage path), or null.
create function public.voorman_team_photo(driver uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select doc.file_path
  from public.driver_documents doc
  where doc.driver_id = driver and doc.doc_type = 'Selfie' and doc.uploaded and doc.file_path is not null
    and private.voorman_sees(driver)
  limit 1
$$;

-- Storage: a voorman may open the accepted selfies of their team.
create function private.is_team_photo(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.driver_documents doc
    where doc.doc_type = 'Selfie' and doc.uploaded and doc.file_path = object_name
      and private.voorman_sees(doc.driver_id)
  )
$$;

create policy "Voormen: open their team's photos" on storage.objects for select to authenticated
  using (bucket_id = 'driver-documents' and private.is_team_photo(name));

-- ── Access ───────────────────────────────────────────────────────────────

revoke all on function
  private.my_voorman_depots(),
  private.team_of(text[]),
  private.voorman_sees(uuid),
  private.driver_off_reason(uuid, date),
  private.push_van_changed(public.plan_shifts, public.plan_shifts)
from public, anon, authenticated;

revoke all on function private.is_team_photo(text) from public, anon;
grant execute on function private.is_team_photo(text) to authenticated;

revoke all on function
  public.driver_role_set(uuid, text[]),
  public.driver_team_role(),
  public.voorman_week(date),
  public.voorman_vans(date),
  public.voorman_set_van(uuid, uuid),
  public.voorman_team(),
  public.voorman_team_photo(uuid)
from public, anon;

grant execute on function
  public.driver_role_set(uuid, text[]),
  public.driver_team_role(),
  public.voorman_week(date),
  public.voorman_vans(date),
  public.voorman_set_van(uuid, uuid),
  public.voorman_team(),
  public.voorman_team_photo(uuid)
to authenticated;

commit;
