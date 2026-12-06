-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver app: drivers sign in with an email address and a password that the
-- office sets, in place of a texted code (texts are not set up yet).
--
-- The office makes or changes the login from the driver's page (invite-driver
-- Edge Function). The login's email is any address the office picks, usually
-- the driver's work email. No email is ever sent to it.
--
-- Staff rights come from the email in the session (team_members.email), so a
-- driver login must never share an email with a team member: such an account
-- could set up an authenticator and act as staff. Two guards:
--   driver_login_link     refuses an account whose email is on the team list
--   team_members trigger  refuses adding a team member with a driver login's email
--
-- driver_logins.phone stays (now optional) for when text codes come back.

begin;

alter table public.driver_logins
  alter column phone drop not null,
  add column email text check (email is null or email = lower(email));

comment on column public.driver_logins.email is 'The email the driver signs in with (the account''s email when linked).';

-- ── Office side ──────────────────────────────────────────────────────────

drop function public.driver_app_status(uuid);
create function public.driver_app_status(driver uuid)
returns table (invited_at timestamptz, email text, last_sign_in_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select l.invited_at, lower(u.email), u.last_sign_in_at
  from public.driver_logins l
  join auth.users u on u.id = l.user_id
  where l.driver_id = driver_app_status.driver
    and private.may('drivers', 1)
$$;

-- Records the account invite-driver made (or changed) for this driver. The
-- account must have an email that is not on the team list.
drop function public.driver_login_link(uuid, uuid, text);
create function public.driver_login_link(driver uuid, account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  login_email text;
begin
  if not private.may('drivers', 2) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.drivers d
    where d.id = driver and d.employment in ('Onboarding', 'Active')
  ) then
    raise exception 'Unknown driver.' using errcode = 'P0002';
  end if;
  select lower(u.email) into login_email from auth.users u where u.id = account;
  if coalesce(login_email, '') = '' then
    raise exception 'Not a driver account.' using errcode = '22023';
  end if;
  if exists (select 1 from public.team_members t where lower(t.email) = login_email) then
    raise exception 'This email belongs to a team member.' using errcode = '23514';
  end if;
  if exists (select 1 from public.driver_logins l where l.user_id = account and l.driver_id <> driver) then
    raise exception 'This account belongs to another driver.' using errcode = '23505';
  end if;

  insert into public.driver_logins (driver_id, user_id, email, phone)
  values (driver, account, login_email, null)
  on conflict (driver_id) do update
    set user_id = excluded.user_id, email = excluded.email, phone = null, invited_at = now();
end;
$$;

-- ── Never a team member with a driver login's email ──────────────────────

create function private.team_email_not_driver()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.driver_logins l
    join auth.users u on u.id = l.user_id
    where lower(u.email) = lower(new.email)
  ) then
    raise exception 'This email is used for a driver app login. Use another email for the team member.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.team_email_not_driver() from public, anon, authenticated;

create trigger email_not_driver
  before insert or update of email on public.team_members
  for each row execute function private.team_email_not_driver();

revoke all on function public.driver_app_status(uuid), public.driver_login_link(uuid, uuid) from public, anon;
grant execute on function public.driver_app_status(uuid), public.driver_login_link(uuid, uuid) to authenticated, service_role;

commit;
