-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- A shift taken off a day disappears (decided 2026-12-09). Before, drivers
-- saw a removed shift as "Cancelled" (struck through) in their week, their
-- week link and the team leader's board, and got a "shift cancelled" push.
-- The user: "just remove it so driver or team leader cannot see it's been
-- cancelled". Staff in the portal still see cancelled shifts as before.
--
--   * driver_week, availability_link (the driver's week link): cancelled
--     shifts are left out ('cancelled' stays in the JSON, always false).
--   * voorman_week: cancelled shifts are left out, except those cancelled
--     by calling in sick or approved leave: they still show as Sick / Leave
--     (decided with the user).
--   * driver_swaps: no swap for a shift taken off the day (the swap already
--     expires then, without a message).
--   * No "shift cancelled" push any more (push_shift_event); a message about
--     that shift still waiting is dropped, and so are those already queued.
--   * A shift the driver has clocked in on cannot be taken off the day
--     (decided with the user): the office corrects it in Confirm hours or
--     marks a no-show. The team leader, sick reports, leave and copying a
--     week already left such shifts alone; this also covers the portal.

-- ── What drivers and team leaders read ───────────────────────────────────

-- As in 20261206140000_driver_app, except: removed shifts are left out.
create or replace function public.driver_week(week_start date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  today date := private.nl_today();
  monday date := coalesce(week_start, today - (extract(isodow from today)::int - 1));
  published timestamptz;
begin
  if me is null then
    return null;
  end if;
  if extract(isodow from monday) <> 1 then
    raise exception 'Not a Monday.' using errcode = '22023';
  end if;
  select w.published_at into published from public.plan_weeks w where w.week_start = monday;

  return jsonb_build_object(
    'today', today,
    'week_start', monday,
    'published', published is not null,
    'shifts', case when published is null then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id,
          'day', s.day,
          'partner', p.name,
          'depot', dp.city,
          'district', dp.district,
          'route', s.route,
          'vehicle', v.plate,
          'starts_at', to_char(s.starts_at, 'HH24:MI'),
          'ends_at', to_char(s.ends_at, 'HH24:MI'),
          'note', s.note,
          -- Removed shifts are left out; kept for older app versions.
          'cancelled', false,
          'changed', s.updated_at > published
        ) order by s.day, s.starts_at nulls last), '[]'::jsonb)
      from public.plan_shifts s
      join public.depots dp on dp.id = s.depot_id
      join public.partners p on p.id = dp.partner_id
      left join public.vehicles v on v.id = s.vehicle_id
      where s.driver_id = me
        and s.day between monday and monday + 6
        -- A shift taken off the day is gone, not shown as cancelled.
        and s.status <> 'cancelled'
    ) end
  );
end;
$$;


-- As in 20261205300000_planning, except: removed shifts are left out.
create or replace function public.availability_link(link text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l public.availability_links := private.availability_link_row(link);
  published timestamptz;
begin
  if l.id is null then
    return null;
  end if;
  select w.published_at into published from public.plan_weeks w where w.week_start = l.week_start;

  return jsonb_build_object(
    'first_name', (select split_part(btrim(d.full_name), ' ', 1) from public.drivers d where d.id = l.driver_id),
    'week_start', l.week_start,
    'today', private.nl_today(),
    'note', l.note,
    'answered_at', l.answered_at,
    'days', (
      select coalesce(jsonb_object_agg(a.day, a.available), '{}'::jsonb)
      from public.driver_availability a
      where a.driver_id = l.driver_id and a.day between l.week_start and l.week_start + 6
    ),
    'published', published is not null,
    'shifts', case when published is null then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object(
          'day', s.day,
          'partner', p.name,
          'depot', dp.city,
          'route', s.route,
          'vehicle', v.plate,
          'starts_at', to_char(s.starts_at, 'HH24:MI'),
          'ends_at', to_char(s.ends_at, 'HH24:MI'),
          'cancelled', false,
          'changed', s.updated_at > published
        ) order by s.day, s.starts_at nulls last), '[]'::jsonb)
      from public.plan_shifts s
      join public.depots dp on dp.id = s.depot_id
      join public.partners p on p.id = dp.partner_id
      left join public.vehicles v on v.id = s.vehicle_id
      where s.driver_id = l.driver_id
        and s.day between l.week_start and l.week_start + 6
        -- A shift taken off the day is gone, not shown as cancelled.
        and s.status <> 'cancelled'
    ) end
  );
end;
$$;


-- As in 20261209080000_voorman_phase2, except: removed shifts are left out
-- (sick and leave still show).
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
        -- Taken off the day by the office or a team leader: gone. Calling in
        -- sick or approved leave still shows as Sick / Leave.
        and (
          s.status <> 'cancelled'
          or exists (select 1 from public.sick_reports r where r.driver_id = s.driver_id and r.withdrawn_at is null and s.id = any (r.released))
          or exists (select 1 from public.leave_requests r where r.driver_id = s.driver_id and r.status = 'approved' and s.id = any (r.released))
        )
    ) end
  );
end;
$$;


-- As in 20261207220000_driver_leave_swaps, except: no swap for a removed shift.
create or replace function public.driver_swaps()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  today date := private.nl_today();
begin
  if me is null then
    return null;
  end if;
  return coalesce((
    select jsonb_agg(private.swap_json(w, me) order by w.created_at desc)
    from public.shift_swaps w
    where (w.from_driver = me or w.to_driver = me)
      and (w.shift ->> 'day')::date >= today
      and (w.status in ('asked', 'accepted') or w.created_at >= now() - interval '14 days')
      -- A colleague does not need to see a request that was taken back.
      and not (w.to_driver = me and w.status = 'withdrawn')
      -- Nor one for a shift taken off the day.
      and exists (select 1 from public.plan_shifts s where s.id = w.shift_id and s.status <> 'cancelled')
  ), '[]'::jsonb);
end;
$$;


-- ── No message ───────────────────────────────────────────────────────────

-- As in 20261207200000_push_faster, except: 'shift_cancelled' sends nothing.
create or replace function private.push_shift_event(driver uuid, shift uuid, ev text, now_s jsonb, was_s jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  key text := 'shift:' || shift || ':' || driver;
  q public.push_queue;
  next_kind text;
  was jsonb;
begin
  if not private.push_has_phone(driver) then
    return;
  end if;
  select * into q from public.push_queue p
  where p.coalesce_key = key and p.sent_at is null and p.claimed_at is null
  for update;

  -- Taken off the day: no message. A message about it still waiting (added,
  -- changed) is dropped, so the shift simply disappears.
  if ev = 'shift_cancelled' then
    if q.id is not null then
      delete from public.push_queue p where p.id = q.id;
    end if;
    return;
  end if;

  if q.id is null then
    if ev = 'shift_changed' and now_s = was_s then
      return;
    end if;
    insert into public.push_queue (driver_id, kind, data, coalesce_key, send_after)
    values (driver, ev, jsonb_build_object('shift', now_s, 'was', was_s), key, now() + interval '30 seconds');
    return;
  end if;

  was := coalesce(q.data -> 'was', q.data -> 'shift');
  next_kind := case
    when q.kind = 'shift_added' and ev = 'shift_cancelled' then null  -- they never heard of it
    when q.kind = 'shift_added' then 'shift_added'
    when ev = 'shift_cancelled' then 'shift_cancelled'
    else 'shift_changed'
  end;
  if next_kind is null or (next_kind = 'shift_changed' and was - 'id' = now_s - 'id') then
    delete from public.push_queue p where p.id = q.id;
    return;
  end if;
  update public.push_queue p
  set kind = next_kind,
      data = jsonb_build_object('shift', now_s, 'was', case when next_kind = 'shift_changed' then was end),
      send_after = now() + interval '30 seconds'
  where p.id = q.id;
end;
$$;


delete from public.push_queue
where kind = 'shift_cancelled' and sent_at is null and claimed_at is null;

-- ── Not once clocked in ──────────────────────────────────────────────────

create function private.plan_shift_keep_clocked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled'
     and exists (select 1 from public.shift_clocks k where k.plan_shift_id = old.id) then
    raise exception 'Already clocked in.' using
      errcode = '55000',
      detail = 'clocked',
      hint = 'Change the hours in Confirm hours, or mark a no-show.';
  end if;
  return new;
end;
$$;
revoke all on function private.plan_shift_keep_clocked() from public, anon, authenticated;

create trigger keep_clocked before update of status on public.plan_shifts
  for each row execute function private.plan_shift_keep_clocked();
