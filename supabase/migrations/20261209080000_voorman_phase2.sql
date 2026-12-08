-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver app: the voorman (team leader) role, phase 2 (decided 2026-12-08).
--
-- At their depots, in weeks the office has published, a voorman can now:
--
--   * add a shift, change one (driver, day, depot, times, route, note),
--     cancel one, and mark a no-show (or undo it). Never their own shifts.
--     Drivers get the usual "new shift / shift changed / shift cancelled"
--     messages: push_on_shift no longer stays quiet for a voorman's changes.
--   * approve or reject leave of their team and swaps at their depots. The
--     decision is final and works as the office's (leave_decide, swap_decide
--     now accept a voorman). It is signed "<name> (voorman)" and the office
--     can reopen it (leave_reopen, swap_reopen): effects undone, back in the
--     queue. Never their own requests.
--   * report an incident (damage, accident, complaint, no-show, other) with
--     photos, for a van and/or a driver. The office sees it under Fleet and
--     marks it handled.
--   * see the vans of their depots and the photos of their team's van checks.
--
--   leave_requests.decided_by_voorman, shift_swaps.decided_by_voorman   who decided, when a voorman did
--   incidents                                                           what a voorman reported
--   storage bucket "incidents"                                          <voorman driver id>/<uuid>.jpg
--
-- Driver accounts still read no tables: everything goes through the
-- voorman_* functions, checked against private.my_voorman_depots().

begin;

-- ── Who decided ──────────────────────────────────────────────────────────

alter table public.leave_requests add column decided_by_voorman uuid references public.drivers (id) on delete set null;
alter table public.shift_swaps add column decided_by_voorman uuid references public.drivers (id) on delete set null;
comment on column public.leave_requests.decided_by_voorman is 'The voorman (driver) who decided, when a voorman did; null for the office.';
comment on column public.shift_swaps.decided_by_voorman is 'The voorman (driver) who decided, when a voorman did; null for the office.';

-- ── Helpers ──────────────────────────────────────────────────────────────

-- How a voorman signs a decision: "Sara Bakker (voorman)".
create function private.voorman_label()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select btrim(d.full_name) || ' (voorman)' from public.drivers d where d.id = private.my_driver_id()
$$;

-- Why a driver cannot take a shift on a day (other than `except_shift`):
-- 'planned', 'unavailable', 'leave', 'sick', or null when free.
create function private.driver_busy_reason(driver uuid, d date, except_shift uuid default null)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.plan_shifts p
      where p.driver_id = driver and p.day = d and p.status <> 'cancelled' and p.id is distinct from except_shift
    ) then 'planned'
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

-- True for a day in a week the office has published.
create function private.week_published(d date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.plan_weeks w
    where w.week_start = d - (extract(isodow from d)::int - 1) and w.published_at is not null
  )
$$;

-- The shift a voorman may change, locked; raises otherwise. `allow_past`
-- lets a no-show be marked on today or an earlier day.
create function private.voorman_shift(shift uuid, allow_past boolean default false)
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
  if ps.driver_id = me then
    raise exception 'Ask the office to change your own shift.' using errcode = '42501';
  end if;
  if not allow_past and ps.day < private.nl_today() then
    raise exception 'This day has passed.' using errcode = '55000';
  end if;
  if not private.week_published(ps.day) then
    raise exception 'This week is not published yet.' using errcode = '55000';
  end if;
  return ps;
end;
$$;

-- ── Messages for a voorman's changes ─────────────────────────────────────

-- As before (20261207220000), but a voorman's changes to other drivers'
-- shifts are news for those drivers: only a driver's own changes (calling in
-- sick, undoing it) stay quiet. The voorman functions set tc.voorman.
create or replace function private.push_on_shift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
begin
  if (me is not null and coalesce(current_setting('tc.voorman', true), '') <> 'on')
     or coalesce(current_setting('tc.push_quiet', true), '') = 'on' then
    return null;
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'planned' and private.push_day_live(new.day) then
      perform private.push_shift_event(new.driver_id, new.id, 'shift_added', private.push_shift_json(new), null);
    end if;
    return null;
  end if;

  if tg_op = 'DELETE' then
    if old.status = 'planned' and private.push_day_live(old.day) then
      perform private.push_shift_event(old.driver_id, old.id, 'shift_cancelled', private.push_shift_json(old), null);
    end if;
    return null;
  end if;

  -- UPDATE. Confirming hours or marking a no-show is not news for the driver.
  if old.driver_id is distinct from new.driver_id then
    if old.status = 'planned' and private.push_day_live(old.day) then
      perform private.push_shift_event(old.driver_id, old.id, 'shift_cancelled', private.push_shift_json(old), null);
    end if;
    if new.status = 'planned' and private.push_day_live(new.day) then
      perform private.push_shift_event(new.driver_id, new.id, 'shift_added', private.push_shift_json(new), null);
    end if;
  elsif old.status = 'planned' and new.status = 'cancelled' then
    if private.push_day_live(old.day) then
      perform private.push_shift_event(old.driver_id, old.id, 'shift_cancelled', private.push_shift_json(old), null);
    end if;
  elsif old.status = 'cancelled' and new.status = 'planned' then
    if private.push_day_live(new.day) then
      perform private.push_shift_event(new.driver_id, new.id, 'shift_added', private.push_shift_json(new), null);
    end if;
  elsif old.status = 'planned' and new.status = 'planned'
    and (old.day, old.starts_at, old.ends_at, old.depot_id, old.route)
        is distinct from (new.day, new.starts_at, new.ends_at, new.depot_id, new.route)
    and (private.push_day_live(old.day) or private.push_day_live(new.day)) then
    perform private.push_shift_event(new.driver_id, new.id, 'shift_changed',
      private.push_shift_json(new), private.push_shift_json(old));
  end if;
  return null;
end;
$$;

-- ── Shifts ───────────────────────────────────────────────────────────────

-- The voorman's team for a day, for the driver picker: who is free, and why
-- the others are not.
create function public.voorman_drivers(day date)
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
          limit 1
        )
      ) order by btrim(d.full_name)), '[]'::jsonb)
    from public.drivers d
    where d.id in (select private.team_of(depots)) and d.id <> me
  );
end;
$$;

-- Adds a shift (shift null) or changes one, at the voorman's depots, in a
-- published week, today or later. Returns the shift's id.
create function public.voorman_shift_save(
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

-- Cancels a planned shift (the driver gets "shift cancelled").
create function public.voorman_shift_cancel(shift uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ps public.plan_shifts := private.voorman_shift(shift);
begin
  if ps.status <> 'planned' then
    raise exception 'This shift can no longer be changed.' using errcode = '55000';
  end if;
  if exists (select 1 from public.shift_clocks k where k.plan_shift_id = ps.id) then
    raise exception 'Already clocked in.' using errcode = '55000';
  end if;
  perform set_config('tc.voorman', 'on', true);
  update public.plan_shifts s set status = 'cancelled' where s.id = ps.id;
  perform set_config('tc.voorman', 'off', true);
  perform private.push_kick();
end;
$$;

-- Marks a no-show (on), or undoes one (off), today or earlier.
create function public.voorman_shift_no_show(shift uuid, no_show boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ps public.plan_shifts := private.voorman_shift(shift, true);
begin
  if no_show then
    if ps.status <> 'planned' then
      raise exception 'This shift can no longer be changed.' using errcode = '55000';
    end if;
    if ps.day > private.nl_today() then
      raise exception 'This day has not come yet.' using errcode = '55000';
    end if;
    if exists (select 1 from public.shift_clocks k where k.plan_shift_id = ps.id) then
      raise exception 'Already clocked in.' using errcode = '55000';
    end if;
    update public.plan_shifts s set status = 'no_show' where s.id = ps.id;
  else
    if ps.status <> 'no_show' then
      raise exception 'This shift can no longer be changed.' using errcode = '55000';
    end if;
    update public.plan_shifts s set status = 'planned' where s.id = ps.id;
  end if;
end;
$$;

-- ── Leave and swaps ──────────────────────────────────────────────────────

-- Whether the signed-in voorman may decide this driver's leave: one of their
-- team, and not themself.
create function private.voorman_may_leave(driver uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.my_driver_id() is not null
    and driver is distinct from private.my_driver_id()
    and private.voorman_sees(driver)
$$;

-- Whether the signed-in voorman may decide this swap: at one of their depots,
-- and not their own.
create function private.voorman_may_swap(w public.shift_swaps)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.my_driver_id() is not null
    and w.depot_id = any (private.my_voorman_depots())
    and private.my_driver_id() not in (w.from_driver, w.to_driver)
$$;

-- As before (20261207220000), and a voorman may decide their team's leave.
create or replace function public.leave_decide(request uuid, approve boolean, note text default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.leave_requests;
  freed uuid[] := '{}';
  msg text := left(nullif(btrim(leave_decide.note), ''), 500);
  staff boolean := private.may('planning', 2) or private.may('leave', 2);
begin
  select * into r from public.leave_requests x where x.id = request for update;
  if not staff and not (r.id is not null and private.voorman_may_leave(r.driver_id)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if r.id is null or r.status <> 'pending' then
    raise exception 'already decided' using errcode = '55000';
  end if;

  if approve then
    insert into public.driver_availability (driver_id, day, available, source)
    select r.driver_id, d::date, false, 'Office'
    from generate_series(r.starts_on, r.ends_on, interval '1 day') d
    on conflict (driver_id, day) do update set available = false, source = 'Office';

    perform set_config('tc.push_quiet', 'on', true);
    with freed_rows as (
      update public.plan_shifts s
      set status = 'cancelled'
      where s.driver_id = r.driver_id
        and s.status = 'planned'
        and s.day between r.starts_on and r.ends_on
        and not exists (select 1 from public.shift_clocks k where k.plan_shift_id = s.id)
      returning s.id
    )
    select coalesce(array_agg(id), '{}') into freed from freed_rows;
    perform set_config('tc.push_quiet', 'off', true);
  end if;

  update public.leave_requests
  set status = case when approve then 'approved' else 'rejected' end,
      decided_at = now(),
      decided_by = case when staff then auth.jwt() ->> 'email' else private.voorman_label() end,
      decided_by_voorman = case when staff then null else private.my_driver_id() end,
      decision_note = msg,
      released = freed
  where id = r.id;

  perform private.push_add(r.driver_id, 'leave_decided',
    jsonb_build_object('approved', approve, 'kind', r.kind, 'starts_on', r.starts_on, 'ends_on', r.ends_on,
                       'note', msg, 'released', cardinality(freed)),
    'leave:' || r.id);
  perform private.push_kick();
  return cardinality(freed);
end;
$$;

-- As before (20261207220000), and a voorman may decide swaps at their depots.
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
    if exists (select 1 from public.plan_shifts p where p.driver_id = w.to_driver and p.day = s.day and p.status <> 'cancelled') then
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

-- What waits on the voorman: their team's pending leave (with the shifts
-- approving would cancel) and accepted swaps at their depots.
create function public.voorman_requests()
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
      where r.status = 'pending' and r.driver_id <> me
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
      where w.status = 'accepted' and w.depot_id = any (depots) and me not in (w.from_driver, w.to_driver)
    )
  );
end;
$$;

-- The office reopens a decided leave request: an approval's effects are
-- undone (shifts it cancelled come back when the driver is still free, the
-- "can't work" days go) and it waits for a decision again.
create function public.leave_reopen(request uuid)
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
      and not exists (
        select 1 from public.plan_shifts o
        where o.driver_id = s.driver_id and o.day = s.day and o.status <> 'cancelled' and o.id <> s.id
      );
  end if;

  update public.leave_requests
  set status = 'pending', decided_at = null, decided_by = null, decided_by_voorman = null,
      decision_note = null, released = '{}'
  where id = r.id;
end;
$$;

-- The office reopens a decided swap: an approved one moves the shift back to
-- the driver who offered it (when nothing changed since and they are free),
-- and it waits for a decision again.
create function public.swap_reopen(swap uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.shift_swaps;
  s public.plan_shifts;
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
    if exists (select 1 from public.plan_shifts p where p.driver_id = w.from_driver and p.day = s.day and p.status <> 'cancelled') then
      raise exception 'driver planned that day' using errcode = '23505';
    end if;
    update public.plan_shifts p set driver_id = w.from_driver where p.id = s.id;
  end if;
  update public.shift_swaps
  set status = 'accepted', decided_at = null, decided_by = null, decided_by_voorman = null, decision_note = null
  where id = w.id;
end;
$$;

-- ── Incidents ────────────────────────────────────────────────────────────

create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  depot_id text not null references public.depots (id) on delete cascade,
  vehicle_id uuid references public.vehicles (id) on delete set null,
  driver_id uuid references public.drivers (id) on delete set null,
  kind text not null check (kind in ('damage', 'accident', 'complaint', 'no_show', 'other')),
  note text not null check (length(btrim(note)) between 1 and 1000),
  photos text[] not null default '{}' check (cardinality(photos) <= 6),
  reported_by uuid references public.drivers (id) on delete set null,
  reported_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'handled')),
  handled_at timestamptz,
  handled_by text
);
create index on public.incidents (reported_at desc);
create index on public.incidents (vehicle_id, reported_at desc);
create index on public.incidents (driver_id, reported_at desc);
create index incidents_open on public.incidents (reported_at desc) where status = 'open';
comment on table public.incidents is 'Incidents a voorman reported from the driver app: damage, accident, complaint, no-show or other.';

alter table public.incidents enable row level security;
create policy "Can read" on public.incidents for select to authenticated
  using ((select private.may('fleet', 1)) or (select private.may('drivers', 1)));
create policy "Fleet can mark handled" on public.incidents for update to authenticated
  using ((select private.may('fleet', 2))) with check ((select private.may('fleet', 2)));
revoke all on public.incidents from anon, authenticated;
grant select on public.incidents to authenticated;
grant update (status, handled_at, handled_by) on public.incidents to authenticated;
grant all on public.incidents to service_role;

create trigger audit after insert or update or delete on public.incidents
  for each row execute function private.audit_row();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('incidents', 'incidents', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- A voorman uploads into their own folder; Fleet and Drivers open the photos.
create function private.is_voorman_folder(folder text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.my_driver_id()::text = folder and cardinality(private.my_voorman_depots()) > 0
$$;
revoke all on function private.is_voorman_folder(text) from public, anon;
grant execute on function private.is_voorman_folder(text) to authenticated;

create policy "Incidents: voormen upload photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'incidents' and private.is_voorman_folder((storage.foldername(name))[1]));
create policy "Incidents: open photos" on storage.objects for select to authenticated
  using (bucket_id = 'incidents' and (
    (select private.may('fleet', 1)) or (select private.may('drivers', 1)) or private.is_voorman_folder((storage.foldername(name))[1])
  ));
create policy "Incidents: delete photos" on storage.objects for delete to authenticated
  using (bucket_id = 'incidents' and (select private.may('fleet', 3)));

-- Reports an incident at one of the voorman's depots. `photos` are paths the
-- app uploaded into the voorman's folder.
create function public.voorman_incident_report(
  depot text,
  kind text,
  vehicle uuid,
  driver uuid,
  note text,
  photos text[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  depots text[] := private.my_voorman_depots();
  clean_note text := nullif(btrim(coalesce(voorman_incident_report.note, '')), '');
  list text[] := coalesce(voorman_incident_report.photos, '{}');
  new_id uuid;
begin
  if me is null or cardinality(depots) = 0 then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if not (depot = any (depots)) then
    raise exception 'Not one of your depots.' using errcode = '42501';
  end if;
  if kind not in ('damage', 'accident', 'complaint', 'no_show', 'other') then
    raise exception 'Unknown kind.' using errcode = '22023';
  end if;
  if clean_note is null or length(clean_note) > 1000 then
    raise exception 'Describe what happened.' using errcode = '22023';
  end if;
  if cardinality(list) > 6 or exists (
    select 1 from unnest(list) as p
    where p !~ ('^' || me::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$')
  ) then
    raise exception 'Invalid photos.' using errcode = '22023';
  end if;
  if vehicle is not null and not exists (select 1 from public.vehicles v where v.id = vehicle) then
    raise exception 'Unknown van.' using errcode = 'P0002';
  end if;
  if driver is not null and not exists (select 1 from private.team_of(depots) as t where t = driver) then
    raise exception 'Not a driver of your depots.' using errcode = 'P0002';
  end if;

  insert into public.incidents (depot_id, vehicle_id, driver_id, kind, note, photos, reported_by)
  values (depot, vehicle, driver, kind, clean_note, list, me)
  returning incidents.id into new_id;
  return new_id;
end;
$$;

-- The incidents reported at the voorman's depots in the last 60 days.
create function public.voorman_incidents()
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
        'id', i.id,
        'depot_id', i.depot_id,
        'kind', i.kind,
        'vehicle', v.plate,
        'vehicle_id', i.vehicle_id,
        'driver', btrim(d.full_name),
        'note', i.note,
        'photos', cardinality(i.photos),
        'reported_by', btrim(r.full_name),
        'reported_at', i.reported_at,
        'status', i.status
      ) order by i.reported_at desc), '[]'::jsonb)
    from public.incidents i
    left join public.vehicles v on v.id = i.vehicle_id
    left join public.drivers d on d.id = i.driver_id
    left join public.drivers r on r.id = i.reported_by
    where i.depot_id = any (depots) and i.reported_at > now() - interval '60 days'
  );
end;
$$;

-- ── Vans ─────────────────────────────────────────────────────────────────

-- The vans of the voorman's depots on a day: planned there that day, or
-- handed to the depot (Fleet). With who has it, its van check, the last
-- check at the voorman's depots, and what is still open (damage not handled, open incidents).
create function public.voorman_depot_vans(day date)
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
    with vans as (
      select distinct s.vehicle_id as id from public.plan_shifts s
      where s.depot_id = any (depots) and s.day = voorman_depot_vans.day and s.status <> 'cancelled' and s.vehicle_id is not null
      union
      select a.vehicle_id from public.vehicle_assignments a
      where a.depot_id = any (depots) and a.starts_on <= voorman_depot_vans.day
        and (a.ends_on is null or a.ends_on >= voorman_depot_vans.day)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', v.id,
        'plate', v.plate,
        'label', nullif(btrim(concat_ws(' ', v.make, v.model)), ''),
        'status', v.status,
        'shift', (
          select jsonb_build_object(
            'id', s.id, 'driver', btrim(d.full_name), 'depot_id', s.depot_id, 'route', s.route,
            'starts_at', to_char(s.starts_at, 'HH24:MI'), 'mine', s.depot_id = any (depots),
            'checked', exists (select 1 from public.van_checks c where c.plan_shift_id = s.id and c.completed_at is not null),
            'clocked', exists (select 1 from public.shift_clocks k where k.plan_shift_id = s.id)
          )
          from public.plan_shifts s join public.drivers d on d.id = s.driver_id
          where s.vehicle_id = v.id and s.day = voorman_depot_vans.day and s.status <> 'cancelled'
          order by s.starts_at nulls last
          limit 1
        ),
        'last_check', (
          select jsonb_build_object('id', c.id, 'day', c.day, 'driver', btrim(d.full_name), 'damage', c.damage, 'done_at', c.completed_at,
                                    'photos', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(c.photos) k))
          from public.van_checks c
          join public.drivers d on d.id = c.driver_id
          join public.plan_shifts ps on ps.id = c.plan_shift_id
          where c.vehicle_id = v.id and c.completed_at is not null and ps.depot_id = any (depots)
          order by c.completed_at desc
          limit 1
        ),
        'open_damage', (
          select count(*) from public.van_checks c
          where c.vehicle_id = v.id and c.damage and c.handled_at is null
        ) + (
          select count(*) from public.incidents i where i.vehicle_id = v.id and i.status = 'open'
        )
      ) order by v.plate), '[]'::jsonb)
    from public.vehicles v
    where v.id in (select id from vans)
  );
end;
$$;

-- Van check photos: a voorman opens those of checks for shifts at their depots.
create function private.is_team_check(folder text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.van_checks c
    join public.plan_shifts s on s.id = c.plan_shift_id
    where c.id::text = folder and s.depot_id = any (private.my_voorman_depots())
  )
$$;
revoke all on function private.is_team_check(text) from public, anon;
grant execute on function private.is_team_check(text) to authenticated;

create policy "Van checks: voormen open their depots' photos" on storage.objects for select to authenticated
  using (bucket_id = 'van-checks' and private.is_team_check((storage.foldername(name))[1]));

-- The storage path of one photo of a van check at the voorman's depots, or null.
create function public.voorman_check_photo(check_id uuid, kind text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select c.photos -> kind ->> 'path'
  from public.van_checks c
  join public.plan_shifts s on s.id = c.plan_shift_id
  where c.id = check_id and s.depot_id = any (private.my_voorman_depots())
$$;

-- The Board also gives each van check's id and photos (for the sheet).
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
    ) end
  );
end;
$$;

-- ── Access ───────────────────────────────────────────────────────────────

revoke all on function
  private.voorman_label(),
  private.driver_busy_reason(uuid, date, uuid),
  private.week_published(date),
  private.voorman_shift(uuid, boolean),
  private.voorman_may_leave(uuid),
  private.voorman_may_swap(public.shift_swaps)
from public, anon, authenticated;

revoke all on function
  public.voorman_drivers(date),
  public.voorman_shift_save(uuid, date, text, uuid, time, time, text, text),
  public.voorman_shift_cancel(uuid),
  public.voorman_shift_no_show(uuid, boolean),
  public.voorman_requests(),
  public.leave_reopen(uuid),
  public.swap_reopen(uuid),
  public.voorman_incident_report(text, text, uuid, uuid, text, text[]),
  public.voorman_incidents(),
  public.voorman_depot_vans(date),
  public.voorman_check_photo(uuid, text)
from public, anon;

grant execute on function
  public.voorman_drivers(date),
  public.voorman_shift_save(uuid, date, text, uuid, time, time, text, text),
  public.voorman_shift_cancel(uuid),
  public.voorman_shift_no_show(uuid, boolean),
  public.voorman_requests(),
  public.leave_reopen(uuid),
  public.swap_reopen(uuid),
  public.voorman_incident_report(text, text, uuid, uuid, text, text[]),
  public.voorman_incidents(),
  public.voorman_depot_vans(date),
  public.voorman_check_photo(uuid, text)
to authenticated;

commit;
