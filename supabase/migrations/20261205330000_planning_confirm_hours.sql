-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Confirming worked hours from the plan.
--
-- After the day, the office goes through the planned shifts and marks each one
-- as worked (with the real start, end and break), as a no-show, or back to
-- planned. A worked shift becomes a row in shifts (source 'Planning',
-- source_ref = the plan shift's id), so it shows on the Hours page next to the
-- imported hours and is approved there like the rest.
--
-- settle_plan_shifts does all of it in one transaction. It needs Planning
-- "edit" and Hours "edit". Undoing a confirmed shift deletes its worked shift,
-- which an Hours editor may not do by hand, so the function runs as its
-- owner and checks access itself. Hours that are already approved stay as they
-- are: undo the approval on the Hours page first.
--
-- Confirming is not a change to the plan, so it no longer moves
-- plan_shifts.updated_at: the board and the driver's link would otherwise show
-- every confirmed shift as "changed since publishing". Cancelling still does.

begin;

drop trigger touch on public.plan_shifts;
create trigger touch before update on public.plan_shifts
  for each row
  when (
    (old.day, old.depot_id, old.driver_id, old.route, old.vehicle_id, old.starts_at, old.ends_at, old.note, old.status = 'cancelled')
    is distinct from
    (new.day, new.depot_id, new.driver_id, new.route, new.vehicle_id, new.starts_at, new.ends_at, new.note, new.status = 'cancelled')
  )
  execute function private.touch_updated_at();

create function public.settle_plan_shifts(items jsonb)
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

comment on function public.settle_plan_shifts(jsonb) is
  'Marks planned shifts as worked (writes shifts, source Planning), no-show, or back to planned. Items: [{id, outcome, startsAt, endsAt, breakMinutes}].';

revoke all on function public.settle_plan_shifts(jsonb) from public, anon;
grant execute on function public.settle_plan_shifts(jsonb) to authenticated;

commit;
