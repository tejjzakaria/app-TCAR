-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver app, step 4: push notifications.
--
--   push_subscriptions   one row per phone (or browser) that turned
--                        notifications on: the Web Push endpoint and its keys.
--   push_queue           what is waiting to go out. Triggers and a timer fill
--                        it; the push-send Edge Function drains it.
--   private.push_settings   the VAPID key pair (made by push-send on its first
--                        run) and the address of push-send. Never readable
--                        by drivers or the office.
--
-- What a driver hears about:
--
--   reminder_evening   at 19:00 the evening before a shift     (Me: shift reminders)
--   reminder_soon      an hour before the shift, if not clocked in (Me: shift reminders)
--   week_published     the week's schedule is out
--   shift_added / shift_changed / shift_cancelled
--                      the office changes a shift in a published week; changes
--                      within two minutes go out as one message
--   doc_rejected / doc_accepted   Documents reviewed what they sent
--   doc_expiring       30, 14, 7, 1 and 0 days before a document expires
--   hours_approved     hours of a week approved (one message per week)
--   payslip            a new payslip
--   welcome            right after turning notifications on
--
-- A timer (pg_cron, every minute) adds the reminders and calls push-send
-- through pg_net when something is due. Triggers that need an answer at once
-- (a review, a payslip, a published week) call it straight away too.
--
-- For drivers:   driver_push_key(), driver_push_subscribe(...), driver_push_unsubscribe(endpoint)
-- For push-send: push_setup(keys, public_key, send_url), push_vapid(),
--                push_claim(max), push_finish(results)   (service role only)

begin;

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ── Settings ─────────────────────────────────────────────────────────────

create table private.push_settings (
  id boolean primary key default true check (id),
  vapid jsonb,        -- {publicKey, privateKey} as JWK
  public_key text,    -- the same public key, raw and base64url, for the browser
  send_url text check (send_url is null or send_url ~ '^https://'),
  created_at timestamptz not null default now()
);
insert into private.push_settings default values;
revoke all on private.push_settings from public, anon, authenticated;

-- ── Phones ───────────────────────────────────────────────────────────────

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 40 and 200),
  auth text not null check (length(auth) between 10 and 100),
  locale text not null default 'nl' check (locale in ('en', 'nl')),
  user_agent text check (user_agent is null or length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index on public.push_subscriptions (driver_id);

alter table public.push_subscriptions enable row level security;
-- Written only through the driver_push_* functions and push-send.
revoke all on public.push_subscriptions from anon, authenticated;
grant all on public.push_subscriptions to service_role;

-- ── Queue ────────────────────────────────────────────────────────────────

create table public.push_queue (
  id bigint generated always as identity primary key,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  kind text not null check (kind in (
    'reminder_evening', 'reminder_soon', 'week_published',
    'shift_added', 'shift_changed', 'shift_cancelled',
    'doc_rejected', 'doc_accepted', 'doc_expiring',
    'hours_approved', 'payslip', 'welcome'
  )),
  data jsonb not null default '{}'::jsonb,
  -- Never send the same thing twice (a reminder, a published week).
  dedupe_key text unique,
  -- Fold changes into the message that is still waiting (a shift, a week's hours).
  coalesce_key text,
  send_after timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  attempts int not null default 0,
  error text,
  created_at timestamptz not null default now()
);
create index push_queue_due on public.push_queue (send_after) where sent_at is null;
create unique index push_queue_waiting on public.push_queue (coalesce_key)
  where sent_at is null and claimed_at is null;
create index on public.push_queue (driver_id);

alter table public.push_queue enable row level security;
revoke all on public.push_queue from anon, authenticated;
grant all on public.push_queue to service_role;

-- ── Helpers ──────────────────────────────────────────────────────────────

-- True when the driver has at least one phone that takes notifications.
create function private.push_has_phone(driver uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.push_subscriptions p where p.driver_id = driver)
$$;

-- Ask push-send to drain the queue now (no-op until push-send has run once).
create function private.push_kick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  url text;
begin
  select s.send_url into url from private.push_settings s;
  if url is null then
    return;
  end if;
  perform net.http_post(
    url := url,
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;

-- A planned shift as the message shows it.
create function private.push_shift_json(s public.plan_shifts)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'day', s.day,
    'starts_at', to_char(s.starts_at, 'HH24:MI'),
    'ends_at', to_char(s.ends_at, 'HH24:MI'),
    'route', s.route,
    'depot', (select dp.city from public.depots dp where dp.id = s.depot_id)
  )
$$;

-- True for a day in a published week that has not passed yet.
create function private.push_day_live(d date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select d >= private.nl_today() and exists (
    select 1 from public.plan_weeks w
    where w.week_start = d - (extract(isodow from d)::int - 1) and w.published_at is not null
  )
$$;

-- ── Week published ───────────────────────────────────────────────────────

create function private.push_on_week()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.published_at is null or (tg_op = 'UPDATE' and old.published_at is not null) then
    return null;
  end if;
  if new.week_start + 6 < private.nl_today() then
    return null;
  end if;
  insert into public.push_queue (driver_id, kind, data, dedupe_key)
  select s.driver_id, 'week_published',
    jsonb_build_object('week_start', new.week_start, 'shifts', count(*), 'first_day', min(s.day)),
    'week:' || s.driver_id || ':' || new.week_start || ':' || extract(epoch from new.published_at)::bigint
  from public.plan_shifts s
  where s.day between new.week_start and new.week_start + 6
    and s.status <> 'cancelled'
    and private.push_has_phone(s.driver_id)
  group by s.driver_id
  on conflict (dedupe_key) do nothing;
  perform private.push_kick();
  return null;
end;
$$;

create trigger push after insert or update of published_at on public.plan_weeks
  for each row execute function private.push_on_week();

-- ── Shift changes in a published week ────────────────────────────────────

-- Adds or folds one shift event into the waiting message for that shift.
create function private.push_shift_event(driver uuid, shift uuid, ev text, now_s jsonb, was_s jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  key text := 'shift:' || shift || ':' || driver;
  q public.push_queue;
  next_kind text;
  was jsonb;
begin
  if not private.push_has_phone(driver) then
    return;
  end if;
  select * into q from public.push_queue p
  where p.coalesce_key = key and p.sent_at is null and p.claimed_at is null
  for update;

  if q.id is null then
    if ev = 'shift_changed' and now_s = was_s then
      return;
    end if;
    insert into public.push_queue (driver_id, kind, data, coalesce_key, send_after)
    values (driver, ev, jsonb_build_object('shift', now_s, 'was', was_s), key, now() + interval '2 minutes');
    return;
  end if;

  was := coalesce(q.data -> 'was', q.data -> 'shift');
  next_kind := case
    when q.kind = 'shift_added' and ev = 'shift_cancelled' then null  -- they never heard of it
    when q.kind = 'shift_added' then 'shift_added'
    when ev = 'shift_cancelled' then 'shift_cancelled'
    else 'shift_changed'
  end;
  if next_kind is null or (next_kind = 'shift_changed' and was - 'id' = now_s - 'id') then
    delete from public.push_queue p where p.id = q.id;
    return;
  end if;
  update public.push_queue p
  set kind = next_kind,
      data = jsonb_build_object('shift', now_s, 'was', case when next_kind = 'shift_changed' then was end),
      send_after = now() + interval '2 minutes'
  where p.id = q.id;
end;
$$;

create function private.push_on_shift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
begin
  -- The driver's own changes (calling in sick, undoing it) need no message.
  if me is not null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'planned' and private.push_day_live(new.day) then
      perform private.push_shift_event(new.driver_id, new.id, 'shift_added', private.push_shift_json(new), null);
    end if;
    return null;
  end if;

  if tg_op = 'DELETE' then
    if old.status = 'planned' and private.push_day_live(old.day) then
      perform private.push_shift_event(old.driver_id, old.id, 'shift_cancelled', private.push_shift_json(old), null);
    end if;
    return null;
  end if;

  -- UPDATE. Confirming hours or marking a no-show is not news for the driver.
  if old.driver_id is distinct from new.driver_id then
    if old.status = 'planned' and private.push_day_live(old.day) then
      perform private.push_shift_event(old.driver_id, old.id, 'shift_cancelled', private.push_shift_json(old), null);
    end if;
    if new.status = 'planned' and private.push_day_live(new.day) then
      perform private.push_shift_event(new.driver_id, new.id, 'shift_added', private.push_shift_json(new), null);
    end if;
  elsif old.status = 'planned' and new.status = 'cancelled' then
    if private.push_day_live(old.day) then
      perform private.push_shift_event(old.driver_id, old.id, 'shift_cancelled', private.push_shift_json(old), null);
    end if;
  elsif old.status = 'cancelled' and new.status = 'planned' then
    if private.push_day_live(new.day) then
      perform private.push_shift_event(new.driver_id, new.id, 'shift_added', private.push_shift_json(new), null);
    end if;
  elsif old.status = 'planned' and new.status = 'planned'
    and (old.day, old.starts_at, old.ends_at, old.depot_id, old.route)
        is distinct from (new.day, new.starts_at, new.ends_at, new.depot_id, new.route)
    and (private.push_day_live(old.day) or private.push_day_live(new.day)) then
    perform private.push_shift_event(new.driver_id, new.id, 'shift_changed',
      private.push_shift_json(new), private.push_shift_json(old));
  end if;
  return null;
end;
$$;

create trigger push after insert or update or delete on public.plan_shifts
  for each row execute function private.push_on_shift();

-- ── Documents reviewed ───────────────────────────────────────────────────

create function private.push_on_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status <> 'pending' or new.status not in ('accepted', 'rejected') then
    return null;
  end if;
  if not private.push_has_phone(new.driver_id) then
    return null;
  end if;
  insert into public.push_queue (driver_id, kind, data, dedupe_key)
  values (
    new.driver_id,
    case new.status when 'accepted' then 'doc_accepted' else 'doc_rejected' end,
    jsonb_build_object(
      'doc_type', new.doc_type,
      'partner', (select p.name from public.partners p where p.id = new.partner_id),
      'note', new.review_note
    ),
    'doc:' || new.id
  )
  on conflict (dedupe_key) do nothing;
  perform private.push_kick();
  return null;
end;
$$;

create trigger push after update of status on public.document_submissions
  for each row execute function private.push_on_submission();

-- ── Payslips ─────────────────────────────────────────────────────────────

create function private.push_on_payslip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.push_has_phone(new.driver_id) then
    return null;
  end if;
  insert into public.push_queue (driver_id, kind, data, dedupe_key)
  values (new.driver_id, 'payslip',
    jsonb_build_object('id', new.id, 'month', to_char(new.month, 'YYYY-MM'), 'net', new.net_amount),
    'payslip:' || new.id)
  on conflict (dedupe_key) do nothing;
  perform private.push_kick();
  return null;
end;
$$;

create trigger push after insert on public.payslips
  for each row execute function private.push_on_payslip();

-- ── Hours approved ───────────────────────────────────────────────────────

create function private.push_on_hours()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  monday date := new.work_date - (extract(isodow from new.work_date)::int - 1);
  total numeric;
begin
  if not new.approved or (tg_op = 'UPDATE' and old.approved) then
    return null;
  end if;
  -- Old weeks coming in from an import are not news.
  if new.work_date < private.nl_today() - 35 or not private.push_has_phone(new.driver_id) then
    return null;
  end if;
  select coalesce(sum(s.hours), 0) into total
  from public.shifts s
  where s.driver_id = new.driver_id and s.approved
    and s.work_date between monday and monday + 6;

  insert into public.push_queue as q (driver_id, kind, data, coalesce_key, send_after)
  values (new.driver_id, 'hours_approved',
    jsonb_build_object('week_start', monday, 'hours', total),
    'hours:' || new.driver_id || ':' || monday, now() + interval '5 minutes')
  on conflict (coalesce_key) where sent_at is null and claimed_at is null
  do update set data = excluded.data, send_after = excluded.send_after;
  return null;
end;
$$;

create trigger push after insert or update of approved on public.shifts
  for each row execute function private.push_on_hours();

-- ── The timer ────────────────────────────────────────────────────────────

create function private.push_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  local timestamp := now() at time zone 'Europe/Amsterdam';
  today date := local::date;
begin
  -- The evening before: one message with their first shift of tomorrow.
  if extract(hour from local) = 19 then
    insert into public.push_queue (driver_id, kind, data, dedupe_key)
    select f.driver_id, 'reminder_evening',
      jsonb_build_object('shift', private.push_shift_json(f.sh), 'count', f.n),
      'evening:' || f.driver_id || ':' || (today + 1)
    from (
      select distinct on (s.driver_id) s as sh, s.driver_id, count(*) over (partition by s.driver_id) as n
      from public.plan_shifts s
      where s.day = today + 1 and s.status = 'planned'
      order by s.driver_id, s.starts_at nulls last
    ) f
    join public.driver_logins l on l.driver_id = f.driver_id and l.shift_reminders
    where private.push_day_live(today + 1) and private.push_has_phone(f.driver_id)
    on conflict (dedupe_key) do nothing;
  end if;

  -- An hour before the start, when they have not clocked in.
  insert into public.push_queue (driver_id, kind, data, dedupe_key)
  select s.driver_id, 'reminder_soon', jsonb_build_object('shift', private.push_shift_json(s)), 'soon:' || s.id
  from public.plan_shifts s
  join public.driver_logins l on l.driver_id = s.driver_id and l.shift_reminders
  where s.day in (today, today + 1)
    and s.status = 'planned'
    and s.starts_at is not null
    and (s.day + s.starts_at) - local between interval '15 minutes' and interval '60 minutes'
    and private.push_day_live(s.day)
    and not exists (select 1 from public.shift_clocks k where k.plan_shift_id = s.id)
    and private.push_has_phone(s.driver_id)
  on conflict (dedupe_key) do nothing;

  -- Once a day: documents that are about to expire.
  if extract(hour from local) = 9 then
    insert into public.push_queue (driver_id, kind, data, dedupe_key)
    select d.driver_id, 'doc_expiring',
      jsonb_build_object(
        'doc_type', d.doc_type,
        'partner', (select p.name from public.partners p where p.id = d.partner_id),
        'days', d.expires_on - today
      ),
      'expiring:' || d.id || ':' || d.expires_on || ':' || (d.expires_on - today)
    from public.driver_documents d
    join public.drivers dr on dr.id = d.driver_id and dr.employment in ('Onboarding', 'Active')
    where d.expires_on - today in (30, 14, 7, 1, 0)
      and not exists (
        select 1 from public.document_submissions x
        where x.driver_id = d.driver_id and x.doc_type = d.doc_type
          and x.partner_id is not distinct from d.partner_id and x.status = 'pending'
      )
      and private.push_has_phone(d.driver_id)
    on conflict (dedupe_key) do nothing;

    delete from public.push_queue q where q.created_at < now() - interval '60 days';
  end if;

  if exists (
    select 1 from public.push_queue q
    where q.sent_at is null and q.send_after <= now() and q.attempts < 5
      and (q.claimed_at is null or q.claimed_at < now() - interval '2 minutes')
  ) then
    perform private.push_kick();
  end if;
end;
$$;

select cron.schedule('push-tick', '* * * * *', 'select private.push_tick()');

-- ── For drivers ──────────────────────────────────────────────────────────

-- The VAPID public key the browser subscribes with (null until push-send ran).
create function public.driver_push_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.public_key from private.push_settings s
  where private.my_driver_id() is not null
$$;

create function public.driver_push_subscribe(endpoint text, p256dh text, auth text, locale text, agent text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := private.my_driver_id();
  fresh boolean;
begin
  if me is null then
    raise exception 'Not a driver account.' using errcode = '42501';
  end if;
  insert into public.push_subscriptions as p (driver_id, user_id, endpoint, p256dh, auth, locale, user_agent)
  values (me, auth.uid(), endpoint, p256dh, auth, coalesce(nullif(locale, ''), 'nl'), left(agent, 300))
  on conflict (endpoint) do update
    set driver_id = excluded.driver_id, user_id = excluded.user_id,
        p256dh = excluded.p256dh, auth = excluded.auth,
        locale = excluded.locale, user_agent = excluded.user_agent, last_seen = now()
  returning (xmax = 0) into fresh;

  -- Ten phones at most: drop the ones not seen for longest.
  delete from public.push_subscriptions p
  where p.driver_id = me and p.id not in (
    select x.id from public.push_subscriptions x where x.driver_id = me order by x.last_seen desc limit 10
  );

  if fresh then
    insert into public.push_queue (driver_id, kind, data)
    values (me, 'welcome', jsonb_build_object('endpoint', endpoint));
    perform private.push_kick();
  end if;
end;
$$;

create function public.driver_push_unsubscribe(endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions p
  where p.endpoint = driver_push_unsubscribe.endpoint and p.driver_id = private.my_driver_id()
$$;

-- ── For push-send ────────────────────────────────────────────────────────

-- Stores the keys on the first run (a later run keeps the first keys) and the
-- address of push-send. Returns what is stored.
create function public.push_setup(keys jsonb, public_key text, send_url text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s private.push_settings;
begin
  update private.push_settings p
  set vapid = coalesce(p.vapid, keys),
      public_key = coalesce(p.public_key, push_setup.public_key),
      send_url = coalesce(push_setup.send_url, p.send_url)
  where p.id
  returning * into s;
  return jsonb_build_object('vapid', s.vapid, 'public_key', s.public_key);
end;
$$;

create function public.push_vapid()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('vapid', s.vapid, 'public_key', s.public_key, 'send_url', s.send_url)
  from private.push_settings s
$$;

-- Takes up to max due messages, with the phones to send them to.
create function public.push_claim(max int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  with due as (
    select q.id from public.push_queue q
    where q.sent_at is null and q.send_after <= now() and q.attempts < 5
      and (q.claimed_at is null or q.claimed_at < now() - interval '2 minutes')
    order by q.send_after
    limit least(greatest(max, 1), 500)
    for update skip locked
  ), taken as (
    update public.push_queue q
    set claimed_at = now(), attempts = q.attempts + 1
    from due where q.id = due.id
    returning q.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'kind', t.kind,
    'data', t.data,
    'key', coalesce(t.coalesce_key, t.dedupe_key, t.kind || ':' || t.id),
    'phones', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth, 'locale', p.locale
      )), '[]'::jsonb)
      from public.push_subscriptions p
      where p.driver_id = t.driver_id
        -- The welcome goes only to the phone that just turned it on.
        and (t.kind <> 'welcome' or p.endpoint = t.data ->> 'endpoint')
    )
  )), '[]'::jsonb) into result
  from taken t;
  return result;
end;
$$;

-- results: [{id, ok, error, gone: [endpoint, ...]}]
create function public.push_finish(results jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.push_subscriptions p
  where p.endpoint in (
    select jsonb_array_elements_text(r -> 'gone')
    from jsonb_array_elements(results) r
    where jsonb_typeof(r -> 'gone') = 'array'
  );
  update public.push_queue q
  -- A failed one stays claimed and is tried again two minutes later.
  set sent_at = case when (r ->> 'ok')::boolean then now() end,
      error = left(r ->> 'error', 500)
  from jsonb_array_elements(results) r
  where q.id = (r ->> 'id')::bigint;
end;
$$;

-- ── Access ───────────────────────────────────────────────────────────────

revoke all on function
  private.push_has_phone(uuid),
  private.push_kick(),
  private.push_shift_json(public.plan_shifts),
  private.push_day_live(date),
  private.push_shift_event(uuid, uuid, text, jsonb, jsonb),
  private.push_tick()
from public, anon, authenticated;

revoke all on function
  public.driver_push_key(),
  public.driver_push_subscribe(text, text, text, text, text),
  public.driver_push_unsubscribe(text),
  public.push_setup(jsonb, text, text),
  public.push_vapid(),
  public.push_claim(int),
  public.push_finish(jsonb)
from public, anon, authenticated;

grant execute on function
  public.driver_push_key(),
  public.driver_push_subscribe(text, text, text, text, text),
  public.driver_push_unsubscribe(text)
to authenticated;

grant execute on function
  public.push_setup(jsonb, text, text),
  public.push_vapid(),
  public.push_claim(int),
  public.push_finish(jsonb)
to service_role;

commit;
