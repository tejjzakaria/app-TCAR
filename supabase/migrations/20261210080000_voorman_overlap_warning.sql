-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Team leaders may plan a driver on times that overlap another shift of
-- theirs that day (decided 2026-12-10), as the office already can in Planning:
-- an extra route after or alongside the first is normal, so the app warns and
-- no longer refuses. Same as voorman_shift_save in 20261209220000_voorman_final,
-- without the overlap check. Sick, leave and "can't work" still refuse.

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
