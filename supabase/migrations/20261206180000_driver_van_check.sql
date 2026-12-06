-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver app, step 2: the van check and the clock.
--
-- Before a shift the driver checks the van in the app:
--   1. scans the number plate (or the QR sticker, or types the plate),
--   2. takes six photos: front, back, both sides, the interior and the
--      dashboard (for the mileage), and says whether there is new damage,
--   3. clocks in. At the end of the shift they clock out with their break.
--
--   van_checks     one check per planned shift: the van, how it was found,
--                  whether it is the van that was planned, the photos and the
--                  damage report.
--   shift_clocks   clock in and out per planned shift. The Planning page uses
--                  it to fill in the times when hours are confirmed.
--
-- Photos go to the private bucket "van-checks", one folder per check
-- (<check id>/<kind>-<time>.jpg). A driver may only upload into the folder of
-- their own check, and only until they clock in. Fleet can open them.
--
-- As in step 1, a driver account reads and writes only through these
-- functions, which find the driver from auth.uid():
--
--   driver_today()                              today's shift, check and clock
--   driver_van_check_start(shift, plate, how)   the van they scanned
--   driver_van_check_photo(check, kind, path)   records an uploaded photo
--   driver_van_check_finish(check, damage, note)
--   driver_clock_in(shift)
--   driver_clock_out(shift, break_minutes)

begin;

-- ── Van checks ───────────────────────────────────────────────────────────

create table public.van_checks (
  id uuid primary key default gen_random_uuid(),
  plan_shift_id uuid not null unique references public.plan_shifts (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  day date not null,
  vehicle_id uuid references public.vehicles (id) on delete set null,
  plate text not null check (plate ~ '^[A-Z0-9]+$'),
  method text not null check (method in ('plate', 'qr', 'typed')),
  -- The van on the plan when the check was made; null when none was planned.
  planned_vehicle_id uuid references public.vehicles (id) on delete set null,
  matched boolean not null,
  -- { "front": { "path": "...", "taken_at": "..." }, ... }
  photos jsonb not null default '{}'::jsonb check (jsonb_typeof(photos) = 'object'),
  damage boolean,
  damage_note text check (damage_note is null or length(damage_note) <= 1000),
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create index on public.van_checks (day);
create index on public.van_checks (driver_id, day);
create index on public.van_checks (vehicle_id, day);

alter table public.van_checks enable row level security;
create policy "Fleet can read" on public.van_checks for select to authenticated
  using ((select private.may('fleet', 1)));
create policy "Fleet can remove" on public.van_checks for delete to authenticated
  using ((select private.may('fleet', 3)));
revoke all on public.van_checks from anon, authenticated;
grant select, delete on public.van_checks to authenticated;
grant all on public.van_checks to service_role;

create trigger audit after insert or update or delete on public.van_checks
  for each row execute function private.audit_row();

-- ── The clock ────────────────────────────────────────────────────────────

create table public.shift_clocks (
  plan_shift_id uuid primary key references public.plan_shifts (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  van_check_id uuid references public.van_checks (id) on delete set null,
  clock_in_at timestamptz not null default now(),
  clock_out_at timestamptz check (clock_out_at is null or clock_out_at > clock_in_at),
  break_minutes int check (break_minutes is null or break_minutes between 0 and 600)
);
create index on public.shift_clocks (driver_id, clock_in_at);

alter table public.shift_clocks enable row level security;
create policy "Planning and Fleet can read" on public.shift_clocks for select to authenticated
  using ((select private.may('planning', 1)) or (select private.may('fleet', 1)));
revoke all on public.shift_clocks from anon, authenticated;
grant select on public.shift_clocks to authenticated;
grant all on public.shift_clocks to service_role;

create trigger audit after insert or update or delete on public.shift_clocks
  for each row execute function private.audit_row();

-- ── Photos ───────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('van-checks', 'van-checks', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- The signed-in driver's own check, by folder name, while photos may still
-- change (before they clock in).
create function private.my_open_van_check(folder text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.van_checks c
    where c.id::text = folder
      and c.driver_id = private.my_driver_id()
      and not exists (select 1 from public.shift_clocks k where k.plan_shift_id = c.plan_shift_id)
  )
$$;
revoke all on function private.my_open_van_check(text) from public, anon;
grant execute on function private.my_open_van_check(text) to authenticated;

create policy "Van checks: open photos" on storage.objects for select to authenticated
  using (bucket_id = 'van-checks' and (
    (select private.may('fleet', 1)) or private.my_open_van_check((storage.foldername(name))[1])
  ));
create policy "Van checks: drivers upload photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'van-checks' and private.my_open_van_check((storage.foldername(name))[1]));
create policy "Van checks: delete photos" on storage.objects for delete to authenticated
  using (bucket_id = 'van-checks' and (select private.may('fleet', 3)));

-- ── The driver side ──────────────────────────────────────────────────────

-- The six photos, in the order the app asks for them.
create function private.van_photo_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['front', 'back', 'left', 'right', 'interior', 'dashboard'] $$;

-- One planned shift of the signed-in driver, as the app shows it.
create function private.driver_shift_json(ps public.plan_shifts)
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
        'completed_at', c.completed_at
      )
      from public.van_checks c where c.plan_shift_id = ps.id
    ),
    'clock', (
      select jsonb_build_object('in', k.clock_in_at, 'out', k.clock_out_at, 'break_minutes', k.break_minutes)
      from public.shift_clocks k where k.plan_shift_id = ps.id
    )
  )
  from public.depots dp
  join public.partners p on p.id = dp.partner_id
  left join public.vehicles v on v.id = ps.vehicle_id
  where dp.id = ps.depot_id
$$;
revoke all on function private.driver_shift_json(public.plan_shifts) from public, anon, authenticated;

-- The shift the app works on now: one still clocked in (also from yesterday,
-- for a shift past midnight), else today's first shift that is not clocked
-- out yet, else today's last one. Only shifts in a published week.
create function private.driver_current_shift(me uuid)
returns public.plan_shifts
language sql
stable
security definer
set search_path = ''
as $$
  select s.*
  from public.plan_shifts s
  join public.plan_weeks w on w.week_start = s.day - (extract(isodow from s.day)::int - 1)
  left join public.shift_clocks k on k.plan_shift_id = s.id
  where s.driver_id = me
    and w.published_at is not null
    and s.status <> 'cancelled'
    and (
      s.day = private.nl_today()
      or (s.day = private.nl_today() - 1 and k.clock_in_at is not null and k.clock_out_at is null)
    )
  order by
    (k.clock_in_at is not null and k.clock_out_at is null) desc,
    (k.clock_out_at is null) desc,
    case when k.clock_out_at is null then s.starts_at end asc nulls last,
    s.starts_at desc nulls last
  limit 1
$$;
revoke all on function private.driver_current_shift(uuid) from public, anon, authenticated;

create function public.driver_today()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  ps public.plan_shifts;
begin
  if me is null then
    return null;
  end if;
  ps := private.driver_current_shift(me);
  return jsonb_build_object(
    'today', private.nl_today(),
    'now', now(),
    'shift', case when ps.id is null then null else private.driver_shift_json(ps) end
  );
end;
$$;

-- A shift the driver may check or clock for: their own, current, not
-- cancelled and not settled by the office yet.
create function private.my_workable_shift(shift uuid)
returns public.plan_shifts
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  ps public.plan_shifts;
begin
  if me is null then
    raise exception 'Not signed in as a driver.' using errcode = '42501';
  end if;
  ps := private.driver_current_shift(me);
  if ps.id is null or ps.id <> shift then
    raise exception 'This is not your shift for today.' using errcode = 'P0002';
  end if;
  if ps.status <> 'planned' then
    raise exception 'The office has already settled this shift.' using errcode = '55000';
  end if;
  return ps;
end;
$$;
revoke all on function private.my_workable_shift(uuid) from public, anon, authenticated;

-- Starts (or restarts) the van check with the van the driver found. A plate we
-- do not know is refused; a different van than planned is allowed and flagged
-- for the office. Scanning another van starts the photos again.
create function public.driver_van_check_start(shift uuid, plate text, method text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ps public.plan_shifts := private.my_workable_shift(shift);
  clean text := upper(regexp_replace(coalesce(plate, ''), '[^A-Za-z0-9]', '', 'g'));
  van public.vehicles;
  check_id uuid;
begin
  if driver_van_check_start.method is null or driver_van_check_start.method not in ('plate', 'qr', 'typed') then
    raise exception 'Unknown method.' using errcode = '22023';
  end if;
  if exists (select 1 from public.shift_clocks k where k.plan_shift_id = ps.id) then
    raise exception 'Already clocked in.' using errcode = '55000';
  end if;
  if clean !~ '^[A-Z0-9]{4,10}$' then
    raise exception 'That is not a number plate.' using errcode = '22023';
  end if;
  select * into van from public.vehicles v where v.plate = clean;
  if van.id is null or van.status in ('Returned', 'Sold') then
    raise exception 'We do not know this van.' using errcode = 'P0002';
  end if;

  insert into public.van_checks as c (plan_shift_id, driver_id, day, vehicle_id, plate, method, planned_vehicle_id, matched)
  values (ps.id, ps.driver_id, ps.day, van.id, van.plate, driver_van_check_start.method, ps.vehicle_id, ps.vehicle_id is not distinct from van.id or ps.vehicle_id is null)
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

-- The check, if it is the driver's and still open (not clocked in yet).
create function private.my_open_check(check_id uuid)
returns public.van_checks
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c public.van_checks;
begin
  select * into c from public.van_checks v where v.id = check_id;
  if c.id is null or c.driver_id is distinct from private.my_driver_id() then
    raise exception 'Unknown van check.' using errcode = 'P0002';
  end if;
  perform private.my_workable_shift(c.plan_shift_id);
  if exists (select 1 from public.shift_clocks k where k.plan_shift_id = c.plan_shift_id) then
    raise exception 'Already clocked in.' using errcode = '55000';
  end if;
  return c;
end;
$$;
revoke all on function private.my_open_check(uuid) from public, anon, authenticated;

-- Records a photo the app uploaded into the check's folder.
create function public.driver_van_check_photo(check_id uuid, kind text, path text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.van_checks := private.my_open_check(check_id);
begin
  if not (driver_van_check_photo.kind = any (private.van_photo_kinds())) then
    raise exception 'Unknown photo.' using errcode = '22023';
  end if;
  if driver_van_check_photo.path is null or driver_van_check_photo.path !~ ('^' || c.id::text || '/[a-z]+-[0-9]+\.(jpg|png|webp)$') then
    raise exception 'Wrong photo path.' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'van-checks' and o.name = driver_van_check_photo.path) then
    raise exception 'The photo did not arrive.' using errcode = 'P0002';
  end if;
  update public.van_checks v
  set photos = v.photos || jsonb_build_object(driver_van_check_photo.kind, jsonb_build_object('path', driver_van_check_photo.path, 'taken_at', now()))
  where v.id = c.id;
  return (select coalesce(jsonb_agg(k order by k), '[]'::jsonb)
          from public.van_checks v, jsonb_object_keys(v.photos) k where v.id = c.id);
end;
$$;

-- Finishes the check: all six photos, and whether there is new damage.
create function public.driver_van_check_finish(check_id uuid, damage boolean, note text default null)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.van_checks := private.my_open_check(check_id);
  done timestamptz;
begin
  if damage is null then
    raise exception 'Say whether there is new damage.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(private.van_photo_kinds()) k where not (c.photos ? k)) then
    raise exception 'Take all six photos first.' using errcode = '22023';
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

create function public.driver_clock_in(shift uuid)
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

create function public.driver_clock_out(shift uuid, break_minutes int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ps public.plan_shifts := private.my_workable_shift(shift);
  k public.shift_clocks;
begin
  if break_minutes is null or break_minutes < 0 or break_minutes > 600 then
    raise exception 'Invalid break.' using errcode = '22023';
  end if;
  select * into k from public.shift_clocks s where s.plan_shift_id = ps.id;
  if k.plan_shift_id is null then
    raise exception 'Not clocked in.' using errcode = '55000';
  end if;
  if k.clock_out_at is not null then
    raise exception 'Already clocked out.' using errcode = '55000';
  end if;
  if break_minutes >= extract(epoch from now() - k.clock_in_at) / 60 then
    raise exception 'The break is longer than the shift.' using errcode = '22023';
  end if;
  update public.shift_clocks s
  set clock_out_at = now(), break_minutes = driver_clock_out.break_minutes
  where s.plan_shift_id = ps.id
  returning * into k;
  return jsonb_build_object('in', k.clock_in_at, 'out', k.clock_out_at, 'break_minutes', k.break_minutes);
end;
$$;

revoke all on function
  public.driver_today(),
  public.driver_van_check_start(uuid, text, text),
  public.driver_van_check_photo(uuid, text, text),
  public.driver_van_check_finish(uuid, boolean, text),
  public.driver_clock_in(uuid),
  public.driver_clock_out(uuid, int)
from public, anon;
grant execute on function
  public.driver_today(),
  public.driver_van_check_start(uuid, text, text),
  public.driver_van_check_photo(uuid, text, text),
  public.driver_van_check_finish(uuid, boolean, text),
  public.driver_clock_in(uuid),
  public.driver_clock_out(uuid, int)
to authenticated, service_role;

commit;
