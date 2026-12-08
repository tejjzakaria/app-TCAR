-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- A driver may only check, and clock in on, the van planned for their shift.
--
-- Until now a different van than planned was allowed and only flagged for the
-- office. Now:
--
--   * driver_van_check_scan refuses the QR code of any other van than the one
--     on the plan ("This is not the van planned for you."). The office changes
--     the van on the Planning page when the driver has to take another one;
--     the driver then scans that van.
--   * driver_clock_in refuses when the checked van is no longer the planned
--     one (the office changed the plan after the check), so the driver scans
--     the new van first.
--
-- A shift without a planned van still takes any van in Fleet, as before, and
-- the office sees which one. Earlier checks stay as they are.

begin;

-- Same as in 20261209030000_van_qr_codes, plus the planned-van rule.
create or replace function public.driver_van_check_scan(shift uuid, code text)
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

  -- Only the van on the plan. Another one is refused; the office changes the
  -- plan when the driver has to take another van. The scanned plate goes in
  -- the detail and the planned one in the hint, for the app's message.
  if ps.vehicle_id is not null and van.id is distinct from ps.vehicle_id then
    raise exception 'This is not the van planned for you.' using
      errcode = 'P0001',
      detail = van.plate,
      hint = coalesce((select v.plate from public.vehicles v where v.id = ps.vehicle_id), '');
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

-- Same as in 20261206180000_driver_van_check, plus: the checked van must still
-- be the planned one.
create or replace function public.driver_clock_in(shift uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  ps public.plan_shifts := private.my_workable_shift(shift);
  c public.van_checks;
  clocked timestamptz;
begin
  select * into c from public.van_checks v where v.plan_shift_id = ps.id;
  if c.id is null or c.completed_at is null then
    raise exception 'Check the van first.' using errcode = '55000';
  end if;
  if ps.vehicle_id is not null and c.vehicle_id is distinct from ps.vehicle_id then
    raise exception 'The planned van changed. Scan the new van.' using
      errcode = '55000',
      hint = coalesce((select v.plate from public.vehicles v where v.id = ps.vehicle_id), '');
  end if;
  insert into public.shift_clocks (plan_shift_id, driver_id, van_check_id)
  values (ps.id, ps.driver_id, c.id)
  on conflict (plan_shift_id) do nothing
  returning clock_in_at into clocked;
  if clocked is null then
    raise exception 'Already clocked in.' using errcode = '55000';
  end if;
  return clocked;
end;
$$;

commit;
