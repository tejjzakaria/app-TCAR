-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- The van check only starts from the QR sticker on the windshield.
--
-- Until now a driver could also read the number plate with the camera or type
-- it in, and the sticker held just the plate, so any QR code with a plate on it
-- passed. Now:
--
--   * every van has its own code (vehicles.qr_code, made here at random). The
--     sticker Fleet prints holds "TEAMCARGO:<plate>:<code>" (see vanQrText in
--     lib/van-check.ts), so only a sticker from Fleet starts a check;
--   * driver_van_check_scan(shift, code) takes what the app read from the QR
--     code. A code that is not a Team Cargo sticker, or not of a van in Fleet,
--     is refused and no check starts;
--   * driver_van_check_start(shift, plate, method), the old way in, refuses
--     "plate" and "typed". It stays for an app that has not updated yet.
--
-- The old stickers (just the plate, "V-482-TK") keep working for a van until
-- its new sticker is scanned for the first time (vehicles.qr_scanned_at), so
-- the vans can be given their new stickers one by one.
--
-- Earlier checks with method "plate" or "typed" stay as they are: the check on
-- van_checks.method is unchanged.

begin;

-- ── Each van's code ──────────────────────────────────────────────────────

-- Twelve random hex digits (48 bits) in capitals, from the random part of a UUID.
create function private.new_van_qr_code()
returns text
language sql
volatile
set search_path = ''
as $$ select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)) $$;
revoke all on function private.new_van_qr_code() from public, anon;
grant execute on function private.new_van_qr_code() to authenticated, service_role;

-- A volatile default: every existing van gets a code of its own.
alter table public.vehicles
  add column qr_code text not null default private.new_van_qr_code()
    constraint vehicles_qr_code_key unique
    constraint vehicles_qr_code_format check (qr_code ~ '^[0-9A-Z]{8,16}$'),
  add column qr_scanned_at timestamptz;

comment on column public.vehicles.qr_code is
  'The code in the van''s windshield QR sticker ("TEAMCARGO:<plate>:<code>"). Only a sticker with it starts a van check.';
comment on column public.vehicles.qr_scanned_at is
  'When a driver first scanned the sticker with qr_code. Until then the old sticker (just the plate) is still accepted.';

-- ── The driver side ──────────────────────────────────────────────────────

-- Starts (or restarts) the van check from the QR code the driver scanned. A
-- code that is not of a van in Fleet is refused; a different van than planned
-- is allowed and flagged for the office. Scanning another van starts the
-- photos again.
create function public.driver_van_check_scan(shift uuid, code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ps public.plan_shifts := private.my_workable_shift(shift);
  raw text := upper(btrim(coalesce(code, '')));
  parts text[];
  legacy text;
  van public.vehicles;
  check_id uuid;
begin
  if exists (select 1 from public.shift_clocks k where k.plan_shift_id = ps.id) then
    raise exception 'Already clocked in.' using errcode = '55000';
  end if;

  parts := regexp_match(raw, '^TEAMCARGO:([A-Z0-9-]{4,12}):([0-9A-Z]{8,16})$');
  if parts is not null then
    -- A sticker from Fleet: the van with this code, and the plate on it must be its plate.
    select * into van from public.vehicles v where v.qr_code = parts[2];
    if van.id is null or van.plate is distinct from replace(parts[1], '-', '') then
      raise exception 'This QR code does not belong to a van.' using errcode = 'P0002';
    end if;
  else
    -- An old sticker: just the plate, as Fleet printed it before.
    legacy := replace(replace(raw, '-', ''), ' ', '');
    if raw !~ '^[A-Z0-9 -]{4,12}$' or legacy !~ '^[A-Z0-9]{4,10}$' or legacy !~ '[A-Z]' or legacy !~ '[0-9]' then
      raise exception 'Not a van QR code.' using errcode = '22023';
    end if;
    select * into van from public.vehicles v where v.plate = legacy;
    if van.id is null then
      raise exception 'This QR code does not belong to a van.' using errcode = 'P0002';
    end if;
    if van.qr_scanned_at is not null then
      raise exception 'This is an old sticker.' using errcode = 'P0002';
    end if;
  end if;

  if van.status in ('Returned', 'Sold') then
    raise exception 'This van is no longer in use.' using errcode = 'P0002';
  end if;

  -- The new sticker is on the van: from now on only it is accepted.
  if parts is not null and van.qr_scanned_at is null then
    update public.vehicles v set qr_scanned_at = now() where v.id = van.id;
  end if;

  insert into public.van_checks as c (plan_shift_id, driver_id, day, vehicle_id, plate, method, planned_vehicle_id, matched)
  values (ps.id, ps.driver_id, ps.day, van.id, van.plate, 'qr', ps.vehicle_id, ps.vehicle_id is not distinct from van.id or ps.vehicle_id is null)
  on conflict (plan_shift_id) do update set
    vehicle_id = excluded.vehicle_id,
    plate = excluded.plate,
    method = excluded.method,
    planned_vehicle_id = excluded.planned_vehicle_id,
    matched = excluded.matched,
    photos = case when c.vehicle_id is distinct from excluded.vehicle_id then '{}'::jsonb else c.photos end,
    damage = case when c.vehicle_id is distinct from excluded.vehicle_id then null else c.damage end,
    damage_note = case when c.vehicle_id is distinct from excluded.vehicle_id then null else c.damage_note end,
    completed_at = case when c.vehicle_id is distinct from excluded.vehicle_id then null else c.completed_at end,
    started_at = case when c.vehicle_id is distinct from excluded.vehicle_id then now() else c.started_at end
  returning c.id into check_id;

  return jsonb_build_object(
    'id', check_id,
    'plate', van.plate,
    'make', concat_ws(' ', van.make, van.model),
    'matched', ps.vehicle_id is not distinct from van.id or ps.vehicle_id is null,
    'planned', (select v.plate from public.vehicles v where v.id = ps.vehicle_id),
    'off_road', van.status = 'Off road'
  );
end;
$$;

-- The old way in. Only "qr" is left, and then the plate it sends is treated as
-- an old sticker.
create or replace function public.driver_van_check_start(shift uuid, plate text, method text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if driver_van_check_start.method is distinct from 'qr' then
    raise exception 'Scan the QR code on the van.' using errcode = '22023';
  end if;
  return public.driver_van_check_scan(shift, plate);
end;
$$;

revoke all on function public.driver_van_check_scan(uuid, text) from public, anon;
grant execute on function public.driver_van_check_scan(uuid, text) to authenticated, service_role;

commit;
