-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Photos from files, per document instead of for the whole login.
--
-- The office now chooses for each document whether the driver may pick a
-- photo from the phone or must take it with the app's camera. The list holds
-- the documents (as the login names them, so "Passport or ID card") for which
-- files are allowed; the rest are camera only. A login that allowed files for
-- everything keeps that for every document.

begin;

alter table public.driver_logins
  add column photo_files_docs text[] not null default '{}';

alter table public.driver_logins
  add constraint driver_logins_photo_files_docs_check check (
    photo_files_docs <@ array['Selfie', 'Passport or ID card', 'Driving licence', 'Residence permit', 'VOG certificate',
                              'BSN registration', 'KIWA statement', 'NIWO certificate', 'Dangerous goods training']
  );

update public.driver_logins
set photo_files_docs = array['Selfie', 'Passport or ID card', 'Driving licence', 'Residence permit', 'VOG certificate',
                             'BSN registration', 'KIWA statement', 'NIWO certificate', 'Dangerous goods training']
where photo_files;

drop function public.driver_login_photo_files(uuid, boolean);
drop function public.driver_photo_files();
alter table public.driver_logins drop column photo_files;

-- For the office (Drivers "edit"): the documents the driver may send from files.
create function public.driver_login_photo_files(driver uuid, docs text[])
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
  set photo_files_docs = coalesce((
        select array_agg(distinct d order by d) from unnest(driver_login_photo_files.docs) d where d is not null
      ), '{}')
  where l.driver_id = driver_login_photo_files.driver;
end;
$$;

-- For the office (Drivers "view"): also the documents allowed from files.
create or replace function public.driver_login_docs_state(driver uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.may('drivers', 1) then (
    select jsonb_build_object(
      'asked', coalesce((select jsonb_agg(k order by k) from jsonb_object_keys(l.docs_asked) k), '[]'::jsonb),
      'due', to_jsonb(private.driver_docs_due(l.driver_id)),
      'files', to_jsonb(l.photo_files_docs)
    )
    from public.driver_logins l where l.driver_id = driver
  ) end
$$;

-- For the app: the document types the signed-in driver may send from files
-- ("Passport or ID card" allows both).
create function public.driver_photo_files()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select array_agg(t order by t)
    from public.driver_logins l,
         unnest(l.photo_files_docs) d,
         unnest(case when d = 'Passport or ID card' then array['Passport', 'ID card'] else array[d] end) t
    where l.driver_id = private.my_driver_id()
  ), '{}')
$$;

revoke all on function public.driver_login_photo_files(uuid, text[]), public.driver_photo_files() from public, anon;
grant execute on function public.driver_login_photo_files(uuid, text[]), public.driver_photo_files() to authenticated;

commit;
