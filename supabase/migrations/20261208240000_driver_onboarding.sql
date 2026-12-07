-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- More to ask before the driver app opens: a selfie, a passport or ID card
-- (the driver picks), and a private email address.
--
-- Passport and Selfie become document types: the driver sends a photo and
-- the office checks it in the usual Documents review. The private email is
-- typed in the app and saved on the driver's private details.

begin;

-- ── Passport and Selfie as document types ────────────────────────────────

alter table public.document_submissions drop constraint document_submissions_doc_type_check;
alter table public.document_submissions add constraint document_submissions_doc_type_check check (doc_type in (
    'ID card', 'Passport', 'Driving licence', 'Residence permit', 'VOG certificate', 'BSN registration',
    'KIWA statement', 'NIWO certificate', 'Dangerous goods training', 'Partner badge', 'Selfie'
  ));

alter table public.driver_documents drop constraint driver_documents_doc_type_check;
alter table public.driver_documents add constraint driver_documents_doc_type_check check (doc_type in (
    'ID card', 'Passport', 'Driving licence', 'Residence permit', 'VOG certificate', 'BSN registration',
    'KIWA statement', 'NIWO certificate', 'Dangerous goods training', 'Partner badge', 'Selfie'
  ));

-- A passport number is an identity number too: never stored as a reference.
alter table public.driver_documents drop constraint driver_documents_reference_check;
alter table public.driver_documents add constraint driver_documents_reference_check check (
    reference is null or doc_type not in ('ID card', 'Passport', 'Driving licence', 'Residence permit', 'BSN registration')
  );

create or replace function public.driver_document_submit(doc_type text, partner text, photos text[], note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  p text;
  sent uuid;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if driver_document_submit.doc_type is null or driver_document_submit.doc_type not in (
    'ID card', 'Passport', 'Driving licence', 'Residence permit', 'VOG certificate', 'BSN registration',
    'KIWA statement', 'NIWO certificate', 'Dangerous goods training', 'Partner badge', 'Selfie'
  ) then
    raise exception 'unknown document' using errcode = '22023';
  end if;
  if driver_document_submit.doc_type = 'Partner badge' then
    if not exists (select 1 from public.partners x where x.id = driver_document_submit.partner) then
      raise exception 'unknown partner' using errcode = '22023';
    end if;
  elsif driver_document_submit.partner is not null then
    raise exception 'partner only for a badge' using errcode = '22023';
  end if;
  if coalesce(cardinality(driver_document_submit.photos), 0) not between 1 and 4 then
    raise exception 'one to four photos' using errcode = '22023';
  end if;
  foreach p in array driver_document_submit.photos loop
    if p !~ ('^app/' || me::text || '/[a-z]+-[0-9]+\.(jpg|png|webp)$') then
      raise exception 'wrong photo path' using errcode = '22023';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'driver-documents' and o.name = p) then
      raise exception 'photo not uploaded' using errcode = '22023';
    end if;
  end loop;

  delete from public.document_submissions s
  where s.driver_id = me
    and s.doc_type = driver_document_submit.doc_type
    and s.partner_id is not distinct from driver_document_submit.partner
    and s.status = 'pending';

  insert into public.document_submissions (driver_id, doc_type, partner_id, photos, note)
  values (me, driver_document_submit.doc_type, driver_document_submit.partner, driver_document_submit.photos,
          left(nullif(btrim(driver_document_submit.note), ''), 300))
  returning id into sent;
  return sent;
end;
$$;

-- ── What a login can ask for ─────────────────────────────────────────────

-- "Passport or ID card": either one sent counts. "Private email": typed in the app.
create or replace function private.docs_askable(docs jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select not exists (
    select 1 from jsonb_object_keys(docs) k
    where k not in ('Selfie', 'Passport or ID card', 'Private email',
                    'ID card', 'Passport', 'Driving licence', 'Residence permit', 'VOG certificate', 'BSN registration',
                    'KIWA statement', 'NIWO certificate', 'Dangerous goods training')
  )
$$;

-- The asked items a driver has not done since they were asked. A document
-- counts when a photo of it waits for review or was sent after the ask; the
-- private email when the driver's private details hold one.
create or replace function private.driver_docs_due(me uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(a.key order by a.key), '{}')
  from public.driver_logins l, jsonb_each_text(l.docs_asked) a
  where l.driver_id = me
    and case
      when a.key = 'Private email' then not exists (
        select 1 from public.driver_private p
        where p.driver_id = me and nullif(btrim(p.private_email), '') is not null
      )
      else not exists (
        select 1 from public.document_submissions s
        where s.driver_id = me and s.partner_id is null
          and s.doc_type = any (case when a.key = 'Passport or ID card' then array['Passport', 'ID card'] else array[a.key] end)
          and (s.status = 'pending' or s.submitted_at >= a.value::timestamptz)
      )
    end
$$;

-- For the app: everything the signed-in driver's login asks for (done or not).
create function public.driver_docs_asked()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select array_agg(k order by k)
    from public.driver_logins l, jsonb_object_keys(l.docs_asked) k
    where l.driver_id = private.my_driver_id()
  ), '{}')
$$;

-- For the app: the signed-in driver saves their private email address.
create function public.driver_set_private_email(email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  clean text := lower(btrim(driver_set_private_email.email));
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if clean is null or length(clean) > 254 or clean !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  insert into public.driver_private as p (driver_id, private_email, updated_at)
  values (me, clean, now())
  on conflict (driver_id) do update set private_email = excluded.private_email, updated_at = now();
end;
$$;

revoke all on function public.driver_docs_asked(), public.driver_set_private_email(text) from public, anon;
grant execute on function public.driver_docs_asked(), public.driver_set_private_email(text) to authenticated;

commit;
