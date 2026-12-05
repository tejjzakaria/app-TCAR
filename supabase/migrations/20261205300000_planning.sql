-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Planning in the portal (replaces planning in Shiftbase).
--
--   depot_week            each depot's standard week: drivers needed per weekday
--                         and the usual start and end time.
--   roster_days           (exists) a change for one day: needed, times, a note.
--                         The `filled` column is no longer used: filled is
--                         counted from plan_shifts.
--   plan_shifts           who drives where on which day: depot, route, van, times.
--                         After the day it is confirmed (worked hours go to
--                         shifts, source 'Planning'), marked as a no-show, or
--                         cancelled. A driver planned twice on one day is a
--                         warning in the app, not an error here.
--   plan_weeks            when a week was published to the drivers.
--   availability_links    one secret link per driver per week. The driver
--                         opens it without signing in, taps the days they can
--                         work, and sees their schedule once the week is published.
--   driver_availability   yes/no per driver per day, from the link or the office.
--
-- Each driver's usual depot and route come from their placements (route
-- column) and their usual van from their current van assignment, so
-- "fill from usual" needs no table of its own.
--
-- The link page calls two functions with the link's secret code:
-- availability_link (read) and availability_save (write). They are the only
-- way in for someone who is not signed in, and only reach that one driver's
-- week. Links stop working two weeks after their week starts.

begin;

-- ── Keeps updated_at current ─────────────────────────────────────────────

create function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ── Demand ───────────────────────────────────────────────────────────────

create table public.depot_week (
  depot_id text not null references public.depots (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7), -- 1 Monday … 7 Sunday
  needed int not null default 0 check (needed between 0 and 500),
  starts_at time,
  ends_at time,
  primary key (depot_id, weekday)
);
comment on table public.depot_week is
  'Standard week per depot: drivers needed per weekday and the usual times. roster_days changes single days.';

alter table public.roster_days
  add column starts_at time,
  add column ends_at time,
  add column note text check (note is null or length(note) <= 500);
comment on column public.roster_days.filled is 'No longer used: filled is counted from plan_shifts.';

-- ── The plan ─────────────────────────────────────────────────────────────

create table public.plan_shifts (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  depot_id text not null references public.depots (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  route text check (route is null or length(route) <= 60),
  vehicle_id uuid references public.vehicles (id) on delete set null,
  starts_at time,
  ends_at time,
  note text check (note is null or length(note) <= 500),
  status text not null default 'planned' check (status in ('planned', 'confirmed', 'no_show', 'cancelled')),
  shift_id uuid references public.shifts (id) on delete set null, -- the worked shift, once confirmed
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.plan_shifts (day);
create index on public.plan_shifts (driver_id, day);
create index on public.plan_shifts (depot_id, day);
create index on public.plan_shifts (vehicle_id, day);
create index on public.plan_shifts (shift_id);
-- The same driver at the same depot twice on one day is a mistake.
create unique index plan_shifts_one_per_depot_day
  on public.plan_shifts (driver_id, depot_id, day) where status <> 'cancelled';
create trigger touch before update on public.plan_shifts
  for each row execute function private.touch_updated_at();

create table public.plan_weeks (
  week_start date primary key check (extract(isodow from week_start) = 1),
  published_at timestamptz,
  published_by text
);

-- Worked shifts confirmed from the plan.
alter table public.shifts drop constraint shifts_source_check;
alter table public.shifts add constraint shifts_source_check
  check (source in ('Shiftbase', 'Kenjo', 'Partner', 'Manual', 'Planning'));

-- ── Availability ─────────────────────────────────────────────────────────

create table public.availability_links (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  -- 24 random bytes, URL-safe: 32 characters.
  token text not null unique default translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_'),
  note text check (note is null or length(note) <= 500), -- from the driver
  sent_at timestamptz,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (driver_id, week_start)
);
comment on column public.availability_links.token is
  'The secret in the driver''s link. Only people who may edit Planning can read it.';

create table public.driver_availability (
  driver_id uuid not null references public.drivers (id) on delete cascade,
  day date not null,
  available boolean not null,
  source text not null default 'Office' check (source in ('Driver', 'Office')),
  updated_at timestamptz not null default now(),
  primary key (driver_id, day)
);
create index on public.driver_availability (day);
create trigger touch before update on public.driver_availability
  for each row execute function private.touch_updated_at();

-- ── Access ───────────────────────────────────────────────────────────────

do $$
declare
  r record;
begin
  for r in
    select * from (values
      -- table                  view  edit  remove
      ('depot_week',            1,    2,    3),
      ('plan_shifts',           1,    2,    3),
      ('plan_weeks',            1,    2,    3),
      ('availability_links',    2,    2,    3), -- holds the secret links
      ('driver_availability',   1,    2,    3)
    ) as t (tbl, view_lvl, edit_lvl, remove_lvl)
  loop
    execute format('alter table public.%I enable row level security', r.tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated', r.tbl);
    execute format('grant select, insert, update, delete on public.%I to service_role', r.tbl);
    execute format('create policy "Can view" on public.%I for select to authenticated using ((select private.may(''planning'', %s)))', r.tbl, r.view_lvl);
    execute format('create policy "Can add" on public.%I for insert to authenticated with check ((select private.may(''planning'', %s)))', r.tbl, r.edit_lvl);
    execute format('create policy "Can change" on public.%1$I for update to authenticated using ((select private.may(''planning'', %2$s))) with check ((select private.may(''planning'', %2$s)))', r.tbl, r.edit_lvl);
    execute format('create policy "Can remove" on public.%I for delete to authenticated using ((select private.may(''planning'', %s)))', r.tbl, r.remove_lvl);
  end loop;
end $$;

-- ── Activity log ─────────────────────────────────────────────────────────
-- The plan and the standard week are logged. Availability is not (drivers
-- change it themselves), and links only hold the secret.

create trigger audit after insert or update or delete on public.depot_week
  for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.plan_shifts
  for each row execute function private.audit_row();

-- ── The driver's link ────────────────────────────────────────────────────

-- Today in the Netherlands.
create function private.nl_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Europe/Amsterdam')::date
$$;

-- The link with this secret, while it still works (null otherwise).
create function private.availability_link_row(link text)
returns public.availability_links
language sql
stable
security definer
set search_path = ''
as $$
  select l.*
  from public.availability_links l
  where link ~ '^[A-Za-z0-9_-]{32}$'
    and l.token = link
    and private.nl_today() < l.week_start + 14
$$;

-- What the link page shows: the driver's first name, their week, what they
-- answered, and their shifts once the week is published. Null for an unknown
-- or expired link.
create function public.availability_link(link text)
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
          'cancelled', s.status = 'cancelled',
          'changed', s.updated_at > published
        ) order by s.day, s.starts_at nulls last), '[]'::jsonb)
      from public.plan_shifts s
      join public.depots dp on dp.id = s.depot_id
      join public.partners p on p.id = dp.partner_id
      left join public.vehicles v on v.id = s.vehicle_id
      where s.driver_id = l.driver_id
        and s.day between l.week_start and l.week_start + 6
        -- Cancelled shifts show only when they were cancelled after publishing.
        and (s.status <> 'cancelled' or s.updated_at > published)
    ) end
  );
end;
$$;

-- Saves the driver's answer: {"2026-12-07": true, "2026-12-08": false, ...}
-- for days of the link's week, plus an optional note. Days already past are
-- left as they were.
create function public.availability_save(link text, days jsonb, note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.availability_links := private.availability_link_row(link);
  today date := private.nl_today();
  d record;
  v_day date;
begin
  if l.id is null then
    raise exception 'This link no longer works.' using errcode = 'P0001';
  end if;
  if today > l.week_start + 6 then
    raise exception 'This week is over.' using errcode = 'P0001';
  end if;
  if days is null or jsonb_typeof(days) <> 'object' then
    raise exception 'Invalid answer.' using errcode = '22023';
  end if;

  for d in select key, value from jsonb_each(days) loop
    if d.key !~ '^\d{4}-\d{2}-\d{2}$' or jsonb_typeof(d.value) <> 'boolean' then
      raise exception 'Invalid answer.' using errcode = '22023';
    end if;
    v_day := d.key::date;
    if v_day not between l.week_start and l.week_start + 6 then
      raise exception 'Invalid answer.' using errcode = '22023';
    end if;
    continue when v_day < today;
    insert into public.driver_availability (driver_id, day, available, source)
    values (l.driver_id, v_day, d.value::boolean, 'Driver')
    on conflict (driver_id, day) do update
      set available = excluded.available, source = 'Driver';
  end loop;

  update public.availability_links
  set note = nullif(left(btrim(coalesce(availability_save.note, '')), 500), ''),
      answered_at = now()
  where id = l.id;
end;
$$;

revoke all on function private.touch_updated_at(), private.nl_today(), private.availability_link_row(text) from public, anon;
grant execute on function private.nl_today() to authenticated, service_role;
revoke all on function public.availability_link(text), public.availability_save(text, jsonb, text) from public;
grant execute on function public.availability_link(text), public.availability_save(text, jsonb, text)
  to anon, authenticated, service_role;

commit;
