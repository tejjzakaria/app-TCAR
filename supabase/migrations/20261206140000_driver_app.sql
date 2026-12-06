-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver app, step 1: drivers sign in with their phone number (a text code)
-- and see their own week.
--
--   driver_logins   which sign-in account belongs to which driver. One account
--                   per driver, made by the invite-driver Edge Function (the
--                   only place with the key that creates accounts). Sign-ups
--                   stay off: a phone number without an account gets no code.
--
-- A driver's account has no email and never reaches aal2, so every staff rule
-- (private.may, private.is_staff) refuses it: it cannot read a single table.
-- It reads its own data only through these functions, which find the driver
-- from auth.uid():
--
--   driver_me()               name, phone, current partners, office contact
--   driver_week(week_start)   the driver's shifts in a published week
--
-- driver_office_phone() is open to everyone: the sign-in page shows the
-- office number before anyone is signed in.
--
-- The office side, with the caller's own session (so Row Level Security and
-- the activity log see who did it):
--
--   driver_app_status(driver)          invited when, last signed in when
--   driver_login_link(driver, ...)     records the account the function made
--   driver_login_unlink(driver)        removes it, before the account is deleted
--
-- Access ends on its own when a driver is offboarded: the functions only
-- answer for drivers whose employment is Onboarding or Active.

begin;

-- ── Which account is which driver ────────────────────────────────────────

create table public.driver_logins (
  driver_id uuid primary key references public.drivers (id) on delete cascade,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'), -- the number the account signs in with
  invited_at timestamptz not null default now()
);

alter table public.driver_logins enable row level security;
create policy "Team can read" on public.driver_logins for select to authenticated using (private.may('drivers', 1));
-- Written only through driver_login_link / driver_login_unlink.
revoke all on public.driver_logins from anon, authenticated;
grant select on public.driver_logins to authenticated;
grant select, insert, update, delete on public.driver_logins to service_role;

create trigger audit after insert or update or delete on public.driver_logins
  for each row execute function private.audit_row();

-- The activity log names the driver (audit_subject finds them by driver_id).

-- ── The signed-in driver ─────────────────────────────────────────────────

-- The driver behind this session, or null: not a driver account, not linked,
-- or no longer working with us.
create function private.my_driver_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.driver_id
  from public.driver_logins l
  join public.drivers d on d.id = l.driver_id
  where l.user_id = auth.uid()
    and d.employment in ('Onboarding', 'Active')
  limit 1
$$;

create function public.driver_me()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  today date := private.nl_today();
begin
  if me is null then
    return null;
  end if;
  return (
    select jsonb_build_object(
      'id', d.id,
      'full_name', btrim(d.full_name),
      'first_name', coalesce(nullif(btrim(d.first_name), ''), split_part(btrim(d.full_name), ' ', 1)),
      'phone', d.phone,
      'licences', d.licences,
      'started_on', d.started_on,
      'today', today,
      -- Where they work now: one entry per partner and depot.
      'placements', (
        select coalesce(jsonb_agg(distinct jsonb_build_object('partner', p.name, 'depot', dp.city)), '[]'::jsonb)
        from public.placements pl
        join public.depots dp on dp.id = pl.depot_id
        join public.partners p on p.id = dp.partner_id
        where pl.driver_id = d.id
          and pl.starts_on <= today
          and (pl.ends_on is null or pl.ends_on >= today)
      ),
      'office', (
        select jsonb_build_object('name', c.name, 'phone', c.phone, 'email', c.email)
        from public.company_settings c
        where c.id = 1
      )
    )
    from public.drivers d
    where d.id = me
  );
end;
$$;

-- The driver's shifts in one week (this week when week_start is null). Only
-- once the office has published the week; until then "published" is false
-- and the list is empty, the same as the weekly link.
create function public.driver_week(week_start date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  today date := private.nl_today();
  monday date := coalesce(week_start, today - (extract(isodow from today)::int - 1));
  published timestamptz;
begin
  if me is null then
    return null;
  end if;
  if extract(isodow from monday) <> 1 then
    raise exception 'Not a Monday.' using errcode = '22023';
  end if;
  select w.published_at into published from public.plan_weeks w where w.week_start = monday;

  return jsonb_build_object(
    'today', today,
    'week_start', monday,
    'published', published is not null,
    'shifts', case when published is null then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id,
          'day', s.day,
          'partner', p.name,
          'depot', dp.city,
          'district', dp.district,
          'route', s.route,
          'vehicle', v.plate,
          'starts_at', to_char(s.starts_at, 'HH24:MI'),
          'ends_at', to_char(s.ends_at, 'HH24:MI'),
          'note', s.note,
          'cancelled', s.status = 'cancelled',
          'changed', s.updated_at > published
        ) order by s.day, s.starts_at nulls last), '[]'::jsonb)
      from public.plan_shifts s
      join public.depots dp on dp.id = s.depot_id
      join public.partners p on p.id = dp.partner_id
      left join public.vehicles v on v.id = s.vehicle_id
      where s.driver_id = me
        and s.day between monday and monday + 6
        -- Cancelled shifts show only when they were cancelled after publishing.
        and (s.status <> 'cancelled' or s.updated_at > published)
    ) end
  );
end;
$$;

-- ── The office side ──────────────────────────────────────────────────────

-- Whether the driver has the app: when invited, on which number, and when they
-- last signed in. No row when they were never invited.
create function public.driver_app_status(driver uuid)
returns table (invited_at timestamptz, phone text, last_sign_in_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select l.invited_at, l.phone, u.last_sign_in_at
  from public.driver_logins l
  join auth.users u on u.id = l.user_id
  where l.driver_id = driver_app_status.driver
    and private.may('drivers', 1)
$$;

-- Records the account invite-driver made (or updated) for this driver.
-- Checks that it is a phone-only account on that number, so it can never be
-- pointed at a team member's account.
create function public.driver_login_link(driver uuid, account uuid, phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.may('drivers', 2) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Invalid phone number.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.drivers d
    where d.id = driver and d.employment in ('Onboarding', 'Active')
  ) then
    raise exception 'Unknown driver.' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = account
      and u.email is null
      and u.phone = ltrim(driver_login_link.phone, '+')
  ) then
    raise exception 'Not a driver account.' using errcode = '22023';
  end if;
  if exists (select 1 from public.driver_logins l where l.user_id = account and l.driver_id <> driver) then
    raise exception 'This account belongs to another driver.' using errcode = '23505';
  end if;

  insert into public.driver_logins (driver_id, user_id, phone)
  values (driver, account, driver_login_link.phone)
  on conflict (driver_id) do update
    set user_id = excluded.user_id, phone = excluded.phone, invited_at = now();
end;
$$;

-- Removes the driver's app access and returns the account to delete, or null.
create function public.driver_login_unlink(driver uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  account uuid;
begin
  if not private.may('drivers', 2) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  delete from public.driver_logins l where l.driver_id = driver returning l.user_id into account;
  return account;
end;
$$;

-- The office phone number for "Trouble signing in? Call the office" on the
-- sign-in page, before anyone is signed in. Only the number, which is on the
-- company's own website anyway.
create function public.driver_office_phone()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(btrim(c.phone), '') from public.company_settings c where c.id = 1
$$;

revoke all on function public.driver_office_phone() from public;
grant execute on function public.driver_office_phone() to anon, authenticated, service_role;

revoke all on function private.my_driver_id() from public, anon, authenticated;
revoke all on function
  public.driver_me(),
  public.driver_week(date),
  public.driver_app_status(uuid),
  public.driver_login_link(uuid, uuid, text),
  public.driver_login_unlink(uuid)
from public, anon;
grant execute on function
  public.driver_me(),
  public.driver_week(date),
  public.driver_app_status(uuid),
  public.driver_login_link(uuid, uuid, text),
  public.driver_login_unlink(uuid)
to authenticated, service_role;

commit;
