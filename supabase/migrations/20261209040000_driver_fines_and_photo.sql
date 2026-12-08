-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver app: a Fines page and the profile photo (decided 2026-12-08).
--
--   Fines     the driver sees their fines and charges (amount, what was
--             deducted, the fine's PDF) and can dispute an open one with a
--             reason. Disputing sets the charge to Disputed, which stops it
--             being deducted until the office decides (Waived, or back to Open).
--   Photo     the selfie the office accepted in the Documents review is the
--             driver's profile picture, in the app and in the portal.
--
--   driver_charges.disputed_at, dispute_reason   the driver's dispute
--   public.driver_fines()                        the signed-in driver's charges
--   public.driver_fine_dispute(charge, reason)   disputes one of them
--   public.driver_photo()                        their accepted selfie's file
--
-- Storage (driver-documents bucket): a driver may open the files of their own
-- fines; everyone who can see Drivers may open accepted selfies.

begin;

alter table public.driver_charges
  add column disputed_at timestamptz,
  add column dispute_reason text check (dispute_reason is null or length(dispute_reason) <= 1000);
comment on column public.driver_charges.disputed_at is 'When the driver disputed it in the app.';
comment on column public.driver_charges.dispute_reason is 'Why the driver disputes it, in their words.';

-- ── Fines in the app ─────────────────────────────────────────────────────

create function public.driver_fines()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'kind', c.kind,
      'occurred_on', c.occurred_on,
      'occurred_at', to_char(c.occurred_at, 'HH24:MI'),
      'amount', c.amount,
      'paid', coalesce((select sum(p.amount) from public.driver_charge_payments p where p.charge_id = c.id), 0),
      'status', c.status,
      'description', c.description,
      'location', c.location,
      'plate', coalesce(c.plate, v.plate),
      'reference', c.reference,
      'due_on', c.due_on,
      'file_path', c.file_path,
      'disputed_at', c.disputed_at,
      'dispute_reason', c.dispute_reason
    ) order by c.occurred_on desc nulls last, c.created_at desc), '[]'::jsonb)
  from public.driver_charges c
  left join public.vehicles v on v.id = c.vehicle_id
  where c.driver_id = private.my_driver_id()
$$;

create function public.driver_fine_dispute(charge uuid, reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  why text := nullif(btrim(driver_fine_dispute.reason), '');
  c public.driver_charges;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if why is null or length(why) < 5 then
    raise exception 'reason needed' using errcode = '22023';
  end if;
  select * into c from public.driver_charges x where x.id = driver_fine_dispute.charge and x.driver_id = me for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if c.status not in ('Open', 'Deducting') then
    raise exception 'cannot dispute' using errcode = '55000';
  end if;
  update public.driver_charges
  set status = 'Disputed', disputed_at = now(), dispute_reason = left(why, 1000)
  where id = c.id;
end;
$$;

-- A fine's file the signed-in driver may open: one of their own fines.
create function private.is_my_fine_file(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.driver_charges c
    where c.file_path = object_name and c.driver_id = private.my_driver_id()
  )
$$;
revoke all on function private.is_my_fine_file(text) from public, anon;
grant execute on function private.is_my_fine_file(text) to authenticated;

create policy "Driver documents: drivers open their fines" on storage.objects for select to authenticated
  using (bucket_id = 'driver-documents' and name like 'fines/%' and private.is_my_fine_file(name));

-- ── Profile photo ────────────────────────────────────────────────────────

create function public.driver_photo()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select d.file_path from public.driver_documents d
  where d.driver_id = private.my_driver_id() and d.doc_type = 'Selfie' and d.uploaded and d.file_path is not null
  limit 1
$$;

-- An accepted selfie (the profile photo), for everyone who can see Drivers.
create function private.is_profile_photo(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.driver_documents d
    where d.doc_type = 'Selfie' and d.uploaded and d.file_path = object_name
  )
$$;
revoke all on function private.is_profile_photo(text) from public, anon;
grant execute on function private.is_profile_photo(text) to authenticated;

create policy "Drivers: open profile photos" on storage.objects for select to authenticated
  using (bucket_id = 'driver-documents' and (select private.may('drivers', 1)) and private.is_profile_photo(name));

revoke all on function public.driver_fines(), public.driver_fine_dispute(uuid, text), public.driver_photo() from public, anon;
grant execute on function public.driver_fines(), public.driver_fine_dispute(uuid, text), public.driver_photo()
  to authenticated, service_role;

commit;
