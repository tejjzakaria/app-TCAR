-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- A driver switches van by scanning it (decided 2026-12-10).
--
-- Before clock-in, a driver who scans another van than the planned one is
-- asked whether to switch. Confirmed, the switch is final at once:
--
--   - the shift's van becomes the scanned one (and so do the driver's later
--     shifts that day that had the same planned van and no clock yet);
--   - the van check of the new van asks every photo and the damage
--     question, whatever Settings → Van check says (reason "switched");
--   - the check keeps the van that was planned (planned_vehicle_id, matched
--     false), so the office gets the "not the planned van" alert in the bell
--     and in Fleet → Van checks; Planning shows the new van, and warns when
--     another driver has it that day (vanTwice);
--   - the team leaders of the depot get a push (alert "vans", which they can
--     turn off like the others).
--
-- A van that is off the road can't be switched to. Scanning the planned van
-- again switches back. After clock-in the van stays (only the office or a
-- team leader changes it then); when they change the van, the switch marks
-- are cleared.
--
--   plan_shifts.van_switched_from   the van that was planned before the driver switched
--   plan_shifts.van_switched_at     when the driver switched
--   driver_van_check_scan(shift, code, switch_van default false)
--
-- Needs 20261209160000_van_check_steps and 20261209090000_voorman_alerts first.
-- The app version before this one calls driver_van_check_scan(shift, code)
-- and is still refused for another van, as before.

begin;

-- ── The switch on the shift ──────────────────────────────────────────────

alter table public.plan_shifts
  add column van_switched_from uuid references public.vehicles (id) on delete set null,
  add column van_switched_at timestamptz;
comment on column public.plan_shifts.van_switched_from is 'The van planned before the driver switched to another by scanning it (null: not switched).';
comment on column public.plan_shifts.van_switched_at is 'When the driver switched van by scanning it (null: not switched).';

-- The office or a team leader changing the van ends the driver's switch.
create function private.plan_shift_van_set()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.vehicle_id is distinct from old.vehicle_id and coalesce(current_setting('tc.van_switch', true), '') <> 'on' then
    new.van_switched_from := null;
    new.van_switched_at := null;
  end if;
  return new;
end;
$$;
revoke all on function private.plan_shift_van_set() from public, anon, authenticated;

create trigger van_set before update of vehicle_id on public.plan_shifts
  for each row execute function private.plan_shift_van_set();

-- ── Team leader alert and push ───────────────────────────────────────────

alter table public.driver_roles drop constraint driver_roles_alerts_off_check;
alter table public.driver_roles add constraint driver_roles_alerts_off_check
  check (alerts_off <@ array['sick', 'late', 'damage', 'requests', 'weekly', 'vans']::text[]);
comment on column public.driver_roles.alerts_off is 'The voorman alerts this team leader turned off in the app: sick, late, damage, requests, weekly, vans.';

alter table public.push_queue drop constraint push_queue_kind_check;
alter table public.push_queue add constraint push_queue_kind_check check (kind in (
  'reminder_evening', 'reminder_soon', 'week_published',
  'shift_added', 'shift_changed', 'shift_cancelled',
  'doc_rejected', 'doc_accepted', 'doc_expiring',
  'hours_approved', 'payslip', 'welcome', 'message',
  'leave_decided', 'swap_request', 'swap_update',
  'team_sick', 'team_late', 'team_damage', 'team_request', 'team_weekly',
  'clock_auto', 'break_reminder', 'team_van'
));

-- ── What the check asks ──────────────────────────────────────────────────

-- Same as in 20261209160000_van_check_steps, plus: for the van the driver
-- switched to, every photo and the damage question (reason "switched").
create or replace function private.van_check_plan(ps public.plan_shifts, van uuid)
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
  if ps.van_switched_at is not null and van is not null and van is not distinct from ps.vehicle_id then
    select jsonb_object_agg(i, 'switched'::text) into plan
    from unnest(private.van_check_items()) i
    where i <> 'qr';
    return plan;
  end if;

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

-- Same as in 20261209160000_van_check_steps, except: for the van the driver
-- switched to, the check keeps the van that was planned (not matched), and
-- photos_reason says van_changed for "switched".
create or replace function private.van_check_put(ps public.plan_shifts, van public.vehicles, how text)
returns public.van_checks
language plpgsql
security definer
set search_path = ''
as $$
declare
  plan jsonb := private.van_check_plan(ps, van.id);
  planned uuid := case
    when ps.van_switched_at is not null and van.id is not distinct from ps.vehicle_id then coalesce(ps.van_switched_from, ps.vehicle_id)
    else ps.vehicle_id
  end;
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
  if why = 'switched' then
    why := 'van_changed';
  end if;

  insert into public.van_checks as c (plan_shift_id, driver_id, day, vehicle_id, plate, method, planned_vehicle_id, matched,
                                      items, reasons, with_photos, photos_reason, completed_at)
  values (ps.id, ps.driver_id, ps.day, van.id, van.plate, how, planned, planned is not distinct from van.id or planned is null,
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

-- ── The scan ─────────────────────────────────────────────────────────────

-- Same as in 20261209160000_van_check_steps, plus switch_van: another van
-- than the planned one is still refused (the app then asks the driver), and
-- with switch_van it becomes the shift's van.
drop function public.driver_van_check_scan(uuid, text);
create function public.driver_van_check_scan(shift uuid, code text, switch_van boolean default false)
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
  old_van uuid;
  back boolean;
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

  if ps.vehicle_id is not null and van.id is distinct from ps.vehicle_id then
    -- Not confirmed yet: the scanned plate in the detail and the planned one
    -- in the hint, for the app's question.
    if not coalesce(switch_van, false) then
      raise exception 'This is not the van planned for you.' using
        errcode = 'P0001',
        detail = van.plate,
        hint = coalesce((select v.plate from public.vehicles v where v.id = ps.vehicle_id), '');
    end if;
    if van.status = 'Off road' then
      raise exception 'This van is off the road.' using errcode = 'P0001', detail = van.plate;
    end if;

    old_van := ps.vehicle_id;
    -- Back on the van that was planned: no switch any more.
    back := van.id is not distinct from ps.van_switched_from;
    perform set_config('tc.van_switch', 'on', true);
    update public.plan_shifts p
    set vehicle_id = van.id,
        van_switched_from = case when back then null else coalesce(p.van_switched_from, old_van) end,
        van_switched_at = case when back then null else now() end
    where p.id = ps.id
    returning p.* into ps;
    -- The driver's later shifts that day on the same van, not clocked in yet.
    update public.plan_shifts p
    set vehicle_id = van.id
    where p.driver_id = ps.driver_id
      and p.day = ps.day
      and p.id <> ps.id
      and p.status = 'planned'
      and p.vehicle_id = old_van
      and (p.starts_at is null or ps.starts_at is null or p.starts_at >= ps.starts_at)
      and not exists (select 1 from public.shift_clocks k where k.plan_shift_id = p.id);
    perform set_config('tc.van_switch', '', true);

    if not back then
      insert into public.push_queue (driver_id, kind, data, dedupe_key)
      select v, 'team_van',
        jsonb_build_object(
          'name', private.driver_short_name(ps.driver_id),
          'plate', van.plate,
          'from', (select x.plate from public.vehicles x where x.id = old_van),
          'shift', private.push_shift_json(ps)
        ),
        'team_van:' || ps.id || ':' || van.id || ':' || v
      from private.voormen_for(array[ps.depot_id], 'vans', array[ps.driver_id]) v
      on conflict (dedupe_key) do nothing;
      perform private.push_kick();
    end if;
  end if;

  -- The new sticker is on the van: from now on only it is accepted.
  if parts is not null and van.qr_scanned_at is null then
    update public.vehicles v set qr_scanned_at = now() where v.id = van.id;
  end if;

  chk := private.van_check_put(ps, van, 'qr');
  return private.van_check_result(chk);
end;
$$;
revoke all on function public.driver_van_check_scan(uuid, text, boolean) from public, anon;
grant execute on function public.driver_van_check_scan(uuid, text, boolean) to authenticated;

commit;
