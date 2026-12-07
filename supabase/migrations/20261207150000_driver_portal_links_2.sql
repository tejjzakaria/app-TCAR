-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver app ↔ portal, part 2.
--
--   1. Office texts: the driver app's deadlines and WhatsApp number come from
--      Settings → Company instead of the code (company_settings).
--   2. App use: when a driver last opened the app (driver_app_seen, written
--      by driver_seen()), shown on the driver page and the drivers list.
--   3. Notifications for staff: which drivers have notifications on, the
--      reminder switch, and what was sent or failed (driver_push_status).
--   4. Messages to drivers: the office sends a text to one driver or a group
--      (driver_messages, send_driver_message). Drivers read them on Today;
--      phones with notifications get a push.
--   5. Planning sees the van check of a planned shift (live clock view).
--   6. Documents keep every photo of an accepted document (driver_documents.photos).

begin;

-- ── 1. Office texts ──────────────────────────────────────────────────────

alter table public.company_settings
  add column whatsapp text check (whatsapp is null or length(whatsapp) <= 40),
  add column hours_deadline_day smallint not null default 2 check (hours_deadline_day between 1 and 7), -- ISO day, 1 = Monday
  add column hours_deadline_time time not null default '12:00',
  add column sick_report_before time not null default '06:00',
  add column swap_notice_hours smallint not null default 48 check (swap_notice_hours between 0 and 336),
  add column doc_review_days smallint not null default 1 check (doc_review_days between 0 and 14);

-- What the driver app says about the office: contact and deadlines.
create function private.driver_office()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', c.name,
    'phone', c.phone,
    'whatsapp', coalesce(nullif(btrim(c.whatsapp), ''), c.phone),
    'email', c.email,
    'hours_day', c.hours_deadline_day,
    'hours_time', to_char(c.hours_deadline_time, 'HH24:MI'),
    'sick_before', to_char(c.sick_report_before, 'HH24:MI'),
    'swap_hours', c.swap_notice_hours,
    'review_days', c.doc_review_days
  )
  from public.company_settings c
  where c.id = 1
$$;
revoke all on function private.driver_office() from public, anon, authenticated;

-- ── 2. When a driver last opened the app ─────────────────────────────────

-- Kept apart from driver_logins so opening the app does not fill the activity log.
create table public.driver_app_seen (
  driver_id uuid primary key references public.drivers (id) on delete cascade,
  last_seen_at timestamptz not null default now()
);
alter table public.driver_app_seen enable row level security;
revoke all on public.driver_app_seen from anon, authenticated;
grant all on public.driver_app_seen to service_role;

-- Called by the app on every screen; writes at most every five minutes.
create function public.driver_seen()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
begin
  if me is null then
    return;
  end if;
  insert into public.driver_app_seen as s (driver_id) values (me)
  on conflict (driver_id) do update set last_seen_at = now()
  where s.last_seen_at < now() - interval '5 minutes';
end;
$$;

-- The driver page: login, last opened, phones with notifications and the reminder switch.
drop function public.driver_app_status(uuid);
create function public.driver_app_status(driver uuid)
returns table (
  invited_at timestamptz,
  email text,
  last_sign_in_at timestamptz,
  last_seen_at timestamptz,
  phones int,
  reminders boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select l.invited_at, lower(u.email), u.last_sign_in_at,
         (select s.last_seen_at from public.driver_app_seen s where s.driver_id = l.driver_id),
         (select count(*)::int from public.push_subscriptions p where p.driver_id = l.driver_id),
         coalesce(l.shift_reminders, true)
  from public.driver_logins l
  join auth.users u on u.id = l.user_id
  where l.driver_id = driver_app_status.driver
    and private.may('drivers', 1)
$$;

-- The drivers list: who has the app, when they last opened it, notifications on.
create function public.driver_app_overview()
returns table (driver_id uuid, invited_at timestamptz, last_seen_at timestamptz, phones int)
language sql
stable
security definer
set search_path = ''
as $$
  select l.driver_id, l.invited_at,
         coalesce((select s.last_seen_at from public.driver_app_seen s where s.driver_id = l.driver_id),
                  (select u.last_sign_in_at from auth.users u where u.id = l.user_id)),
         (select count(*)::int from public.push_subscriptions p where p.driver_id = l.driver_id)
  from public.driver_logins l
  where private.may('drivers', 1)
$$;

-- ── 3. Notifications, for staff ──────────────────────────────────────────

-- The last 20 notifications for a driver and what happened to them:
-- sent, waiting, retrying (failed, tried again soon) or failed (gave up).
create function public.driver_push_status(driver uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.may('drivers', 1) then coalesce((
    select jsonb_agg(jsonb_build_object(
        'kind', q.kind,
        'at', coalesce(q.sent_at, q.claimed_at, q.send_after),
        'status', case
          when q.sent_at is not null then 'sent'
          when q.attempts >= 5 then 'failed'
          when q.error is not null then 'retrying'
          else 'waiting'
        end,
        'error', case when q.sent_at is null then q.error end
      ) order by q.created_at desc)
    from (
      select * from public.push_queue x
      where x.driver_id = driver_push_status.driver and x.kind <> 'welcome'
      order by x.created_at desc
      limit 20
    ) q
  ), '[]'::jsonb) end
$$;

-- ── 4. Messages to drivers ───────────────────────────────────────────────

create table public.driver_messages (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 1000),
  -- One send to several drivers shares a batch.
  batch_id uuid not null,
  -- Who it went to, in words: a driver's name, "Everyone", a depot, a day.
  audience text check (audience is null or length(audience) <= 200),
  sent_by text not null,
  sent_at timestamptz not null default now(),
  read_at timestamptz
);
create index on public.driver_messages (driver_id, sent_at desc);
create index on public.driver_messages (batch_id);
create index on public.driver_messages (sent_at desc);

alter table public.driver_messages enable row level security;
create policy "Can read" on public.driver_messages for select to authenticated
  using ((select private.may('drivers', 1)) or (select private.may('planning', 1)));
-- Sent only through send_driver_message; drivers read through driver_messages().
revoke all on public.driver_messages from anon, authenticated;
grant select on public.driver_messages to authenticated;
grant all on public.driver_messages to service_role;

alter table public.push_queue drop constraint push_queue_kind_check;
alter table public.push_queue add constraint push_queue_kind_check check (kind in (
  'reminder_evening', 'reminder_soon', 'week_published',
  'shift_added', 'shift_changed', 'shift_cancelled',
  'doc_rejected', 'doc_accepted', 'doc_expiring',
  'hours_approved', 'payslip', 'welcome', 'message'
));

-- Sends a message to drivers who have the app:
--   audience 'driver'  one driver (target)
--   audience 'all'     everyone who works with us now
--   audience 'depot'   everyone placed at a depot now
--   audience 'day'     everyone planned on a day (at one depot, or all)
-- Returns how many drivers got it.
create function public.send_driver_message(
  body text,
  audience text,
  target uuid default null,
  depot text default null,
  on_day date default null,
  label text default null
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := private.nl_today();
  text_ text := btrim(coalesce(send_driver_message.body, ''));
  batch uuid := gen_random_uuid();
  who text := coalesce(auth.jwt() ->> 'email', 'office');
  office text := (select c.name from public.company_settings c where c.id = 1);
  n int;
begin
  if not (private.may('drivers', 2) or private.may_plan_all(2)) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if length(text_) = 0 or length(text_) > 1000 then
    raise exception 'Message is empty or too long.' using errcode = '22023';
  end if;
  if audience not in ('driver', 'all', 'depot', 'day')
     or (audience = 'driver' and target is null)
     or (audience = 'depot' and depot is null)
     or (audience = 'day' and on_day is null) then
    raise exception 'Unknown audience.' using errcode = '22023';
  end if;

  with recipients as (
    select distinct l.driver_id
    from public.driver_logins l
    join public.drivers d on d.id = l.driver_id
    where d.employment in ('Onboarding', 'Active')
      and case audience
        when 'driver' then l.driver_id = target
        when 'all' then true
        when 'depot' then exists (
          select 1 from public.placements pl
          where pl.driver_id = l.driver_id and pl.depot_id = send_driver_message.depot
            and pl.starts_on <= today and (pl.ends_on is null or pl.ends_on >= today))
        when 'day' then exists (
          select 1 from public.plan_shifts ps
          where ps.driver_id = l.driver_id and ps.day = on_day and ps.status <> 'cancelled'
            and (send_driver_message.depot is null or ps.depot_id = send_driver_message.depot))
      end
  ), sent as (
    insert into public.driver_messages (driver_id, body, batch_id, audience, sent_by)
    select r.driver_id, text_, batch, left(nullif(btrim(label), ''), 200), who from recipients r
    returning id, driver_id
  ), pushed as (
    insert into public.push_queue (driver_id, kind, data)
    select s.driver_id, 'message', jsonb_build_object('id', s.id, 'body', left(text_, 300), 'from', office)
    from sent s
    where private.push_has_phone(s.driver_id)
    returning 1
  )
  select count(*) into n from sent;

  if n > 0 then
    perform private.push_kick();
  end if;
  return n;
end;
$$;

-- The signed-in driver's messages of the last 60 days, newest first.
create function public.driver_messages()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'body', m.body, 'sent_at', m.sent_at, 'read', m.read_at is not null
    ) order by m.sent_at desc), '[]'::jsonb)
  from public.driver_messages m
  where m.driver_id = private.my_driver_id()
    and m.sent_at > now() - interval '60 days'
$$;

create function public.driver_message_read(ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.driver_messages m set read_at = now()
  where m.id = any (driver_message_read.ids)
    and m.driver_id = private.my_driver_id()
    and m.read_at is null
$$;

-- driver_me with the office's settings and the number of unread messages.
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
      'office', private.driver_office(),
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
      ),
      'unread_messages', (
        select count(*) from public.driver_messages m
        where m.driver_id = d.id and m.read_at is null and m.sent_at > now() - interval '60 days'
      )
    )
    from public.drivers d
    where d.id = me
  );
end;
$$;

-- ── 5. Planning sees the van check ───────────────────────────────────────

create policy "Planning can read" on public.van_checks for select to authenticated
  using ((select private.may('planning', 1)));

-- ── 6. Documents keep every photo ────────────────────────────────────────

alter table public.driver_documents add column photos text[];

create or replace function public.review_document_submission(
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
    insert into public.driver_documents as d (driver_id, doc_type, partner_id, expires_on, issued_on, uploaded, file_path, photos)
    values (s.driver_id, s.doc_type, s.partner_id, review_document_submission.expires_on,
            review_document_submission.issued_on, true, s.photos[1], s.photos)
    on conflict on constraint driver_documents_one_per_type do update
      set expires_on = excluded.expires_on,
          issued_on = coalesce(excluded.issued_on, d.issued_on),
          uploaded = true,
          file_path = excluded.file_path,
          photos = excluded.photos,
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

-- ── Access ───────────────────────────────────────────────────────────────

revoke all on function
  public.driver_seen(),
  public.driver_app_status(uuid),
  public.driver_app_overview(),
  public.driver_push_status(uuid),
  public.send_driver_message(text, text, uuid, text, date, text),
  public.driver_messages(),
  public.driver_message_read(uuid[])
from public, anon;
grant execute on function
  public.driver_seen(),
  public.driver_app_status(uuid),
  public.driver_app_overview(),
  public.driver_push_status(uuid),
  public.send_driver_message(text, text, uuid, text, date, text),
  public.driver_messages(),
  public.driver_message_read(uuid[])
to authenticated;
grant execute on function public.driver_app_status(uuid) to service_role;

commit;
