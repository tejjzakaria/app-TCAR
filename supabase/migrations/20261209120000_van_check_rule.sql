-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- When the driver app asks for the six van photos (decided 2026-12-09).
--
-- The QR scan stays on every shift: it shows the driver is in the planned van
-- and tells us which van they drive. The six photos and the damage question
-- are only asked when the van check rule says so:
--
--   * company_settings.van_check_rule: the rule for everyone (Settings → Van
--     check). By default: weekly on Monday, and whenever the driver's van is
--     another one than at their last check with photos.
--   * drivers.van_check_rule: a driver's own rule instead (null: the company's).
--   * drivers.van_check_requested_at: the office asked for photos at this
--     driver's next check (driver page). Done once a check with photos is
--     finished after it; it needs no clearing.
--
-- A rule is a small object:
--   { "mode": "weekdays", "weekdays": [1], "on_van_change": true }   (ISO days, 1 = Monday)
--   { "mode": "every_days", "days": 3, "on_van_change": true }
--   { "mode": "every_shift" }
--   { "mode": "never" }
-- Weekly: photos when the driver has no check with photos since the last of
-- those days. So a driver who is off on Monday takes them on their first
-- shift after it. Every N days: when the last check with photos is N or more
-- days ago. A driver's first check is always with photos, and so is a check
-- the office asked for, also with "never".
--
-- van_checks.with_photos says whether a check has the photos. A check without
-- them is finished by the scan itself (completed_at), so clocking in works as
-- before. van_checks.photos_reason says why the photos were asked. Earlier
-- checks all had photos.
--
-- The voorman's van board shows the last check with photos.

begin;

-- ── The rule ─────────────────────────────────────────────────────────────

create function private.valid_van_check_rule(r jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when r is null or jsonb_typeof(r) <> 'object' then false
    when coalesce(jsonb_typeof(r -> 'on_van_change'), 'boolean') <> 'boolean' then false
    when r ->> 'mode' in ('every_shift', 'never') then true
    when r ->> 'mode' = 'weekdays' then
      case when jsonb_typeof(r -> 'weekdays') = 'array' then
        jsonb_array_length(r -> 'weekdays') between 1 and 7
        and not exists (select 1 from jsonb_array_elements(r -> 'weekdays') w where w::text !~ '^[1-7]$')
      else false end
    when r ->> 'mode' = 'every_days' then
      case when jsonb_typeof(r -> 'days') = 'number' and (r ->> 'days') ~ '^[0-9]{1,2}$' then
        (r ->> 'days')::int between 1 and 60
      else false end
    else false
  end
$$;
revoke all on function private.valid_van_check_rule(jsonb) from public, anon;
grant execute on function private.valid_van_check_rule(jsonb) to authenticated, service_role;

alter table public.company_settings
  add column van_check_rule jsonb not null
    default '{"mode": "weekdays", "weekdays": [1], "on_van_change": true}'::jsonb
    check (private.valid_van_check_rule(van_check_rule));
comment on column public.company_settings.van_check_rule is
  'When the driver app asks for the six van photos (the QR scan is every shift). See migration 20261209120000_van_check_rule.';

alter table public.drivers
  add column van_check_rule jsonb check (van_check_rule is null or private.valid_van_check_rule(van_check_rule)),
  add column van_check_requested_at timestamptz;
comment on column public.drivers.van_check_rule is
  'This driver''s own van photo rule; null: the company''s (company_settings.van_check_rule).';
comment on column public.drivers.van_check_requested_at is
  'The office asked for van photos at this driver''s next check. Done once a check with photos is finished after it.';

alter table public.van_checks
  add column with_photos boolean not null default true,
  add column photos_reason text check (photos_reason in ('every_shift', 'first', 'asked', 'van_changed', 'schedule'));
comment on column public.van_checks.with_photos is
  'The driver took the six photos (and answered the damage question). False: the QR scan was enough that day; completed_at is the scan.';
comment on column public.van_checks.photos_reason is
  'Why the photos were asked: every_shift, first (first check), asked (by the office), van_changed or schedule (the weekly day or every N days).';

-- The rule that counts for a driver: their own, else the company's.
create function private.van_check_rule(driver uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select d.van_check_rule from public.drivers d where d.id = driver),
    (select c.van_check_rule from public.company_settings c where c.id = 1),
    '{"mode": "weekdays", "weekdays": [1], "on_van_change": true}'::jsonb
  )
$$;
revoke all on function private.van_check_rule(uuid) from public, anon, authenticated;

-- Why the driver takes the six photos on this shift, or null when the QR scan
-- is enough. van: the van they scanned, or before the scan the planned one
-- (null when not known yet). The shift's own check does not count.
create function private.van_photos_reason(ps public.plan_shifts, van uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r jsonb := private.van_check_rule(ps.driver_id);
  kind text := r ->> 'mode';
  prev public.van_checks;
  asked timestamptz;
  since date;
begin
  if kind = 'every_shift' then
    return 'every_shift';
  end if;

  select * into prev from public.van_checks c
  where c.driver_id = ps.driver_id and c.with_photos and c.completed_at is not null and c.plan_shift_id <> ps.id
  order by c.completed_at desc
  limit 1;

  select d.van_check_requested_at into asked from public.drivers d where d.id = ps.driver_id;
  if asked is not null and (prev.id is null or prev.completed_at < asked) then
    return 'asked';
  end if;
  if kind = 'never' then
    return null;
  end if;
  if prev.id is null then
    return 'first';
  end if;
  if coalesce((r ->> 'on_van_change')::boolean, false) and van is not null and prev.vehicle_id is distinct from van then
    return 'van_changed';
  end if;

  if kind = 'weekdays' then
    -- The last of the chosen weekdays on or before the shift's day.
    select max(ps.day - ((extract(isodow from ps.day)::int - w::int + 7) % 7)) into since
    from jsonb_array_elements_text(r -> 'weekdays') w;
    if prev.day < since then
      return 'schedule';
    end if;
  elsif kind = 'every_days' then
    if ps.day - prev.day >= (r ->> 'days')::int then
      return 'schedule';
    end if;
  end if;
  return null;
end;
$$;
revoke all on function private.van_photos_reason(public.plan_shifts, uuid) from public, anon, authenticated;

-- ── The driver app ───────────────────────────────────────────────────────

-- Same as in 20261209050000_van_check_planned_van, plus: the rule decides
-- whether this check needs the photos. Without, the scan finishes the check.
-- Scanning the same van again keeps its photos, and asks for them when the
-- rule now does (e.g. the office asked meanwhile).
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
  reason text;
  chk public.van_checks;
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

  reason := private.van_photos_reason(ps, van.id);

  insert into public.van_checks as c (plan_shift_id, driver_id, day, vehicle_id, plate, method, planned_vehicle_id, matched,
                                      with_photos, photos_reason, completed_at)
  values (ps.id, ps.driver_id, ps.day, van.id, van.plate, 'qr', ps.vehicle_id, ps.vehicle_id is not distinct from van.id or ps.vehicle_id is null,
          reason is not null, reason, case when reason is null then now() end)
  on conflict (plan_shift_id) do update set
    vehicle_id = excluded.vehicle_id,
    plate = excluded.plate,
    method = excluded.method,
    planned_vehicle_id = excluded.planned_vehicle_id,
    matched = excluded.matched,
    -- Another van: a new check, by the rule. The same van: photos already
    -- asked stay asked, and are asked now when the rule says so.
    with_photos = case when c.vehicle_id is distinct from excluded.vehicle_id then excluded.with_photos
                       else c.with_photos or excluded.with_photos end,
    photos_reason = case when c.vehicle_id is distinct from excluded.vehicle_id then excluded.photos_reason
                         when c.with_photos then c.photos_reason
                         else excluded.photos_reason end,
    photos = case when c.vehicle_id is distinct from excluded.vehicle_id then '{}'::jsonb else c.photos end,
    damage = case when c.vehicle_id is distinct from excluded.vehicle_id then null else c.damage end,
    damage_note = case when c.vehicle_id is distinct from excluded.vehicle_id then null else c.damage_note end,
    completed_at = case when c.vehicle_id is distinct from excluded.vehicle_id then excluded.completed_at
                        when not c.with_photos and excluded.with_photos then null
                        else c.completed_at end,
    started_at = case when c.vehicle_id is distinct from excluded.vehicle_id then now() else c.started_at end
  returning c.* into chk;

  return jsonb_build_object(
    'id', chk.id,
    'plate', van.plate,
    'make', concat_ws(' ', van.make, van.model),
    'matched', chk.matched,
    'planned', (select v.plate from public.vehicles v where v.id = ps.vehicle_id),
    'off_road', van.status = 'Off road',
    'with_photos', chk.with_photos,
    'photos_reason', chk.photos_reason,
    'completed_at', chk.completed_at
  );
end;
$$;

-- Same as in 20261209110000_auto_clock_out, plus: whether the check has (or
-- needs) the photos, and why. Before the scan, "photos" is what the rule says
-- for the planned van; the scan decides.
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
    )
  )
  from public.depots dp
  join public.partners p on p.id = dp.partner_id
  left join public.vehicles v on v.id = ps.vehicle_id
  where dp.id = ps.depot_id
$$;

-- ── The voorman's vans ───────────────────────────────────────────────────

-- Same as in 20261209080000_voorman_phase2, except: the last check is the
-- last one with photos.
create or replace function public.voorman_depot_vans(day date)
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
          where c.vehicle_id = v.id and c.with_photos and c.completed_at is not null and ps.depot_id = any (depots)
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

commit;
