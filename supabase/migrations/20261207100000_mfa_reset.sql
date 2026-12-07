-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Resetting someone's two-step sign-in (a lost phone, or the code removed
-- from the authenticator app).
--
--   team_members.mfa_reset_requested_at   when the person asked for a reset
--                                          from the two-step sign-in page.
--   request_mfa_reset()                    asks for it. Works before two-step
--                                          sign-in (the person cannot finish it);
--                                          at most once every 10 minutes.
--   reset_member_mfa(member)               full access only, never yourself:
--                                          removes the person's authenticator and
--                                          ends all their sessions. They sign in
--                                          again and link a new authenticator.
--
-- A password alone never resets two-step sign-in: someone with full access
-- does it, so a stolen password is still not enough to get in.

begin;

alter table public.team_members add column mfa_reset_requested_at timestamptz;
comment on column public.team_members.mfa_reset_requested_at is
  'When the person asked (on the two-step sign-in page) for their authenticator to be reset. Cleared by the reset.';

create function public.request_mfa_reset()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  m record;
begin
  select t.id, t.full_name, t.mfa_reset_requested_at into m
  from public.team_members t
  where t.active and lower(t.email) = v_email
  limit 1;
  if not found then
    raise exception 'not on the team' using errcode = '42501';
  end if;
  if m.mfa_reset_requested_at > now() - interval '10 minutes' then
    return;
  end if;
  update public.team_members set mfa_reset_requested_at = now() where id = m.id;
  perform private.audit_write('EVENT', 'session', m.id::text, m.full_name, null, 'mfa_reset_requested');
end;
$$;

create function public.reset_member_mfa(member uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
  uid uuid;
  n int := 0;
begin
  -- Level 9: full access only (it also needs a finished two-step sign-in).
  if not private.may('team', 9) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select t.id, t.full_name, t.email into m from public.team_members t where t.id = member;
  if not found then
    raise exception 'gone' using errcode = 'P0002';
  end if;
  if lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', '')) then
    raise exception 'own' using errcode = '22023';
  end if;

  select u.id into uid from auth.users u where lower(u.email) = lower(m.email) limit 1;
  if uid is not null then
    delete from auth.mfa_factors where user_id = uid;
    get diagnostics n = row_count;
    -- Every session ends, so nobody stays signed in with the old authenticator.
    delete from auth.sessions where user_id = uid;
  end if;
  update public.team_members set mfa_reset_requested_at = null where id = member;
  perform private.audit_write('EVENT', 'team_members', m.id::text, m.full_name, jsonb_build_object('factors', n), 'mfa_reset');
  return n;
end;
$$;

comment on function public.reset_member_mfa(uuid) is
  'Full access only: removes a team member''s authenticator and ends their sessions, so they set up a new one at the next sign-in.';

revoke all on function public.request_mfa_reset() from public, anon;
revoke all on function public.reset_member_mfa(uuid) from public, anon;
grant execute on function public.request_mfa_reset() to authenticated;
grant execute on function public.reset_member_mfa(uuid) to authenticated;

commit;
