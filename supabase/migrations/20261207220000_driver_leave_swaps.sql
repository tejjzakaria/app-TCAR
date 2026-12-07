-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Leave requests and shift swaps from the driver app.
--
--   leave_requests    a driver asks for Holiday, ATV or Unpaid leave over one or
--                     more days. Planning (or Leave) approves or rejects it.
--                     Approving marks the days "can't work" on the Planning
--                     board and cancels the planned shifts on them.
--   shift_swaps       a driver offers a planned shift to a colleague. The
--                     colleague accepts or declines in their app; an accepted
--                     swap waits for a planner of that depot, who approves it
--                     (the shift moves to the colleague) or rejects it. A swap
--                     still open when the shift changes is expired.
--
-- Drivers use them only through the driver_* functions below; staff read the
-- tables and decide with leave_decide() and swap_decide().
--
-- Notifications: leave_decided (to the driver), swap_request (to the
-- colleague) and swap_update (accepted, declined, approved, rejected). While a
-- decision moves or cancels shifts, the usual "shift cancelled / new shift"
-- messages are held back (tc.push_quiet): the decision's own message says it.

begin;

-- ── Tables ───────────────────────────────────────────────────────────────

create table public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  kind text not null check (kind in ('Holiday', 'ATV', 'Unpaid')),
  starts_on date not null,
  ends_on date not null,
  note text check (note is null or length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  decided_at timestamptz,
  decided_by text,
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  released uuid[] not null default '{}', -- the planned shifts approving it cancelled
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 62)
);
create index on public.leave_requests (driver_id, starts_on desc);
create index on public.leave_requests (created_at desc) where status = 'pending';

alter table public.leave_requests enable row level security;
create policy "Can read" on public.leave_requests for select to authenticated
  using ((select private.may('planning', 1)) or (select private.may('leave', 1)));
revoke all on public.leave_requests from anon, authenticated;
grant select on public.leave_requests to authenticated;
grant all on public.leave_requests to service_role;

create trigger audit after insert or update or delete on public.leave_requests
  for each row execute function private.audit_row();

create table public.shift_swaps (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.plan_shifts (id) on delete cascade,
  depot_id text not null references public.depots (id) on delete cascade,
  from_driver uuid not null references public.drivers (id) on delete cascade,
  to_driver uuid not null references public.drivers (id) on delete cascade,
  -- The shift when it was offered, for the messages and the history.
  shift jsonb not null,
  note text check (note is null or length(note) <= 300),
  status text not null default 'asked'
    check (status in ('asked', 'accepted', 'declined', 'withdrawn', 'approved', 'rejected', 'expired')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  decided_at timestamptz,
  decided_by text,
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  check (from_driver <> to_driver)
);
-- One open swap per shift.
create unique index shift_swaps_open on public.shift_swaps (shift_id) where status in ('asked', 'accepted');
create index on public.shift_swaps (from_driver, created_at desc);
create index on public.shift_swaps (to_driver, created_at desc);
create index on public.shift_swaps (created_at desc) where status = 'accepted';

alter table public.shift_swaps enable row level security;
create policy "Can read" on public.shift_swaps for select to authenticated
  using ((select private.may_plan_all(1)) or depot_id = any ((select private.plan_depots(1))::text[]));
revoke all on public.shift_swaps from anon, authenticated;
grant select on public.shift_swaps to authenticated;
grant all on public.shift_swaps to service_role;

create trigger audit after insert or update or delete on public.shift_swaps
  for each row execute function private.audit_row();

-- ── Notifications ────────────────────────────────────────────────────────

alter table public.push_queue drop constraint push_queue_kind_check;
alter table public.push_queue add constraint push_queue_kind_check check (kind in (
  'reminder_evening', 'reminder_soon', 'week_published',
  'shift_added', 'shift_changed', 'shift_cancelled',
  'doc_rejected', 'doc_accepted', 'doc_expiring',
  'hours_approved', 'payslip', 'welcome', 'message',
  'leave_decided', 'swap_request', 'swap_update'
));

-- Queues one message for a driver with a phone that takes notifications.
-- The caller asks push-send to send it (private.push_kick()).
create function private.push_add(driver uuid, kind text, data jsonb, key text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.push_queue (driver_id, kind, data, dedupe_key)
  select driver, kind, data, key
  where private.push_has_phone(driver)
  on conflict (dedupe_key) do nothing
$$;

-- The shift messages, as before, but quiet while a leave or swap decision
-- moves or cancels shifts (the decision sends its own message).
create or replace function private.push_on_shift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
begin
  -- The driver's own changes (calling in sick, undoing it) need no message.
  if me is not null or coalesce(current_setting('tc.push_quiet', true), '') = 'on' then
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

-- ── Helpers ──────────────────────────────────────────────────────────────

-- "Sara B.": how drivers see each other.
create function private.driver_short_name(driver uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select btrim(x.first || coalesce(' ' || nullif(left(x.last, 1), '') || '.', ''))
  from (
    select coalesce(nullif(btrim(d.first_name), ''), split_part(btrim(d.full_name), ' ', 1)) as first,
           coalesce(nullif(btrim(d.last_name), ''), nullif(regexp_replace(btrim(d.full_name), '^\S+\s*', ''), '')) as last
    from public.drivers d
    where d.id = driver
  ) x
$$;

-- True when the driver cannot take a shift on this day: planned already, said
-- they can't work, on approved leave or sick.
create function private.driver_busy(driver uuid, d date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.plan_shifts p where p.driver_id = driver and p.day = d and p.status <> 'cancelled')
    or exists (select 1 from public.driver_availability a where a.driver_id = driver and a.day = d and not a.available)
    or exists (select 1 from public.leave_requests r where r.driver_id = driver and r.status = 'approved' and d between r.starts_on and r.ends_on)
    or exists (
      select 1 from public.sick_reports s
      where s.driver_id = driver and s.withdrawn_at is null
        and d >= s.starts_on and d < coalesce(s.back_on, s.starts_on + 1)
    )
$$;

create function private.leave_json(r public.leave_requests)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id,
    'kind', r.kind,
    'starts_on', r.starts_on,
    'ends_on', r.ends_on,
    'note', r.note,
    'status', r.status,
    'decision_note', r.decision_note,
    'decided_at', r.decided_at,
    'released', cardinality(r.released),
    'created_at', r.created_at
  )
$$;

-- A swap as one driver sees it: the shift as it is now (or as offered, when
-- it is gone), who asked whom, and whether this driver asked.
create function private.swap_json(w public.shift_swaps, me uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', w.id,
    'status', w.status,
    'mine', w.from_driver = me,
    'shift', coalesce((select private.push_shift_json(p) from public.plan_shifts p where p.id = w.shift_id), w.shift),
    'from_name', private.driver_short_name(w.from_driver),
    'to_name', private.driver_short_name(w.to_driver),
    'note', w.note,
    'decision_note', w.decision_note,
    'created_at', w.created_at
  )
$$;

-- ── Leave: drivers ───────────────────────────────────────────────────────

-- Their requests (pending ones and those that end in the last 60 days or
-- later) and this year's Holiday and ATV hours left.
create function public.driver_leave()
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
    'requests', coalesce((
      select jsonb_agg(private.leave_json(r) order by r.starts_on desc, r.created_at desc)
      from (
        select * from public.leave_requests r
        where r.driver_id = me and r.status <> 'withdrawn' and (r.status = 'pending' or r.ends_on >= today - 60)
        order by r.starts_on desc
        limit 30
      ) r
    ), '[]'::jsonb),
    'balances', coalesce((
      select jsonb_agg(jsonb_build_object('kind', s.kind, 'hours', s.balance_hours) order by s.kind desc)
      from public.leave_summary s
      where s.driver_id = me and s.year = extract(year from today)::int
    ), '[]'::jsonb)
  );
end;
$$;

-- Asks for leave from `starts` to `ends` (both included): today up to a year
-- ahead, at most 9 weeks at once, not overlapping a request still standing.
create function public.driver_leave_request(kind text, starts date, ends date, note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  today date := private.nl_today();
  r public.leave_requests;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if driver_leave_request.kind is null or driver_leave_request.kind not in ('Holiday', 'ATV', 'Unpaid') then
    raise exception 'unknown kind' using errcode = '22023';
  end if;
  if starts is null or ends is null or starts < today or starts > today + 365 or ends < starts or ends - starts > 62 then
    raise exception 'days out of range' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.leave_requests x
    where x.driver_id = me and x.status in ('pending', 'approved')
      and x.starts_on <= ends and x.ends_on >= starts
  ) then
    raise exception 'overlaps a request' using errcode = '23505';
  end if;
  insert into public.leave_requests (driver_id, kind, starts_on, ends_on, note)
  values (me, driver_leave_request.kind, starts, ends, left(nullif(btrim(driver_leave_request.note), ''), 500))
  returning * into r;
  return private.leave_json(r);
end;
$$;

-- Takes back a request the office has not decided yet.
create function public.driver_leave_withdraw(request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update public.leave_requests set status = 'withdrawn'
  where id = request and driver_id = me and status = 'pending';
  if not found then
    raise exception 'already decided' using errcode = '55000';
  end if;
end;
$$;

-- ── Leave: the office ────────────────────────────────────────────────────

-- Approves or rejects a pending request (Planning or Leave "edit"). Approving
-- marks every day "can't work" and cancels the planned shifts on them, except
-- one the driver already clocked in for. Returns how many shifts it cancelled.
create function public.leave_decide(request uuid, approve boolean, note text default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.leave_requests;
  freed uuid[] := '{}';
  msg text := left(nullif(btrim(leave_decide.note), ''), 500);
begin
  if not (private.may('planning', 2) or private.may('leave', 2)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into r from public.leave_requests x where x.id = request for update;
  if r.id is null or r.status <> 'pending' then
    raise exception 'already decided' using errcode = '55000';
  end if;

  if approve then
    insert into public.driver_availability (driver_id, day, available, source)
    select r.driver_id, d::date, false, 'Office'
    from generate_series(r.starts_on, r.ends_on, interval '1 day') d
    on conflict (driver_id, day) do update set available = false, source = 'Office';

    perform set_config('tc.push_quiet', 'on', true);
    with freed_rows as (
      update public.plan_shifts s
      set status = 'cancelled'
      where s.driver_id = r.driver_id
        and s.status = 'planned'
        and s.day between r.starts_on and r.ends_on
        and not exists (select 1 from public.shift_clocks k where k.plan_shift_id = s.id)
      returning s.id
    )
    select coalesce(array_agg(id), '{}') into freed from freed_rows;
    perform set_config('tc.push_quiet', 'off', true);
  end if;

  update public.leave_requests
  set status = case when approve then 'approved' else 'rejected' end,
      decided_at = now(),
      decided_by = auth.jwt() ->> 'email',
      decision_note = msg,
      released = freed
  where id = r.id;

  perform private.push_add(r.driver_id, 'leave_decided',
    jsonb_build_object('approved', approve, 'kind', r.kind, 'starts_on', r.starts_on, 'ends_on', r.ends_on,
                       'note', msg, 'released', cardinality(freed)),
    'leave:' || r.id);
  perform private.push_kick();
  return cardinality(freed);
end;
$$;

-- ── Swaps: drivers ───────────────────────────────────────────────────────

-- Their swaps: open ones for shifts still to come, and decided ones of the
-- last two weeks.
create function public.driver_swaps()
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
  return coalesce((
    select jsonb_agg(private.swap_json(w, me) order by w.created_at desc)
    from public.shift_swaps w
    where (w.from_driver = me or w.to_driver = me)
      and (w.shift ->> 'day')::date >= today
      and (w.status in ('asked', 'accepted') or w.created_at >= now() - interval '14 days')
      -- A colleague does not need to see a request that was taken back.
      and not (w.to_driver = me and w.status = 'withdrawn')
  ), '[]'::jsonb);
end;
$$;

-- The colleagues who could take this shift: drivers with the app, Onboarding
-- or Active, placed at the shift's depot that day or planned there in the last
-- eight weeks (or the next four), and free that day.
create function public.driver_swap_colleagues(shift uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  s public.plan_shifts;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into s from public.plan_shifts p where p.id = shift and p.driver_id = me;
  if s.id is null or s.status <> 'planned' or not private.push_day_live(s.day) then
    raise exception 'shift not open' using errcode = '55000';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
    from (
      select d.id, private.driver_short_name(d.id) as name
      from public.drivers d
      join public.driver_logins l on l.driver_id = d.id
      where d.id <> me
        and d.employment in ('Onboarding', 'Active')
        and (exists (
          select 1 from public.placements pl
          where pl.driver_id = d.id and pl.depot_id = s.depot_id
            and pl.starts_on <= s.day and (pl.ends_on is null or pl.ends_on >= s.day)
        ) or exists (
          select 1 from public.plan_shifts p
          where p.driver_id = d.id and p.depot_id = s.depot_id and p.status <> 'cancelled'
            and p.day between s.day - 56 and s.day + 28
        ))
        and not private.driver_busy(d.id, s.day)
    ) c
  ), '[]'::jsonb);
end;
$$;

-- Offers one of their planned shifts (in a published week, not clocked in) to
-- a colleague from driver_swap_colleagues. The colleague gets a message.
create function public.driver_swap_offer(shift uuid, colleague uuid, note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  s public.plan_shifts;
  w public.shift_swaps;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into s from public.plan_shifts p where p.id = shift and p.driver_id = me for update;
  if s.id is null or s.status <> 'planned' or not private.push_day_live(s.day)
     or exists (select 1 from public.shift_clocks k where k.plan_shift_id = s.id) then
    raise exception 'shift not open' using errcode = '55000';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(public.driver_swap_colleagues(shift)) e
    where (e ->> 'id')::uuid = colleague
  ) then
    raise exception 'colleague not free' using errcode = '22023';
  end if;

  insert into public.shift_swaps (shift_id, depot_id, from_driver, to_driver, shift, note)
  values (s.id, s.depot_id, me, colleague, private.push_shift_json(s), left(nullif(btrim(driver_swap_offer.note), ''), 300))
  returning * into w;

  perform private.push_add(colleague, 'swap_request',
    jsonb_build_object('swap', w.id, 'name', private.driver_short_name(me), 'shift', w.shift, 'note', w.note),
    'swap:' || w.id || ':ask');
  perform private.push_kick();
  return private.swap_json(w, me);
end;
$$;

-- The colleague's answer. Accepting checks they are still free that day; the
-- swap then waits for a planner. The driver who asked gets a message.
create function public.driver_swap_answer(swap uuid, accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  w public.shift_swaps;
  s public.plan_shifts;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into w from public.shift_swaps x where x.id = swap and x.to_driver = me for update;
  if w.id is null or w.status <> 'asked' then
    raise exception 'no longer open' using errcode = '55000';
  end if;
  select * into s from public.plan_shifts p where p.id = w.shift_id;
  if accept and (s.id is null or s.status <> 'planned' or s.driver_id <> w.from_driver or not private.push_day_live(s.day)) then
    raise exception 'no longer open' using errcode = '55000';
  end if;
  if accept and private.driver_busy(me, s.day) then
    raise exception 'not free that day' using errcode = '23505';
  end if;

  update public.shift_swaps
  set status = case when accept then 'accepted' else 'declined' end, answered_at = now()
  where id = w.id
  returning * into w;

  perform private.push_add(w.from_driver, 'swap_update',
    jsonb_build_object('event', case when accept then 'accepted' else 'declined' end,
                       'name', private.driver_short_name(me), 'shift', w.shift),
    'swap:' || w.id || ':' || w.status);
  perform private.push_kick();
  return private.swap_json(w, me);
end;
$$;

-- Takes back an offer before a planner decided it.
create function public.driver_swap_withdraw(swap uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update public.shift_swaps set status = 'withdrawn', decided_at = now()
  where id = swap and from_driver = me and status in ('asked', 'accepted');
  if not found then
    raise exception 'no longer open' using errcode = '55000';
  end if;
end;
$$;

-- ── Swaps: the office ────────────────────────────────────────────────────

-- Approves or rejects an accepted swap (Planning "edit" for the shift's depot).
-- Approving gives the shift to the colleague; both drivers get a message.
create function public.swap_decide(swap uuid, approve boolean, note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.shift_swaps;
  s public.plan_shifts;
  msg text := left(nullif(btrim(swap_decide.note), ''), 500);
begin
  select * into w from public.shift_swaps x where x.id = swap for update;
  if w.id is null then
    raise exception 'not found' using errcode = '55000';
  end if;
  if not private.may_plan(w.depot_id, 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if w.status <> 'accepted' then
    raise exception 'no longer open' using errcode = '55000';
  end if;

  if approve then
    select * into s from public.plan_shifts p where p.id = w.shift_id for update;
    if s.id is null or s.status <> 'planned' or s.driver_id <> w.from_driver then
      raise exception 'shift changed' using errcode = '55000';
    end if;
    if exists (select 1 from public.plan_shifts p where p.driver_id = w.to_driver and p.day = s.day and p.status <> 'cancelled') then
      raise exception 'colleague planned that day' using errcode = '23505';
    end if;
  end if;

  update public.shift_swaps
  set status = case when approve then 'approved' else 'rejected' end,
      decided_at = now(), decided_by = auth.jwt() ->> 'email', decision_note = msg
  where id = w.id;

  if approve then
    perform set_config('tc.push_quiet', 'on', true);
    update public.plan_shifts set driver_id = w.to_driver where id = w.shift_id;
    perform set_config('tc.push_quiet', 'off', true);
    perform private.push_add(w.from_driver, 'swap_update',
      jsonb_build_object('event', 'approved_from', 'name', private.driver_short_name(w.to_driver), 'shift', w.shift),
      'swap:' || w.id || ':approved:from');
    perform private.push_add(w.to_driver, 'swap_update',
      jsonb_build_object('event', 'approved_to', 'name', private.driver_short_name(w.from_driver),
                         'shift', (select private.push_shift_json(p) from public.plan_shifts p where p.id = w.shift_id)),
      'swap:' || w.id || ':approved:to');
  else
    perform private.push_add(w.from_driver, 'swap_update',
      jsonb_build_object('event', 'rejected', 'note', msg, 'shift', w.shift), 'swap:' || w.id || ':rejected:from');
    perform private.push_add(w.to_driver, 'swap_update',
      jsonb_build_object('event', 'rejected', 'note', msg, 'shift', w.shift), 'swap:' || w.id || ':rejected:to');
  end if;
  perform private.push_kick();
end;
$$;

-- A swap still open when its shift changes (another driver, day, times, depot,
-- cancelled) no longer stands.
create function private.swap_expire()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (old.driver_id, old.day, old.starts_at, old.ends_at, old.depot_id, old.status)
     is distinct from (new.driver_id, new.day, new.starts_at, new.ends_at, new.depot_id, new.status) then
    update public.shift_swaps set status = 'expired', decided_at = now()
    where shift_id = new.id and status in ('asked', 'accepted');
  end if;
  return null;
end;
$$;

create trigger swap_expire after update on public.plan_shifts
  for each row execute function private.swap_expire();

-- ── Access ───────────────────────────────────────────────────────────────

revoke all on function
  private.push_add(uuid, text, jsonb, text),
  private.driver_short_name(uuid),
  private.driver_busy(uuid, date),
  private.leave_json(public.leave_requests),
  private.swap_json(public.shift_swaps, uuid),
  private.swap_expire()
from public, anon, authenticated;

revoke all on function
  public.driver_leave(),
  public.driver_leave_request(text, date, date, text),
  public.driver_leave_withdraw(uuid),
  public.leave_decide(uuid, boolean, text),
  public.driver_swaps(),
  public.driver_swap_colleagues(uuid),
  public.driver_swap_offer(uuid, uuid, text),
  public.driver_swap_answer(uuid, boolean),
  public.driver_swap_withdraw(uuid),
  public.swap_decide(uuid, boolean, text)
from public, anon;

grant execute on function
  public.driver_leave(),
  public.driver_leave_request(text, date, date, text),
  public.driver_leave_withdraw(uuid),
  public.leave_decide(uuid, boolean, text),
  public.driver_swaps(),
  public.driver_swap_colleagues(uuid),
  public.driver_swap_offer(uuid, uuid, text),
  public.driver_swap_answer(uuid, boolean),
  public.driver_swap_withdraw(uuid),
  public.swap_decide(uuid, boolean, text)
to authenticated;

commit;
