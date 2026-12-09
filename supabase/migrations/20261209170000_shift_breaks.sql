-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Breaks in the driver app (decided 2026-12-09).
--
-- While clocked in, the driver taps "Start break" and "End break" on the
-- Today screen. Each break is a row in shift_breaks with its start and end;
-- the office sees them in Planning (on break now) and Confirm hours (the
-- times and the total).
--
--   * A break is not required. After 5½ hours clocked in without any break
--     the driver gets a push (kind break_reminder, once per shift,
--     shift_clocks.break_reminded_at) and the app shows the break as the step
--     to do.
--   * At clock-out the break is the recorded breaks' minutes (within the
--     clock-in and clock-out); a break still running ends at the clock-out.
--     With no break recorded, the minutes the driver enters at clock-out
--     count, as before.
--   * The automatic clock-out (20261209110000) uses the recorded breaks too,
--     else the usual break by the Working Hours Act, as before.
--   * At most 6 breaks a shift, one running at a time.
--
--   driver_break_start(shift) → [{ id, start, end }]
--   driver_break_end(shift)   → [{ id, start, end }]
--
-- push-send has the new text: redeploy it
-- (supabase functions deploy push-send --no-verify-jwt).

begin;

-- ── Breaks ───────────────────────────────────────────────────────────────

create table public.shift_breaks (
  id uuid primary key default gen_random_uuid(),
  plan_shift_id uuid not null references public.shift_clocks (plan_shift_id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  -- Who ended it: the driver, their clock-out, or the automatic clock-out.
  ended_by text check (ended_by in ('driver', 'clock_out', 'auto')),
  check ((ended_at is null) = (ended_by is null)),
  check (ended_at is null or ended_at >= started_at)
);
create unique index shift_breaks_one_open on public.shift_breaks (plan_shift_id) where ended_at is null;
create index shift_breaks_shift on public.shift_breaks (plan_shift_id, started_at);
comment on table public.shift_breaks is
  'The breaks a driver took while clocked in, started and ended in the driver app. See migration 20261209170000_shift_breaks.';

alter table public.shift_breaks enable row level security;
create policy "Planning and Fleet can read" on public.shift_breaks for select to authenticated
  using ((select private.may('planning', 1)) or (select private.may('fleet', 1)));
revoke all on public.shift_breaks from anon, authenticated;
grant select on public.shift_breaks to authenticated;
grant all on public.shift_breaks to service_role;

create trigger audit after insert or update or delete on public.shift_breaks
  for each row execute function private.audit_row();

alter table public.shift_clocks add column break_reminded_at timestamptz;
comment on column public.shift_clocks.break_reminded_at is
  'When the driver got the push to take their break (5½ hours clocked in without one).';

-- The minutes of the recorded breaks between from_at and to_at (a running
-- break counts until to_at), or null when the shift has no break recorded.
create function private.recorded_break(shift uuid, from_at timestamptz, to_at timestamptz)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select case when count(*) = 0 then null else least(600, round(sum(
    extract(epoch from greatest(interval '0', least(coalesce(b.ended_at, to_at), to_at) - greatest(b.started_at, from_at)))
  ) / 60)::int) end
  from public.shift_breaks b
  where b.plan_shift_id = shift
$$;
revoke all on function private.recorded_break(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- Ends a running break at `at` (never before it started).
create function private.close_breaks(shift uuid, at timestamptz, how text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.shift_breaks b
  set ended_at = greatest(b.started_at, at), ended_by = how
  where b.plan_shift_id = shift and b.ended_at is null
$$;
revoke all on function private.close_breaks(uuid, timestamptz, text) from public, anon, authenticated;

-- A break no longer than the time worked allows: below the shift's length.
create function private.fit_break(pause int, from_at timestamptz, to_at timestamptz)
returns int
language sql
immutable
set search_path = ''
as $$
  select least(pause, greatest(0, floor(extract(epoch from to_at - from_at) / 60)::int - 1))
$$;
revoke all on function private.fit_break(int, timestamptz, timestamptz) from public, anon, authenticated;

create function private.driver_breaks_json(shift uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('id', b.id, 'start', b.started_at, 'end', b.ended_at) order by b.started_at),
    '[]'::jsonb
  )
  from public.shift_breaks b
  where b.plan_shift_id = shift
$$;
revoke all on function private.driver_breaks_json(uuid) from public, anon, authenticated;

-- ── The driver side ──────────────────────────────────────────────────────

create function public.driver_break_start(shift uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ps public.plan_shifts := private.my_workable_shift(shift);
  k public.shift_clocks;
begin
  select * into k from public.shift_clocks c where c.plan_shift_id = ps.id for update;
  if k.plan_shift_id is null then
    raise exception 'Not clocked in.' using errcode = '55000';
  end if;
  if k.clock_out_at is not null then
    raise exception 'Already clocked out.' using errcode = '55000';
  end if;
  if exists (select 1 from public.shift_breaks b where b.plan_shift_id = ps.id and b.ended_at is null) then
    raise exception 'The break has already started.' using errcode = '55000';
  end if;
  if (select count(*) from public.shift_breaks b where b.plan_shift_id = ps.id) >= 6 then
    raise exception 'Too many breaks for one shift.' using errcode = '22023';
  end if;
  insert into public.shift_breaks (plan_shift_id, driver_id) values (ps.id, ps.driver_id);
  return private.driver_breaks_json(ps.id);
end;
$$;
revoke all on function public.driver_break_start(uuid) from public, anon;
grant execute on function public.driver_break_start(uuid) to authenticated;

create function public.driver_break_end(shift uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ps public.plan_shifts := private.my_workable_shift(shift);
begin
  perform 1 from public.shift_clocks c where c.plan_shift_id = ps.id for update;
  update public.shift_breaks b
  set ended_at = now(), ended_by = 'driver'
  where b.plan_shift_id = ps.id and b.ended_at is null;
  if not found then
    raise exception 'No break has started.' using errcode = '55000';
  end if;
  return private.driver_breaks_json(ps.id);
end;
$$;
revoke all on function public.driver_break_end(uuid) from public, anon;
grant execute on function public.driver_break_end(uuid) to authenticated;

-- Same as in 20261209150000_fedex_timecard, except: a running break ends at
-- the clock-out, and the recorded breaks are the break when there are any
-- (else the minutes the driver entered, as before).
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
    pause := private.fit_break(private.usual_break(out_at - k.clock_in_at), k.clock_in_at, out_at);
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

-- ── The timer ────────────────────────────────────────────────────────────

alter table public.push_queue drop constraint push_queue_kind_check;
alter table public.push_queue add constraint push_queue_kind_check check (kind in (
  'reminder_evening', 'reminder_soon', 'week_published',
  'shift_added', 'shift_changed', 'shift_cancelled',
  'doc_rejected', 'doc_accepted', 'doc_expiring',
  'hours_approved', 'payslip', 'welcome', 'message',
  'leave_decided', 'swap_request', 'swap_update',
  'team_sick', 'team_late', 'team_damage', 'team_request', 'team_weekly',
  'clock_auto', 'break_reminder'
));

-- Same as in 20261209110000_auto_clock_out, except: the recorded breaks are
-- the break (a running one ends at the clock-out), else the usual one; and
-- a driver 5½ hours clocked in without a break gets a reminder.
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
    select k.plan_shift_id, k.driver_id, k.clock_in_at, x.out_at
    from public.shift_clocks k
    join public.plan_shifts s on s.id = k.plan_shift_id
    cross join lateral (select private.auto_clock_out_at(s, k.clock_in_at) as out_at) x
    where k.clock_out_at is null
      and x.out_at <= now()
    for update of k skip locked
  loop
    perform private.close_breaks(r.plan_shift_id, r.out_at, 'auto');
    pause := private.fit_break(
      coalesce(private.recorded_break(r.plan_shift_id, r.clock_in_at, r.out_at), private.usual_break(r.out_at - r.clock_in_at)),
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

  -- 5½ hours clocked in without a break, and not about to be clocked out.
  with due as (
    update public.shift_clocks k
    set break_reminded_at = now()
    from public.plan_shifts s
    where s.id = k.plan_shift_id
      and k.clock_out_at is null
      and k.break_reminded_at is null
      and k.clock_in_at <= now() - interval '5 hours 30 minutes'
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

-- ── The driver app ───────────────────────────────────────────────────────

-- Same as in 20261209160000_van_check_steps, plus the breaks in the clock.
create or replace function private.driver_shift_json(ps public.plan_shifts)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with chk as (
    select c.* from public.van_checks c where c.plan_shift_id = ps.id
  ),
  plan as (
    select case
      -- A check without the scan for a van that is no longer planned is made again.
      when exists (select 1 from chk c where not (c.method = 'planned' and c.vehicle_id is distinct from ps.vehicle_id)) then (
        select coalesce((select jsonb_object_agg(i, coalesce(c.reasons -> i, 'null'::jsonb)) from unnest(c.items) i), '{}'::jsonb)
        from chk c
      )
      else private.van_check_plan(ps, ps.vehicle_id)
    end as p
  )
  select jsonb_build_object(
    'id', ps.id,
    'day', ps.day,
    'partner', p.name,
    'depot', dp.city,
    'district', dp.district,
    'route', ps.route,
    'vehicle', v.plate,
    'starts_at', to_char(ps.starts_at, 'HH24:MI'),
    'ends_at', to_char(ps.ends_at, 'HH24:MI'),
    'note', ps.note,
    'check', (
      select jsonb_build_object(
        'id', c.id,
        'plate', c.plate,
        'method', c.method,
        'matched', c.matched,
        'photos', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(c.photos) k),
        'damage', c.damage,
        'damage_note', c.damage_note,
        'completed_at', c.completed_at,
        'with_photos', c.with_photos,
        'photos_reason', c.photos_reason,
        'items', to_jsonb(c.items),
        'reasons', c.reasons
      )
      from chk c
    ),
    'plan', pl.p,
    'photos', jsonb_build_object(
      'needed', private.van_plan_photos_reason(pl.p) is not null or exists (
        select 1 from jsonb_each(pl.p) e where e.key <> 'qr'
      ),
      'reason', private.van_plan_photos_reason(pl.p)
    ),
    'clock', (
      select jsonb_build_object(
        'in', k.clock_in_at,
        'out', k.clock_out_at,
        'break_minutes', k.break_minutes,
        'auto', k.auto_out,
        'auto_at', case when k.clock_out_at is null then private.auto_clock_out_at(ps, k.clock_in_at) end,
        'breaks', private.driver_breaks_json(ps.id)
      )
      from public.shift_clocks k where k.plan_shift_id = ps.id
    ),
    'timecard', coalesce(
      (select jsonb_build_object('needed', k.timecard_due, 'at', k.timecard_at)
       from public.shift_clocks k where k.plan_shift_id = ps.id),
      jsonb_build_object('needed', private.timecard_needed(ps.depot_id), 'at', null)
    )
  )
  from public.depots dp
  join public.partners p on p.id = dp.partner_id
  cross join plan pl
  left join public.vehicles v on v.id = ps.vehicle_id
  where dp.id = ps.depot_id
$$;

commit;
