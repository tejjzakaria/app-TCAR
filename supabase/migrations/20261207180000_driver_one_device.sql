-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- A driver is signed in on one phone at a time.
--
-- Signing in calls driver_claim_session(): that session becomes the driver's
-- only one. Their other sign-in sessions are ended, and notifications stop
-- going to their other phones. Until a session expires, private.my_driver_id()
-- refuses any session but the claimed one, so an older phone is signed out on
-- its next screen; driver_session_state() tells it why.

begin;

-- Kept apart from driver_logins so signing in does not fill the activity log.
create table public.driver_sessions (
  driver_id uuid primary key references public.drivers (id) on delete cascade,
  session_id uuid not null,
  signed_in_at timestamptz not null default now()
);
alter table public.driver_sessions enable row level security;
revoke all on public.driver_sessions from anon, authenticated;
grant all on public.driver_sessions to service_role;

-- The driver behind this session, or null: not a driver account, not linked,
-- no longer working with us, or signed in on another phone since.
create or replace function private.my_driver_id()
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
    and not exists (
      select 1 from public.driver_sessions s
      where s.driver_id = l.driver_id
        and s.session_id is distinct from nullif(auth.jwt() ->> 'session_id', '')::uuid
    )
  limit 1
$$;

-- Makes this session the driver's only one. `endpoint` is this phone's push
-- subscription, when it has one: it keeps getting notifications, other phones
-- stop. Returns false when this is not a driver account.
create function public.driver_claim_session(endpoint text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid;
  sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  select l.driver_id into me
  from public.driver_logins l
  join public.drivers d on d.id = l.driver_id
  where l.user_id = auth.uid() and d.employment in ('Onboarding', 'Active')
  limit 1;
  if me is null or sid is null then
    return false;
  end if;

  insert into public.driver_sessions as s (driver_id, session_id) values (me, sid)
  on conflict (driver_id) do update set session_id = excluded.session_id, signed_in_at = now();

  -- End every other sign-in of this account (their refresh tokens go with them).
  delete from auth.sessions a where a.user_id = auth.uid() and a.id <> sid;

  delete from public.push_subscriptions p
  where p.driver_id = me and p.endpoint is distinct from driver_claim_session.endpoint;
  return true;
end;
$$;

-- Why a signed-in account gets no driver: 'other_device' when it signed in on
-- another phone since, 'ok' when it is the current session, else 'none'.
create function public.driver_session_state()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when private.my_driver_id() is not null then 'ok'
    when exists (
      select 1
      from public.driver_logins l
      join public.drivers d on d.id = l.driver_id
      join public.driver_sessions s on s.driver_id = l.driver_id
      where l.user_id = auth.uid()
        and d.employment in ('Onboarding', 'Active')
        and s.session_id is distinct from nullif(auth.jwt() ->> 'session_id', '')::uuid
    ) then 'other_device'
    else 'none'
  end
$$;

revoke all on function public.driver_claim_session(text), public.driver_session_state() from public, anon;
grant execute on function public.driver_claim_session(text), public.driver_session_state() to authenticated;

commit;
