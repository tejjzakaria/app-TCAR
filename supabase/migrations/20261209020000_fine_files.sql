-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Traffic fines from Quick add → Upload document (decided 2026-12-08). The
-- office drops a fine PDF (CJIB decision, municipal parking fine); the portal
-- reads it, finds who had the van that day and records the fine on that
-- driver after the office confirms. The fine keeps its PDF.
--
--   driver_charges.file_path    the fine's PDF (or photo) in the
--                               driver-documents bucket: fines/<charge id>.pdf
--   driver_charges.occurred_at  the time of the offence, as printed
--
-- Fine files are opened by people who can see Deductions, not only by those
-- who can edit Documents.

begin;

alter table public.driver_charges
  add column file_path text check (file_path is null or file_path ~ '^fines/[0-9a-f-]{36}\.(pdf|jpg|png)$'),
  add column occurred_at time;
comment on column public.driver_charges.file_path is 'The fine itself (PDF or photo) in the driver-documents bucket: fines/<charge id>.<ext>.';
comment on column public.driver_charges.occurred_at is 'Time of the offence, as written on the fine.';

create policy "Deductions: open fine files" on storage.objects for select to authenticated
  using (bucket_id = 'driver-documents' and name like 'fines/%' and (select private.may('deductions', 1)));

commit;
