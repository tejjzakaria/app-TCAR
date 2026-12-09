-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- The break is optional (decided 2026-12-09): a driver who took no break has
-- a break of 0 minutes, also at an automatic clock-out. Before, the usual
-- break (Working Hours Act: 30 min past 5½ hours, 45 past 10, per day) was
-- filled in when no break was recorded.
--
--   * clock_tick (auto clock-out): the breaks taken with Start/End break,
--     else 0. The 5½ hour break reminder stays.
--   * driver_clock_out: the break entered (the app sends 0 when none was
--     taken); when the shift was cut short at the planned end and that break
--     no longer fits, it is shortened to fit instead of becoming the usual one.
--
-- The office still sees and can change every break in Confirm hours. Shifts
-- without any clocking keep their usual break suggestion there (the portal).

-- As in 20261209180000_multi_shift_days, except the break that no longer fits.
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
    -- Clocked out at the planned end before the screen knew: the break entered,
    -- shortened to fit (no break taken is 0, never the usual break).
    pause := private.fit_break(pause, k.clock_in_at, out_at);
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


-- As in 20261209180000_multi_shift_days, except: no break taken is 0.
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
      -- No break taken: 0 (the break is optional; the office adds one if needed).
      coalesce(private.recorded_break(r.plan_shift_id, r.clock_in_at, r.out_at), 0),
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

