-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- FedEx timecard at clock-out (decided 2026-12-09).
--
-- FedEx's own hours export marks days without a timecard ("geen timecard"),
-- so a driver on a FedEx shift sends a photo or PDF of their timecard from
-- the driver app before they can clock out:
--   * who: the shift's partner that day (the depot's partner in Planning),
--     not the driver's partner links. private.timecard_needed says which
--     partners; today only FedEx.
--   * shift_clocks.timecard_due is set when the driver clocks in, so clocks
--     from before this migration never ask for one.
--   * one timecard per shift (shift_clocks.timecard_path, timecard_at). The
--     driver may replace it until they clock out.
--   * driver_clock_out refuses while it is missing ("Upload the timecard
--     first."), also past the planned end.
--   * the automatic clock-out (clock_tick) still clocks out without it: the
--     shift then shows "timecard missing" for the office (Planning → Confirm
--     hours), and the driver can still send it for 7 days after the shift
--     (driver_timecards_missing lists those on the Today screen).
--
--   driver_timecard(shift, path)   → { at, replaced }: when it was recorded, and
--                                    the earlier file it replaced (the app deletes it)
--   driver_timecards_missing()     → [{ id, day, route, district }]
--
-- Files go to the private bucket "timecards", one folder per planned shift:
-- <plan_shift_id>/timecard-<ms>.<jpg|png|webp|pdf>. A driver reaches only
-- their own shifts' folders; staff who may see Planning read them all.

begin;

-- ── The timecard on the clock ────────────────────────────────────────────

alter table public.shift_clocks
  add column timecard_due boolean not null default false,
  add column timecard_path text,
  add column timecard_at timestamptz;
comment on column public.shift_clocks.timecard_due is
  'True when the driver must send a timecard before clocking out (a FedEx shift; set at clock-in).';
comment on column public.shift_clocks.timecard_path is
  'The timecard photo or PDF the driver sent, in the private bucket "timecards".';
comment on column public.shift_clocks.timecard_at is
  'When the driver sent the timecard (the last one, when replaced).';

-- Whether a shift at this depot needs a timecard at clock-out. Add a partner
-- here to ask it of their drivers too.
create function private.timecard_needed(depot text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.depots d where d.id = depot and d.partner_id = 'fedex')
$$;
revoke all on function private.timecard_needed(text) from public, anon, authenticated;

-- Decided once, when the driver clocks in.
create function private.shift_clock_timecard_due()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.timecard_due := coalesce(
    (select private.timecard_needed(s.depot_id) from public.plan_shifts s where s.id = new.plan_shift_id),
    false
  );
  return new;
end;
$$;
revoke all on function private.shift_clock_timecard_due() from public, anon, authenticated;

create trigger timecard_due before insert on public.shift_clocks
  for each row execute function private.shift_clock_timecard_due();

-- ── Files ────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('timecards', 'timecards', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

-- The signed-in driver's own shift, by folder name, while they may send its
-- timecard: clocked in on a shift that asks for one, not cancelled, at most
-- 7 days ago, and either still clocked in or without a timecard yet.
create function private.my_timecard_folder(folder text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.plan_shifts s
    join public.shift_clocks k on k.plan_shift_id = s.id
    where s.id::text = folder
      and s.driver_id = private.my_driver_id()
      and k.timecard_due
      and s.status <> 'cancelled'
      and s.day >= private.nl_today() - 7
      and (k.clock_out_at is null or k.timecard_path is null)
  )
$$;
revoke all on function private.my_timecard_folder(text) from public, anon;
grant execute on function private.my_timecard_folder(text) to authenticated;

-- A file in the driver's own shift folder that is not the timecard on record:
-- the one they just replaced, which the app removes.
create function private.my_spare_timecard(folder text, file text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.plan_shifts s
    join public.shift_clocks k on k.plan_shift_id = s.id
    where s.id::text = folder
      and s.driver_id = private.my_driver_id()
      and k.timecard_path is distinct from file
  )
$$;
revoke all on function private.my_spare_timecard(text, text) from public, anon;
grant execute on function private.my_spare_timecard(text, text) to authenticated;

create policy "Timecards: read" on storage.objects for select to authenticated
  using (bucket_id = 'timecards' and (
    (select private.may('planning', 1)) or private.my_timecard_folder((storage.foldername(name))[1])
  ));
create policy "Timecards: drivers upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'timecards' and private.my_timecard_folder((storage.foldername(name))[1]));
create policy "Timecards: delete" on storage.objects for delete to authenticated
  using (bucket_id = 'timecards' and (
    (select private.may('planning', 3)) or private.my_spare_timecard((storage.foldername(name))[1], name)
  ));

-- ── The driver side ──────────────────────────────────────────────────────

-- Records the timecard the app uploaded into the shift's folder.
create function public.driver_timecard(shift uuid, path text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  ps public.plan_shifts;
  k public.shift_clocks;
  sent timestamptz;
begin
  if me is null then
    raise exception 'Not signed in as a driver.' using errcode = '42501';
  end if;
  select * into ps from public.plan_shifts s where s.id = driver_timecard.shift and s.driver_id = me;
  if ps.id is null or ps.status = 'cancelled' then
    raise exception 'This is not your shift.' using errcode = 'P0002';
  end if;
  select * into k from public.shift_clocks c where c.plan_shift_id = ps.id for update;
  if k.plan_shift_id is null then
    raise exception 'Not clocked in.' using errcode = '55000';
  end if;
  if not k.timecard_due then
    raise exception 'No timecard is needed for this shift.' using errcode = '22023';
  end if;
  if ps.day < private.nl_today() - 7 then
    raise exception 'Too late to send the timecard in the app.' using errcode = '55000';
  end if;
  if k.clock_out_at is not null and k.timecard_path is not null then
    raise exception 'The timecard is already sent.' using errcode = '55000';
  end if;
  if driver_timecard.path is null or driver_timecard.path !~ ('^' || ps.id::text || '/timecard-[0-9]+\.(jpg|png|webp|pdf)$') then
    raise exception 'Wrong timecard path.' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'timecards' and o.name = driver_timecard.path) then
    raise exception 'The timecard did not arrive.' using errcode = 'P0002';
  end if;
  update public.shift_clocks c
  set timecard_path = driver_timecard.path, timecard_at = now()
  where c.plan_shift_id = ps.id
  returning c.timecard_at into sent;
  return jsonb_build_object('at', sent, 'replaced', k.timecard_path);
end;
$$;
revoke all on function public.driver_timecard(uuid, text) from public, anon;
grant execute on function public.driver_timecard(uuid, text) to authenticated;

-- The driver's clocked-out shifts of the last 7 days still without the
-- timecard they ask for (clocked out automatically), newest first.
create function public.driver_timecards_missing()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('id', s.id, 'day', s.day, 'route', s.route, 'district', dp.district) order by s.day desc, s.starts_at desc),
    '[]'::jsonb
  )
  from public.plan_shifts s
  join public.shift_clocks k on k.plan_shift_id = s.id
  join public.depots dp on dp.id = s.depot_id
  where s.driver_id = private.my_driver_id()
    and k.timecard_due
    and k.timecard_path is null
    and k.clock_out_at is not null
    and s.status <> 'cancelled'
    and s.day >= private.nl_today() - 7
$$;
revoke all on function public.driver_timecards_missing() from public, anon;
grant execute on function public.driver_timecards_missing() to authenticated;

-- Same as in 20261209120000_van_check_rule, plus the timecard: whether this
-- shift asks for one (decided at clock-in; before that what the depot says)
-- and when it was sent.
create or replace function private.driver_shift_json(ps public.plan_shifts)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
        'photos_reason', c.photos_reason
      )
      from public.van_checks c where c.plan_shift_id = ps.id
    ),
    'photos', coalesce(
      (select jsonb_build_object('needed', c.with_photos, 'reason', c.photos_reason)
       from public.van_checks c where c.plan_shift_id = ps.id),
      (select jsonb_build_object('needed', x.reason is not null, 'reason', x.reason)
       from (select private.van_photos_reason(ps, ps.vehicle_id) as reason) x)
    ),
    'clock', (
      select jsonb_build_object(
        'in', k.clock_in_at,
        'out', k.clock_out_at,
        'break_minutes', k.break_minutes,
        'auto', k.auto_out,
        'auto_at', case when k.clock_out_at is null then private.auto_clock_out_at(ps, k.clock_in_at) end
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
  left join public.vehicles v on v.id = ps.vehicle_id
  where dp.id = ps.depot_id
$$;

-- Same as in 20261209110000_auto_clock_out, plus: a shift that asks for a
-- timecard is not clocked out before it is sent.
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
  if pause >= extract(epoch from out_at - k.clock_in_at) / 60 then
    if not auto then
      raise exception 'The break is longer than the shift.' using errcode = '22023';
    end if;
    pause := private.usual_break(out_at - k.clock_in_at);
  end if;
  update public.shift_clocks s
  set clock_out_at = out_at, break_minutes = pause, auto_out = auto
  where s.plan_shift_id = ps.id
  returning * into k;
  return jsonb_build_object('in', k.clock_in_at, 'out', k.clock_out_at, 'break_minutes', k.break_minutes, 'auto', k.auto_out);
end;
$$;

commit;
