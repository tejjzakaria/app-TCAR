-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver app, step 3: hours and pay, documents, calling in sick, and the
-- full Me screen.
--
--   payslips               one payslip per driver per month: the net amount,
--                          the day it was paid, and the file in the private
--                          "payslips" bucket (<driver id>/<yyyy-mm>-<time>.pdf).
--                          Payroll adds them; the driver can open their own.
--   document_submissions   a document the driver photographed in the app (a
--                          renewal, or one we do not have yet). Documents
--                          reviews it: accepting it updates driver_documents.
--                          Photos go to driver-documents under app/<driver id>/.
--   sick_reports           the driver calls in sick: from which day, when they
--                          expect to be back, a note and whether to call back.
--                          Their planned shifts in that time are cancelled
--                          (and put back if they undo it within two hours).
--   driver_logins.shift_reminders   the reminder switch on the Me screen.
--
-- As in steps 1 and 2, a driver account reads and writes only through these
-- functions, which find the driver from auth.uid():
--
--   driver_hours()                                  this week, earlier weeks, payslips
--   driver_documents()                              documents and what they sent
--   driver_document_submit(type, partner, photos, note)
--   driver_document_withdraw(submission)
--   driver_sick_open()                              their current sick report
--   driver_sick_report(starts, back, note, callback)
--   driver_sick_withdraw(report)
--   driver_set_reminders(enabled)
--
-- and driver_me() now also returns the sign-in email, the last digits of the
-- bank account, the licence expiry, the reminder switch and how many
-- documents need them.
--
-- For the office: review_document_submission(...) (Documents, edit).

begin;

-- ── A folder of the signed-in driver ─────────────────────────────────────

-- True when folder is the signed-in driver's id. Storage policies use it;
-- my_driver_id itself is not open to the authenticated role.
create function private.is_my_driver_folder(folder text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select folder is not null and folder = private.my_driver_id()::text
$$;
revoke all on function private.is_my_driver_folder(text) from public, anon;
grant execute on function private.is_my_driver_folder(text) to authenticated;

-- ── Shift reminders ──────────────────────────────────────────────────────

alter table public.driver_logins
  add column shift_reminders boolean not null default true;
comment on column public.driver_logins.shift_reminders is
  'Shift reminders the evening before and an hour before the start (sent once push notifications are on).';

-- ── Payslips ─────────────────────────────────────────────────────────────

create table public.payslips (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  month date not null check (extract(day from month) = 1), -- first day of the month
  net_amount numeric(10, 2) check (net_amount is null or net_amount >= 0),
  paid_on date,
  file_path text not null check (file_path ~ '^[0-9a-f-]{36}/[0-9]{4}-[0-9]{2}-[0-9]+\.(pdf|jpg|png)$'),
  created_at timestamptz not null default now(),
  unique (driver_id, month),
  check (split_part(file_path, '/', 1) = driver_id::text)
);

alter table public.payslips enable row level security;
create policy "Can read" on public.payslips for select to authenticated using ((select private.may('payroll', 1)));
create policy "Can add" on public.payslips for insert to authenticated with check ((select private.may('payroll', 2)));
create policy "Can change" on public.payslips for update to authenticated
  using ((select private.may('payroll', 2))) with check ((select private.may('payroll', 2)));
create policy "Can remove" on public.payslips for delete to authenticated using ((select private.may('payroll', 3)));
revoke all on public.payslips from anon, authenticated;
grant select, insert, update, delete on public.payslips to authenticated;
grant all on public.payslips to service_role;

create trigger audit after insert or update or delete on public.payslips
  for each row execute function private.audit_row();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payslips', 'payslips', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy "Payslips: open" on storage.objects for select to authenticated
  using (bucket_id = 'payslips' and (
    (select private.may('payroll', 1)) or private.is_my_driver_folder((storage.foldername(name))[1])
  ));
create policy "Payslips: upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'payslips' and (select private.may('payroll', 2)));
create policy "Payslips: delete" on storage.objects for delete to authenticated
  using (bucket_id = 'payslips' and (select private.may('payroll', 3)));

-- ── Documents the driver sends ───────────────────────────────────────────

create table public.document_submissions (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  doc_type text not null check (doc_type in (
    'ID card', 'Driving licence', 'Residence permit', 'VOG certificate', 'BSN registration',
    'KIWA statement', 'NIWO certificate', 'Dangerous goods training', 'Partner badge'
  )),
  partner_id text references public.partners (id) on delete cascade,
  -- Objects in driver-documents: app/<driver id>/<side>-<time>.jpg
  photos text[] not null check (cardinality(photos) between 1 and 4),
  note text check (note is null or length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text,
  review_note text check (review_note is null or length(review_note) <= 300),
  check (partner_id is null or doc_type = 'Partner badge'),
  check ((status = 'pending') = (reviewed_at is null))
);
create index on public.document_submissions (driver_id, submitted_at desc);
create index on public.document_submissions (status) where status = 'pending';
-- One document waiting for review per kind; sending it again replaces it.
create unique index document_submissions_one_pending
  on public.document_submissions (driver_id, doc_type, coalesce(partner_id, '')) where status = 'pending';

alter table public.document_submissions enable row level security;
create policy "Can read" on public.document_submissions for select to authenticated
  using ((select private.may('documents', 1)));
create policy "Can change" on public.document_submissions for update to authenticated
  using ((select private.may('documents', 2))) with check ((select private.may('documents', 2)));
create policy "Can remove" on public.document_submissions for delete to authenticated
  using ((select private.may('documents', 3)));
revoke all on public.document_submissions from anon, authenticated;
grant select, update, delete on public.document_submissions to authenticated;
grant all on public.document_submissions to service_role;

create trigger audit after insert or update or delete on public.document_submissions
  for each row execute function private.audit_row();

-- A photo the driver uploaded and may still remove: in their own folder, and
-- not on file as an accepted document.
create function private.my_removable_document_photo(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select split_part(object_name, '/', 1) = 'app'
    and private.is_my_driver_folder(split_part(object_name, '/', 2))
    and not exists (select 1 from public.driver_documents d where d.file_path = object_name)
    and not exists (
      select 1 from public.document_submissions s
      where s.status = 'accepted' and object_name = any (s.photos)
    )
$$;
revoke all on function private.my_removable_document_photo(text) from public, anon;
grant execute on function private.my_removable_document_photo(text) to authenticated;

create policy "Driver documents: drivers upload photos" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'driver-documents'
    and (storage.foldername(name))[1] = 'app'
    and private.is_my_driver_folder((storage.foldername(name))[2])
  );
create policy "Driver documents: drivers see their photos" on storage.objects for select to authenticated
  using (
    bucket_id = 'driver-documents'
    and (storage.foldername(name))[1] = 'app'
    and private.is_my_driver_folder((storage.foldername(name))[2])
  );
create policy "Driver documents: drivers remove their photos" on storage.objects for delete to authenticated
  using (bucket_id = 'driver-documents' and private.my_removable_document_photo(name));

-- Documents (edit) accepts or rejects what a driver sent. Accepting puts the
-- document on file (the first photo is its file) with the dates the reviewer
-- read off it. Runs as the reviewer, so their access applies.
create function public.review_document_submission(
  submission uuid,
  accept boolean,
  expires_on date default null,
  issued_on date default null,
  note text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  s public.document_submissions;
  who text := coalesce(auth.jwt() ->> 'email', 'office');
  why text := nullif(btrim(review_document_submission.note), '');
begin
  select * into s from public.document_submissions where id = submission for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if s.status <> 'pending' then
    raise exception 'already reviewed' using errcode = '55000';
  end if;
  if review_document_submission.expires_on is not null and review_document_submission.issued_on is not null
     and review_document_submission.expires_on < review_document_submission.issued_on then
    raise exception 'expires before issued' using errcode = '22023';
  end if;

  if accept then
    insert into public.driver_documents as d (driver_id, doc_type, partner_id, expires_on, issued_on, uploaded, file_path)
    values (s.driver_id, s.doc_type, s.partner_id, review_document_submission.expires_on,
            review_document_submission.issued_on, true, s.photos[1])
    on conflict on constraint driver_documents_one_per_type do update
      set expires_on = excluded.expires_on,
          issued_on = coalesce(excluded.issued_on, d.issued_on),
          uploaded = true,
          file_path = excluded.file_path,
          renewal_requested_at = null,
          requested_on = null;
  end if;

  update public.document_submissions
  set status = case when accept then 'accepted' else 'rejected' end,
      reviewed_at = now(),
      reviewed_by = who,
      review_note = left(why, 300)
  where id = submission;
end;
$$;
revoke all on function public.review_document_submission(uuid, boolean, date, date, text) from public, anon;
grant execute on function public.review_document_submission(uuid, boolean, date, date, text) to authenticated;

-- ── Sick reports ─────────────────────────────────────────────────────────

create table public.sick_reports (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  starts_on date not null,
  -- When they expect to be back: not sure, the next day, in 2–3 days, next week.
  back text not null check (back in ('unsure', 'next_day', 'days', 'week')),
  back_on date, -- the first day they expect to work again; null when not sure
  note text check (note is null or length(note) <= 500),
  callback boolean not null default false,
  released uuid[] not null default '{}', -- the planned shifts it cancelled
  created_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  handled_at timestamptz,
  handled_by text,
  check (back_on is null or back_on > starts_on)
);
create index on public.sick_reports (driver_id, created_at desc);
create index on public.sick_reports (created_at desc) where withdrawn_at is null;

alter table public.sick_reports enable row level security;
create policy "Can read" on public.sick_reports for select to authenticated
  using ((select private.may('planning', 1)) or (select private.may('leave', 1)));
create policy "Can change" on public.sick_reports for update to authenticated
  using ((select private.may('planning', 2))) with check ((select private.may('planning', 2)));
revoke all on public.sick_reports from anon, authenticated;
grant select, update on public.sick_reports to authenticated;
grant all on public.sick_reports to service_role;

create trigger audit after insert or update or delete on public.sick_reports
  for each row execute function private.audit_row();

-- ── Documents: what needs the driver ─────────────────────────────────────

-- A document needs the driver when it expired, expires within 30 days, is
-- missing, or the office asked for a new one, and nothing for it is waiting
-- for review.
create function private.driver_doc_needs(d public.driver_documents, today date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
      not d.uploaded
      or d.renewal_requested_at is not null
      or (d.expires_on is not null and d.expires_on <= today + 30)
    )
    and not exists (
      select 1 from public.document_submissions s
      where s.driver_id = d.driver_id
        and s.doc_type = d.doc_type
        and s.partner_id is not distinct from d.partner_id
        and s.status = 'pending'
    )
$$;
revoke all on function private.driver_doc_needs(public.driver_documents, date) from public, anon, authenticated;

-- ── The signed-in driver, with what the Me screen shows ──────────────────

create or replace function public.driver_me()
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
      ),
      'email', (
        select coalesce(l.email, u.email)
        from public.driver_logins l
        left join auth.users u on u.id = l.user_id
        where l.user_id = auth.uid()
      ),
      'iban_last4', (select v.iban_last4 from public.driver_private v where v.driver_id = d.id),
      'licence_expires', (
        select x.expires_on from public.driver_documents x
        where x.driver_id = d.id and x.doc_type = 'Driving licence' and x.uploaded
      ),
      'shift_reminders', coalesce((select l.shift_reminders from public.driver_logins l where l.user_id = auth.uid()), true),
      'docs_attention', (
        select count(*) from public.driver_documents x
        where x.driver_id = d.id and private.driver_doc_needs(x, today)
      )
    )
    from public.drivers d
    where d.id = me
  );
end;
$$;

create function public.driver_set_reminders(enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.my_driver_id() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update public.driver_logins set shift_reminders = coalesce(driver_set_reminders.enabled, true)
  where user_id = auth.uid();
  return coalesce(driver_set_reminders.enabled, true);
end;
$$;

-- ── Hours and pay ────────────────────────────────────────────────────────

-- Hours per worked shift between two days: the confirmed or imported shifts,
-- plus clocked shifts the office has not confirmed yet (never approved).
create function private.driver_day_hours(me uuid, from_day date, to_day date)
returns table (day date, hours numeric, approved boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.work_date,
         coalesce(s.hours, greatest(0, round(((extract(epoch from (s.ends_at - s.starts_at)) / 60 - s.break_minutes) / 60)::numeric, 2))),
         s.approved
  from public.shifts s
  where s.driver_id = me
    and s.work_date between from_day and to_day
    and (s.hours is not null or (s.starts_at is not null and s.ends_at is not null))
  union all
  select ps.day,
         greatest(0, round(((extract(epoch from (k.clock_out_at - k.clock_in_at)) / 60 - coalesce(k.break_minutes, 0)) / 60)::numeric, 2)),
         false
  from public.plan_shifts ps
  join public.shift_clocks k on k.plan_shift_id = ps.id
  where ps.driver_id = me
    and ps.day between from_day and to_day
    and ps.status = 'planned'
    and k.clock_out_at is not null
$$;
revoke all on function private.driver_day_hours(uuid, date, date) from public, anon, authenticated;

-- This week per day, the eight weeks before it, the contract hours and the
-- last twelve payslips. A week is "pending" until every shift in it is
-- approved, then "approved", and "paid" once the payroll period with its last
-- worked day has been exported or closed.
create function public.driver_hours()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  today date := private.nl_today();
  monday date := today - (extract(isodow from today)::int - 1);
begin
  if me is null then
    return null;
  end if;
  return jsonb_build_object(
    'today', today,
    'week_start', monday,
    'contract_hours', (
      select c.hours_per_week from public.driver_contracts c
      where c.driver_id = me and c.starts_on <= today and (c.ends_on is null or c.ends_on >= today)
      order by c.starts_on desc
      limit 1
    ),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object('day', x.day, 'hours', x.hours, 'approved', x.approved) order by x.day), '[]'::jsonb)
      from (
        select h.day, sum(h.hours) as hours, bool_and(h.approved) as approved
        from private.driver_day_hours(me, monday, monday + 6) h
        group by h.day
      ) x
    ),
    'weeks', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'week_start', w.week_start,
          'hours', w.hours,
          'status', case
            when not w.approved then 'pending'
            when exists (
              select 1 from public.payroll_periods p
              where p.status in ('Exported', 'Closed') and w.last_day between p.starts_on and p.ends_on
            ) then 'paid'
            else 'approved'
          end
        ) order by w.week_start desc), '[]'::jsonb)
      from (
        select h.day - (extract(isodow from h.day)::int - 1) as week_start,
               sum(h.hours) as hours,
               bool_and(h.approved) as approved,
               max(h.day) as last_day
        from private.driver_day_hours(me, monday - 56, monday + 6) h
        group by 1
      ) w
    ),
    'payslips', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', p.id, 'month', p.month, 'net', p.net_amount, 'paid_on', p.paid_on, 'path', p.file_path
        ) order by p.month desc), '[]'::jsonb)
      from (select * from public.payslips s where s.driver_id = me order by s.month desc limit 12) p
    )
  );
end;
$$;

-- ── Documents ────────────────────────────────────────────────────────────

create function public.driver_documents()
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
  return jsonb_build_object(
    'today', today,
    'docs', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', d.id,
          'type', d.doc_type,
          'partner_id', d.partner_id,
          'partner', p.name,
          'expires_on', d.expires_on,
          'issued_on', d.issued_on,
          'uploaded', d.uploaded,
          'requested', d.renewal_requested_at is not null,
          'needs', private.driver_doc_needs(d, today)
        ) order by d.expires_on nulls last, d.doc_type), '[]'::jsonb)
      from public.driver_documents d
      left join public.partners p on p.id = d.partner_id
      where d.driver_id = me
    ),
    -- Waiting for review, and what was reviewed in the last two weeks.
    'sent', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id,
          'type', s.doc_type,
          'partner_id', s.partner_id,
          'partner', p.name,
          'status', s.status,
          'submitted_at', s.submitted_at,
          'reviewed_at', s.reviewed_at,
          'review_note', s.review_note
        ) order by s.submitted_at desc), '[]'::jsonb)
      from public.document_submissions s
      left join public.partners p on p.id = s.partner_id
      where s.driver_id = me
        and (s.status = 'pending' or s.reviewed_at > now() - interval '14 days')
    ),
    -- Partners they have a badge for, or work for now (for a new badge).
    'partners', (
      select coalesce(jsonb_agg(distinct jsonb_build_object('id', p.id, 'name', p.name)), '[]'::jsonb)
      from public.partners p
      where exists (select 1 from public.driver_documents d where d.driver_id = me and d.partner_id = p.id)
         or exists (
           select 1 from public.placements pl join public.depots dp on dp.id = pl.depot_id
           where pl.driver_id = me and dp.partner_id = p.id and (pl.ends_on is null or pl.ends_on >= today)
         )
    )
  );
end;
$$;

-- Sends photos of a document for review. The photos must already be uploaded
-- to the driver's own folder. Replaces what was waiting for the same document.
create function public.driver_document_submit(doc_type text, partner text, photos text[], note text default null)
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
    'ID card', 'Driving licence', 'Residence permit', 'VOG certificate', 'BSN registration',
    'KIWA statement', 'NIWO certificate', 'Dangerous goods training', 'Partner badge'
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

-- Takes back what they sent while it waits for review. Returns the photos,
-- for the app to remove.
create function public.driver_document_withdraw(submission uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  gone text[];
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from public.document_submissions s
  where s.id = submission and s.driver_id = me and s.status = 'pending'
  returning s.photos into gone;
  if gone is null then
    raise exception 'already reviewed' using errcode = '55000';
  end if;
  return gone;
end;
$$;

-- ── Calling in sick ──────────────────────────────────────────────────────

create function private.sick_report_json(r public.sick_reports)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id,
    'starts_on', r.starts_on,
    'back', r.back,
    'back_on', r.back_on,
    'note', r.note,
    'callback', r.callback,
    'created_at', r.created_at,
    'handled', r.handled_at is not null,
    'can_undo', r.withdrawn_at is null and r.handled_at is null and r.created_at > now() - interval '2 hours',
    'released', (
      select coalesce(jsonb_agg(jsonb_build_object('day', s.day, 'route', s.route, 'depot', dp.city) order by s.day), '[]'::jsonb)
      from public.plan_shifts s
      join public.depots dp on dp.id = s.depot_id
      where s.id = any (r.released)
    )
  )
$$;
revoke all on function private.sick_report_json(public.sick_reports) from public, anon, authenticated;

-- The report that covers today or a later day, when there is one.
create function public.driver_sick_open()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  today date := private.nl_today();
  r public.sick_reports;
begin
  if me is null then
    return null;
  end if;
  select * into r from public.sick_reports s
  where s.driver_id = me
    and s.withdrawn_at is null
    and (s.starts_on >= today or s.back_on is null or s.back_on > today)
    -- "Not sure yet" stays open for a week, then the office has it.
    and (s.back_on is not null or s.starts_on > today - 7)
  order by s.created_at desc
  limit 1;
  if not found then
    return null;
  end if;
  return private.sick_report_json(r);
end;
$$;

-- Calls in sick from a day (today up to two weeks ahead). Planned shifts until
-- they expect to be back (only the first day when not sure) are cancelled,
-- except a shift they already clocked in for.
create function public.driver_sick_report(starts date, back text, note text default null, callback boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  today date := private.nl_today();
  back_day date;
  freed uuid[];
  r public.sick_reports;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if starts is null or starts < today or starts > today + 14 then
    raise exception 'day out of range' using errcode = '22023';
  end if;
  back_day := case driver_sick_report.back
    when 'unsure' then null
    when 'next_day' then starts + 1
    when 'days' then starts + 2
    when 'week' then starts + (8 - extract(isodow from starts)::int)
  end;
  if driver_sick_report.back is null or driver_sick_report.back not in ('unsure', 'next_day', 'days', 'week') then
    raise exception 'unknown return' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.sick_reports s
    where s.driver_id = me and s.withdrawn_at is null and s.starts_on = starts
  ) then
    raise exception 'already reported' using errcode = '23505';
  end if;

  with freed_rows as (
    update public.plan_shifts s
    set status = 'cancelled'
    where s.driver_id = me
      and s.status = 'planned'
      and s.day between starts and coalesce(back_day - 1, starts)
      and not exists (select 1 from public.shift_clocks k where k.plan_shift_id = s.id)
    returning s.id
  )
  select coalesce(array_agg(id), '{}') into freed from freed_rows;

  insert into public.sick_reports (driver_id, starts_on, back, back_on, note, callback, released)
  values (me, starts, driver_sick_report.back, back_day,
          left(nullif(btrim(driver_sick_report.note), ''), 500), coalesce(driver_sick_report.callback, false), freed)
  returning * into r;
  return private.sick_report_json(r);
end;
$$;

-- "I sent this by mistake": within two hours and before the office handled
-- it. The cancelled shifts go back on the plan.
create function public.driver_sick_withdraw(report uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  r public.sick_reports;
  s uuid;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into r from public.sick_reports x where x.id = report and x.driver_id = me for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if r.withdrawn_at is not null or r.handled_at is not null or r.created_at <= now() - interval '2 hours' then
    raise exception 'too late' using errcode = '55000';
  end if;
  update public.sick_reports set withdrawn_at = now() where id = r.id;
  foreach s in array r.released loop
    begin
      update public.plan_shifts set status = 'planned' where id = s and status = 'cancelled';
    exception when unique_violation then
      null; -- planned again in the meantime: leave it to the planner
    end;
  end loop;
end;
$$;

-- ── Access ───────────────────────────────────────────────────────────────

revoke all on function
  public.driver_set_reminders(boolean),
  public.driver_hours(),
  public.driver_documents(),
  public.driver_document_submit(text, text, text[], text),
  public.driver_document_withdraw(uuid),
  public.driver_sick_open(),
  public.driver_sick_report(date, text, text, boolean),
  public.driver_sick_withdraw(uuid)
from public, anon;
grant execute on function
  public.driver_set_reminders(boolean),
  public.driver_hours(),
  public.driver_documents(),
  public.driver_document_submit(text, text, text[], text),
  public.driver_document_withdraw(uuid),
  public.driver_sick_open(),
  public.driver_sick_report(date, text, text, boolean),
  public.driver_sick_withdraw(uuid)
to authenticated;

commit;
