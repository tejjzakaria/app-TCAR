-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- A rule per step of the van check (decided 2026-12-09).
--
-- The van check has three steps: the QR scan, the six photos and the damage
-- question. Each of them, and each photo on its own, now has its own rule
-- (the same kinds as in 20261209120000_van_check_rule):
--
--   items: qr, front, back, left, right, interior, dashboard, damage
--
--   * company_settings.van_check_rules: { "<item>": <rule>, … } for everyone,
--     all eight items (Settings → Van check). It starts from the photo rule
--     of 20261209120000 (van_check_rule) for the six photos and the damage
--     question, and every shift for the QR scan, so nothing changes until
--     the office changes it.
--   * drivers.van_check_rules: a driver's own rules for some items (the rest
--     follow the company's); null: all the company's. Starts from the
--     driver's photo rule (van_check_rule) where they had one.
--   * drivers.van_check_requested_at + van_check_asked: the office asked for
--     these items at the driver's next check (null list: all eight). Done per
--     item once a finished check with that item comes after it.
--
-- An item is asked when its rule says so, as before with the photos: every
-- shift; on the chosen weekdays (the first shift since the last of them);
-- every N days; when the van is another one than at the last check with the
-- item ("van_changed"); never. The first check with an item, and an item the
-- office asked for, are always asked, also with "never".
--
-- A shift without a planned van always asks for the QR scan (reason
-- "no_van"): only the scan says which van the driver takes.
--
-- When the QR scan is not asked, the app starts the check for the planned van
-- with driver_van_check_begin(shift) (method "planned"). When nothing at all
-- is asked, driver_clock_in makes that check by itself, finished at once.
--
-- van_checks.items is what a check asked (and so, once completed_at is set,
-- what was done); van_checks.reasons says why, per item. Earlier checks get
-- their items from what they hold. with_photos and photos_reason stay filled
-- (a photo or the damage question asked) for the app version before this.
--
-- van_check_rule (company and driver) is no longer read; it stays for the
-- app version before this one and can be dropped later.

begin;

-- ── The items and their rules ────────────────────────────────────────────

create function private.van_check_items()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['qr', 'front', 'back', 'left', 'right', 'interior', 'dashboard', 'damage'] $$;
revoke all on function private.van_check_items() from public, anon;
grant execute on function private.van_check_items() to authenticated, service_role;

-- A rules object: only known items, each a valid rule (20261209120000);
-- `complete`: all eight items, else at least one.
create function private.valid_van_check_rules(r jsonb, complete boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when r is null or jsonb_typeof(r) <> 'object' then false
    when exists (
      select 1 from jsonb_each(r) e
      where not (e.key = any (private.van_check_items())) or not private.valid_van_check_rule(e.value)
    ) then false
    when complete then not exists (select 1 from unnest(private.van_check_items()) i where not (r ? i))
    else exists (select 1 from jsonb_object_keys(r))
  end
$$;
revoke all on function private.valid_van_check_rules(jsonb, boolean) from public, anon;
grant execute on function private.valid_van_check_rules(jsonb, boolean) to authenticated, service_role;

-- All eight items from one photo rule: the six photos and the damage question
-- follow it, the QR scan its own (every shift unless given).
create function private.van_check_rules_from(photos jsonb, qr jsonb default '{"mode": "every_shift"}'::jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('qr', qr)
    || (select jsonb_object_agg(i, photos) from unnest(array['front', 'back', 'left', 'right', 'interior', 'dashboard', 'damage']) i)
$$;
revoke all on function private.van_check_rules_from(jsonb, jsonb) from public, anon;
grant execute on function private.van_check_rules_from(jsonb, jsonb) to authenticated, service_role;

alter table public.company_settings
  add column van_check_rules jsonb not null
    default private.van_check_rules_from('{"mode": "weekdays", "weekdays": [1], "on_van_change": true}'::jsonb)
    check (private.valid_van_check_rules(van_check_rules, true));
update public.company_settings set van_check_rules = private.van_check_rules_from(van_check_rule);
comment on column public.company_settings.van_check_rules is
  'When the driver app asks for each step of the van check: { qr, front, back, left, right, interior, dashboard, damage: rule }. See migration 20261209160000_van_check_steps.';
comment on column public.company_settings.van_check_rule is
  'Replaced by van_check_rules (migration 20261209160000); no longer read.';

alter table public.drivers
  add column van_check_rules jsonb check (van_check_rules is null or private.valid_van_check_rules(van_check_rules, false)),
  add column van_check_asked text[] check (
    van_check_asked is null or (cardinality(van_check_asked) > 0 and van_check_asked <@ private.van_check_items())
  );
update public.drivers d
set van_check_rules = private.van_check_rules_from(d.van_check_rule) - 'qr'
where d.van_check_rule is not null;
comment on column public.drivers.van_check_rules is
  'This driver''s own rules for some van check items; the other items follow company_settings.van_check_rules. Null: all the company''s.';
comment on column public.drivers.van_check_asked is
  'The van check items the office asked for at the next check (with van_check_requested_at); null: all of them.';
comment on column public.drivers.van_check_rule is
  'Replaced by van_check_rules (migration 20261209160000); no longer read.';

-- ── What a check asked ───────────────────────────────────────────────────

alter table public.van_checks drop constraint van_checks_method_check;
alter table public.van_checks add constraint van_checks_method_check check (method in ('plate', 'qr', 'typed', 'planned'));

alter table public.van_checks
  add column items text[],
  add column reasons jsonb not null default '{}'::jsonb check (jsonb_typeof(reasons) = 'object');

-- Earlier checks: the van was found (scan, plate or typed), the photos they
-- hold, and the damage question when it was answered.
update public.van_checks c
set items = array['qr']
  || array(select k from unnest(private.van_photo_kinds()) k where c.photos ? k)
  || case when c.damage is not null then array['damage'] else '{}'::text[] end;

alter table public.van_checks
  alter column items set default '{}',
  alter column items set not null,
  add constraint van_checks_items_check check (items <@ private.van_check_items());

comment on column public.van_checks.method is
  'How the van was found: qr (the sticker), planned (no scan asked: the planned van), or plate/typed (earlier checks).';
comment on column public.van_checks.items is
  'The steps this check asked: qr, the photo kinds, damage. Done when completed_at is set.';
comment on column public.van_checks.reasons is
  'Why each item was asked: every_shift, first, asked, van_changed, schedule, or no_van (QR without a planned van).';

-- The last finished check with an item, per driver.
create index van_checks_driver_done on public.van_checks (driver_id, completed_at desc) where completed_at is not null;

-- The rules that count for a driver: the company's, with the driver's own on top.
create function private.van_check_rules(driver uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
      (select c.van_check_rules from public.company_settings c where c.id = 1),
      private.van_check_rules_from('{"mode": "weekdays", "weekdays": [1], "on_van_change": true}'::jsonb)
    )
    || coalesce((select d.van_check_rules from public.drivers d where d.id = driver), '{}'::jsonb)
$$;
revoke all on function private.van_check_rules(uuid) from public, anon, authenticated;

-- What the van check of this shift asks: { "<item>": "<reason>" } for each
-- item asked. van: the van they scanned, or before the scan the planned one
-- (null when not known). The shift's own check does not count.
create function private.van_check_plan(ps public.plan_shifts, van uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rules jsonb := private.van_check_rules(ps.driver_id);
  asked_at timestamptz;
  asked text[];
  item text;
  r jsonb;
  kind text;
  prev public.van_checks;
  since date;
  reason text;
  plan jsonb := '{}'::jsonb;
begin
  select d.van_check_requested_at, d.van_check_asked into asked_at, asked from public.drivers d where d.id = ps.driver_id;

  foreach item in array private.van_check_items() loop
    r := rules -> item;
    kind := r ->> 'mode';
    reason := null;
    if kind = 'every_shift' then
      reason := 'every_shift';
    else
      select * into prev from public.van_checks c
      where c.driver_id = ps.driver_id and c.completed_at is not null and c.plan_shift_id <> ps.id and item = any (c.items)
      order by c.completed_at desc
      limit 1;

      if asked_at is not null and (asked is null or item = any (asked)) and (prev.id is null or prev.completed_at < asked_at) then
        reason := 'asked';
      elsif kind = 'never' then
        reason := null;
      elsif prev.id is null then
        reason := 'first';
      elsif coalesce((r ->> 'on_van_change')::boolean, false) and van is not null and prev.vehicle_id is distinct from van then
        reason := 'van_changed';
      elsif kind = 'weekdays' then
        -- The last of the chosen weekdays on or before the shift's day.
        select max(ps.day - ((extract(isodow from ps.day)::int - w::int + 7) % 7)) into since
        from jsonb_array_elements_text(r -> 'weekdays') w;
        if prev.day < since then
          reason := 'schedule';
        end if;
      elsif kind = 'every_days' then
        if ps.day - prev.day >= (r ->> 'days')::int then
          reason := 'schedule';
        end if;
      end if;
    end if;
    if reason is not null then
      plan := plan || jsonb_build_object(item, reason);
    end if;
  end loop;

  -- Without a planned van only the scan says which van it is.
  if ps.vehicle_id is null and not (plan ? 'qr') then
    plan := plan || jsonb_build_object('qr', 'no_van');
  end if;
  return plan;
end;
$$;
revoke all on function private.van_check_plan(public.plan_shifts, uuid) from public, anon, authenticated;

-- The first photo or damage reason of a plan, for with_photos/photos_reason.
create function private.van_plan_photos_reason(plan jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select plan ->> u.k
  from unnest(array['front', 'back', 'left', 'right', 'interior', 'dashboard', 'damage']) with ordinality u(k, n)
  where plan ? u.k
  order by u.n
  limit 1
$$;
revoke all on function private.van_plan_photos_reason(jsonb) from public, anon, authenticated;

-- Makes (or updates) the shift's check for this van: by the QR scan (how
-- 'qr') or for the planned van without a scan ('planned'). Another van than
-- the check had starts it again; the same van keeps what was done and adds
-- what is asked now (e.g. the office asked meanwhile).
create function private.van_check_put(ps public.plan_shifts, van public.vehicles, how text)
returns public.van_checks
language plpgsql
security definer
set search_path = ''
as $$
declare
  plan jsonb := private.van_check_plan(ps, van.id);
  asked text[];
  why text;
  chk public.van_checks;
begin
  asked := array(select i from unnest(private.van_check_items()) i where plan ? i or (i = 'qr' and how = 'qr'));
  if how <> 'qr' then
    asked := array_remove(asked, 'qr');
    plan := plan - 'qr';
  end if;
  why := private.van_plan_photos_reason(plan);

  insert into public.van_checks as c (plan_shift_id, driver_id, day, vehicle_id, plate, method, planned_vehicle_id, matched,
                                      items, reasons, with_photos, photos_reason, completed_at)
  values (ps.id, ps.driver_id, ps.day, van.id, van.plate, how, ps.vehicle_id, ps.vehicle_id is not distinct from van.id or ps.vehicle_id is null,
          asked, plan, why is not null, why, case when asked <@ array['qr'] then now() end)
  on conflict (plan_shift_id) do update set
    vehicle_id = excluded.vehicle_id,
    plate = excluded.plate,
    method = case when c.vehicle_id is distinct from excluded.vehicle_id or excluded.method = 'qr' then excluded.method else c.method end,
    planned_vehicle_id = excluded.planned_vehicle_id,
    matched = excluded.matched,
    items = case when c.vehicle_id is distinct from excluded.vehicle_id then excluded.items
                 else array(select i from unnest(private.van_check_items()) i where i = any (c.items || excluded.items)) end,
    reasons = case when c.vehicle_id is distinct from excluded.vehicle_id then excluded.reasons else excluded.reasons || c.reasons end,
    with_photos = case when c.vehicle_id is distinct from excluded.vehicle_id then excluded.with_photos
                       else c.with_photos or excluded.with_photos end,
    photos_reason = case when c.vehicle_id is distinct from excluded.vehicle_id then excluded.photos_reason
                         else coalesce(c.photos_reason, excluded.photos_reason) end,
    photos = case when c.vehicle_id is distinct from excluded.vehicle_id then '{}'::jsonb else c.photos end,
    damage = case when c.vehicle_id is distinct from excluded.vehicle_id then null else c.damage end,
    damage_note = case when c.vehicle_id is distinct from excluded.vehicle_id then null else c.damage_note end,
    completed_at = case
      when c.vehicle_id is distinct from excluded.vehicle_id then excluded.completed_at
      when exists (select 1 from unnest(excluded.items) i where i <> 'qr' and not (i = any (c.items))) then null
      else c.completed_at
    end,
    started_at = case when c.vehicle_id is distinct from excluded.vehicle_id then now() else c.started_at end
  returning c.* into chk;
  return chk;
end;
$$;
revoke all on function private.van_check_put(public.plan_shifts, public.vehicles, text) from public, anon, authenticated;

-- What the app gets back after the scan or the start without it.
create function private.van_check_result(chk public.van_checks)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', chk.id,
    'plate', chk.plate,
    'make', (select concat_ws(' ', v.make, v.model) from public.vehicles v where v.id = chk.vehicle_id),
    'method', chk.method,
    'matched', chk.matched,
    'planned', (select v.plate from public.vehicles v where v.id = chk.planned_vehicle_id),
    'off_road', coalesce((select v.status = 'Off road' from public.vehicles v where v.id = chk.vehicle_id), false),
    'with_photos', chk.with_photos,
    'photos_reason', chk.photos_reason,
    'completed_at', chk.completed_at,
    'items', to_jsonb(chk.items),
    'reasons', chk.reasons,
    'photos', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(chk.photos) k)
  )
$$;
revoke all on function private.van_check_result(public.van_checks) from public, anon, authenticated;

-- ── The driver app ───────────────────────────────────────────────────────

-- Same as in 20261209120000_van_check_rule, except: the rules per item decide
-- what the check asks (private.van_check_put), and the answer has them.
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

  chk := private.van_check_put(ps, van, 'qr');
  return private.van_check_result(chk);
end;
$$;

-- Starts the check for the planned van when the QR scan is not asked today.
-- Refused when it is (or no van is planned): the driver scans instead. A
-- check for the planned van that is already there comes back as it is.
create function public.driver_van_check_begin(shift uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ps public.plan_shifts := private.my_workable_shift(shift);
  van public.vehicles;
  chk public.van_checks;
begin
  if exists (select 1 from public.shift_clocks k where k.plan_shift_id = ps.id) then
    raise exception 'Already clocked in.' using errcode = '55000';
  end if;
  select * into van from public.vehicles v where v.id = ps.vehicle_id;
  if van.id is null then
    raise exception 'Scan the QR code in the van.' using errcode = '22023';
  end if;
  select * into chk from public.van_checks c where c.plan_shift_id = ps.id;
  if chk.id is not null and chk.vehicle_id is not distinct from van.id then
    return private.van_check_result(chk);
  end if;
  if private.van_check_plan(ps, van.id) ? 'qr' then
    raise exception 'Scan the QR code in the van.' using errcode = '22023';
  end if;
  chk := private.van_check_put(ps, van, 'planned');
  return private.van_check_result(chk);
end;
$$;
revoke all on function public.driver_van_check_begin(uuid) from public, anon;
grant execute on function public.driver_van_check_begin(uuid) to authenticated;

-- Same as in 20261206180000_driver_van_check, except: only the photos and the
-- damage question this check asked.
create or replace function public.driver_van_check_finish(check_id uuid, damage boolean, note text default null)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.van_checks := private.my_open_check(check_id);
  done timestamptz;
begin
  if 'damage' = any (c.items) and damage is null then
    raise exception 'Say whether there is new damage.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(private.van_photo_kinds()) k where k = any (c.items) and not (c.photos ? k)) then
    raise exception 'Take all the photos first.' using errcode = '22023';
  end if;
  if damage and nullif(btrim(coalesce(note, '')), '') is null then
    raise exception 'Describe the damage.' using errcode = '22023';
  end if;
  update public.van_checks v
  set damage = driver_van_check_finish.damage,
      damage_note = case when driver_van_check_finish.damage then left(btrim(note), 1000) end,
      completed_at = now()
  where v.id = c.id
  returning v.completed_at into done;
  return done;
end;
$$;

-- Same as in 20261209050000_van_check_planned_van, plus: when the van check
-- asks nothing today, clocking in makes the check for the planned van
-- itself. A check without the scan for a van that is no longer planned is
-- made again for the planned one.
create or replace function public.driver_clock_in(shift uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  ps public.plan_shifts := private.my_workable_shift(shift);
  c public.van_checks;
  van public.vehicles;
  clocked timestamptz;
begin
  select * into c from public.van_checks v where v.plan_shift_id = ps.id;
  if ps.vehicle_id is not null and (c.id is null or (c.method = 'planned' and c.vehicle_id is distinct from ps.vehicle_id)) then
    select * into van from public.vehicles v where v.id = ps.vehicle_id;
    if not (private.van_check_plan(ps, van.id) ? 'qr') then
      c := private.van_check_put(ps, van, 'planned');
    end if;
  end if;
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

-- Same as in 20261209150000_fedex_timecard, plus "plan": what the van check
-- asks, { "<item>": "<reason>" } (the check's items once it is there, else
-- the rules for the planned van), and in the check its items and reasons.
-- "photos" stays for the app version before this one.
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
  cross join plan pl
  left join public.vehicles v on v.id = ps.vehicle_id
  where dp.id = ps.depot_id
$$;

-- No longer used: the rules per item replace them.
drop function private.van_photos_reason(public.plan_shifts, uuid);
drop function private.van_check_rule(uuid);

commit;
