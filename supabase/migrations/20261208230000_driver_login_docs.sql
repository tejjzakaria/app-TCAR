-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Documents a driver must send before using the app.
--
-- The office ticks them when it makes (or changes) the driver's login. The
-- app then shows only the upload screen until each one was sent (any sent
-- photo counts, waiting for review or checked; the office reviews them in
-- the usual queue). A document ticked again after being unticked is asked
-- for again.

begin;

-- The documents the office may ask for (badges need a partner, so not those).
create function private.docs_askable(docs jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select not exists (
    select 1 from jsonb_object_keys(docs) k
    where k not in ('ID card', 'Driving licence', 'Residence permit', 'VOG certificate', 'BSN registration',
                    'KIWA statement', 'NIWO certificate', 'Dangerous goods training')
  )
$$;

-- Each asked document with when it was asked: {"ID card": "2026-12-08T09:12:00Z"}.
alter table public.driver_logins
  add column docs_asked jsonb not null default '{}'::jsonb;

alter table public.driver_logins
  add constraint driver_logins_docs_asked_check check (
    jsonb_typeof(docs_asked) = 'object'
    and private.docs_askable(docs_asked)
  );

-- The asked documents a driver has not sent since they were asked.
create function private.driver_docs_due(me uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(a.key order by a.key), '{}')
  from public.driver_logins l, jsonb_each_text(l.docs_asked) a
  where l.driver_id = me
    and not exists (
      select 1 from public.document_submissions s
      where s.driver_id = me and s.doc_type = a.key and s.partner_id is null
        and (s.status = 'pending' or s.submitted_at >= a.value::timestamptz)
    )
$$;

-- For the app: what the signed-in driver still has to send.
create function public.driver_docs_due()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.my_driver_id() is null then '{}'::text[] else private.driver_docs_due(private.my_driver_id()) end
$$;

-- For the office (Drivers "edit"): the documents a driver's login asks for.
-- A document asked before keeps its date; a new one is asked from now.
create function public.driver_login_docs(driver uuid, docs text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.may('drivers', 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.driver_logins l
  set docs_asked = coalesce((
        select jsonb_object_agg(d, coalesce(l.docs_asked ->> d, now()::text))
        from (select distinct d from unnest(docs) d where d is not null) x
      ), '{}'::jsonb)
  where l.driver_id = driver;
end;
$$;

-- For the office (Drivers "view"): what a driver's login asks for and what is still to send.
create function public.driver_login_docs_state(driver uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.may('drivers', 1) then (
    select jsonb_build_object(
      'asked', coalesce((select jsonb_agg(k order by k) from jsonb_object_keys(l.docs_asked) k), '[]'::jsonb),
      'due', to_jsonb(private.driver_docs_due(l.driver_id))
    )
    from public.driver_logins l where l.driver_id = driver
  ) end
$$;

-- docs_askable stays callable: the check on driver_logins runs it for whoever writes the row.
revoke all on function private.driver_docs_due(uuid) from public, anon, authenticated;
revoke all on function public.driver_docs_due(), public.driver_login_docs(uuid, text[]), public.driver_login_docs_state(uuid) from public, anon;
grant execute on function public.driver_docs_due(), public.driver_login_docs(uuid, text[]), public.driver_login_docs_state(uuid) to authenticated;

commit;
