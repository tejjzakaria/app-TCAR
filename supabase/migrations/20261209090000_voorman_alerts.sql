-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver app: the voorman (team leader) role, phase 3: alerts (decided 2026-12-08).
--
-- A voorman gets a notification on their phone when, at their depots:
--   team_sick      a driver of their team calls in sick
--   team_late      a driver has not clocked in 15 minutes after the start
--                  of a shift (published weeks, today; up to 3 hours late)
--   team_damage    a van check is finished with damage
--   team_request   a driver asks for leave, or a colleague accepts a swap:
--                  it waits on them (Requests)
--   team_weekly    Monday 07:00: last week in numbers and this week's plan
-- Never about themself. Each alert can be turned off in the app
-- (driver_roles.alerts_off); everything is on by default.
--
-- The alerts go through push_queue like every other message; push-send
-- (redeploy it) writes the texts. A new timer, voorman-tick, runs every
-- minute for the late and weekly alerts.

begin;

-- ── Settings ─────────────────────────────────────────────────────────────

alter table public.driver_roles
  add column alerts_off text[] not null default '{}'
    check (alerts_off <@ array['sick', 'late', 'damage', 'requests', 'weekly']::text[]);
comment on column public.driver_roles.alerts_off is 'The voorman alerts this team leader turned off in the app: sick, late, damage, requests, weekly.';

alter table public.push_queue drop constraint push_queue_kind_check;
alter table public.push_queue add constraint push_queue_kind_check check (kind in (
  'reminder_evening', 'reminder_soon', 'week_published',
  'shift_added', 'shift_changed', 'shift_cancelled',
  'doc_rejected', 'doc_accepted', 'doc_expiring',
  'hours_approved', 'payslip', 'welcome', 'message',
  'leave_decided', 'swap_request', 'swap_update',
  'team_sick', 'team_late', 'team_damage', 'team_request', 'team_weekly'
));

-- ── Who gets it ──────────────────────────────────────────────────────────

-- The voormen of any of these depots who want this alert, with a phone that
-- takes notifications, leaving out the drivers it is about.
create function private.voormen_for(depots text[], alert text, about uuid[])
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct r.driver_id
  from public.driver_roles r
  join public.driver_role_depots rd on rd.driver_id = r.driver_id
  join public.drivers d on d.id = r.driver_id
  where r.role = 'voorman'
    and rd.depot_id = any (depots)
    and not (alert = any (r.alerts_off))
    and d.employment in ('Onboarding', 'Active')
    and not (r.driver_id = any (coalesce(about, '{}')))
    and private.push_has_phone(r.driver_id)
$$;

-- The depots a driver works at: placed there today, or planned there from a
-- week ago to two weeks ahead (as private.team_of counts a team).
create function private.depots_of(driver uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct x.depot_id), '{}')
  from (
    select pl.depot_id from public.placements pl
    where pl.driver_id = driver
      and pl.starts_on <= private.nl_today()
      and (pl.ends_on is null or pl.ends_on >= private.nl_today())
    union
    select s.depot_id from public.plan_shifts s
    where s.driver_id = driver
      and s.day between private.nl_today() - 7 and private.nl_today() + 14
  ) x
$$;

-- ── Sick ─────────────────────────────────────────────────────────────────

-- A driver called in sick: the voormen of the depots of the shifts it took
-- off the plan (or, with none, of the depots the driver works at). Each
-- voorman hears about the shifts at their own depots.
create function private.voorman_on_sick()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  depots text[];
begin
  select coalesce(array_agg(distinct s.depot_id), '{}') into depots
  from public.plan_shifts s where s.id = any (new.released);
  if cardinality(depots) = 0 then
    depots := private.depots_of(new.driver_id);
  end if;
  if cardinality(depots) = 0 then
    return null;
  end if;

  insert into public.push_queue (driver_id, kind, data, dedupe_key)
  select v, 'team_sick',
    jsonb_build_object(
      'name', private.driver_short_name(new.driver_id),
      'starts_on', new.starts_on,
      'back_on', new.back_on,
      'shifts', (
        select coalesce(jsonb_agg(private.push_shift_json(s) order by s.day, s.starts_at), '[]'::jsonb)
        from public.plan_shifts s
        join public.driver_role_depots rd on rd.depot_id = s.depot_id and rd.driver_id = v
        where s.id = any (new.released)
      )
    ),
    'team_sick:' || new.id || ':' || v
  from private.voormen_for(depots, 'sick', array[new.driver_id]) v
  on conflict (dedupe_key) do nothing;
  perform private.push_kick();
  return null;
end;
$$;

create trigger voorman_alert after insert on public.sick_reports
  for each row execute function private.voorman_on_sick();

-- ── Damage ───────────────────────────────────────────────────────────────

-- A van check was finished with damage: the voormen of the shift's depot.
create function private.voorman_on_damage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.plan_shifts;
begin
  if new.completed_at is null or new.damage is not true
     or (old.completed_at is not null and old.damage is true) then
    return null;
  end if;
  select * into s from public.plan_shifts p where p.id = new.plan_shift_id;
  if s.id is null then
    return null;
  end if;

  insert into public.push_queue (driver_id, kind, data, dedupe_key)
  select v, 'team_damage',
    jsonb_build_object(
      'name', private.driver_short_name(new.driver_id),
      'plate', new.plate,
      'note', left(new.damage_note, 200),
      'shift', private.push_shift_json(s)
    ),
    'team_damage:' || new.id || ':' || v
  from private.voormen_for(array[s.depot_id], 'damage', array[new.driver_id]) v
  on conflict (dedupe_key) do nothing;
  perform private.push_kick();
  return null;
end;
$$;

create trigger voorman_alert after update of completed_at, damage on public.van_checks
  for each row execute function private.voorman_on_damage();

-- ── Requests ─────────────────────────────────────────────────────────────

-- A driver asked for leave: the voormen of the depots they work at.
create function private.voorman_on_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'pending' then
    return null;
  end if;
  insert into public.push_queue (driver_id, kind, data, dedupe_key)
  select v, 'team_request',
    jsonb_build_object('type', 'leave', 'name', private.driver_short_name(new.driver_id),
                       'kind', new.kind, 'starts_on', new.starts_on, 'ends_on', new.ends_on),
    'team_request:leave:' || new.id || ':' || v
  from private.voormen_for(private.depots_of(new.driver_id), 'requests', array[new.driver_id]) v
  on conflict (dedupe_key) do nothing;
  perform private.push_kick();
  return null;
end;
$$;

create trigger voorman_alert after insert on public.leave_requests
  for each row execute function private.voorman_on_leave();

-- A colleague accepted a swap: it now waits on a decision. The voormen of
-- the shift's depot (not the two drivers).
create function private.voorman_on_swap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'accepted' or old.status = 'accepted' then
    return null;
  end if;
  insert into public.push_queue (driver_id, kind, data, dedupe_key)
  select v, 'team_request',
    jsonb_build_object('type', 'swap', 'from', private.driver_short_name(new.from_driver),
                       'to', private.driver_short_name(new.to_driver), 'shift', new.shift),
    'team_request:swap:' || new.id || ':' || coalesce(new.answered_at::text, '') || ':' || v
  from private.voormen_for(array[new.depot_id], 'requests', array[new.from_driver, new.to_driver]) v
  on conflict (dedupe_key) do nothing;
  perform private.push_kick();
  return null;
end;
$$;

create trigger voorman_alert after update of status on public.shift_swaps
  for each row execute function private.voorman_on_swap();

-- ── The timer: late starts and the weekly summary ────────────────────────

create function private.voorman_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  local timestamp := now() at time zone 'Europe/Amsterdam';
  today date := local::date;
  monday date := today - (extract(isodow from today)::int - 1);
  added int := 0;
  n int;
begin
  -- Not clocked in 15 minutes after the start (until 3 hours after it).
  insert into public.push_queue (driver_id, kind, data, dedupe_key)
  select v, 'team_late',
    jsonb_build_object('name', private.driver_short_name(s.driver_id), 'shift', private.push_shift_json(s)),
    'team_late:' || s.id || ':' || v
  from public.plan_shifts s
  cross join lateral private.voormen_for(array[s.depot_id], 'late', array[s.driver_id]) v
  where s.day = today
    and s.status = 'planned'
    and s.starts_at is not null
    and local - (s.day + s.starts_at) between interval '15 minutes' and interval '3 hours'
    and not exists (select 1 from public.shift_clocks k where k.plan_shift_id = s.id)
    and exists (
      select 1 from public.plan_weeks w where w.week_start = monday and w.published_at is not null
    )
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  added := added + n;

  -- Monday 07:00–07:59: last week at their depots, and this week's plan.
  if extract(isodow from today) = 1 and extract(hour from local) = 7 then
    insert into public.push_queue (driver_id, kind, data, dedupe_key)
    select r.driver_id, 'team_weekly', st.data, 'team_weekly:' || r.driver_id || ':' || monday
    from public.driver_roles r
    join public.drivers d on d.id = r.driver_id and d.employment in ('Onboarding', 'Active')
    cross join lateral (
      select coalesce(array_agg(rd.depot_id), '{}') as depots
      from public.driver_role_depots rd where rd.driver_id = r.driver_id
    ) dep
    cross join lateral (
      select jsonb_build_object(
        'week_start', monday - 7,
        'shifts', (
          select count(*) from public.plan_shifts s
          where s.depot_id = any (dep.depots) and s.day between monday - 7 and monday - 1
            and s.status in ('planned', 'confirmed', 'no_show')
        ),
        'late', (
          select count(*) from public.plan_shifts s
          join public.shift_clocks k on k.plan_shift_id = s.id
          where s.depot_id = any (dep.depots) and s.day between monday - 7 and monday - 1
            and s.starts_at is not null
            and k.clock_in_at > ((s.day + s.starts_at) at time zone 'Europe/Amsterdam') + interval '15 minutes'
        ),
        'no_show', (
          select count(*) from public.plan_shifts s
          where s.depot_id = any (dep.depots) and s.day between monday - 7 and monday - 1 and s.status = 'no_show'
        ),
        'sick', (
          select count(*) from public.plan_shifts s
          where s.depot_id = any (dep.depots) and s.day between monday - 7 and monday - 1 and s.status = 'cancelled'
            and exists (select 1 from public.sick_reports x where s.id = any (x.released))
        ),
        'damage', (
          select count(*) from public.van_checks c
          join public.plan_shifts s on s.id = c.plan_shift_id
          where s.depot_id = any (dep.depots) and c.day between monday - 7 and monday - 1
            and c.completed_at is not null and c.damage
        ),
        'incidents', (
          select count(*) from public.incidents i
          where i.depot_id = any (dep.depots)
            and (i.reported_at at time zone 'Europe/Amsterdam')::date between monday - 7 and monday - 1
        ),
        'planned', (
          select count(*) from public.plan_shifts s
          where s.depot_id = any (dep.depots) and s.day between monday and monday + 6 and s.status = 'planned'
        ),
        'published', exists (select 1 from public.plan_weeks w where w.week_start = monday and w.published_at is not null)
      ) as data
    ) st
    where r.role = 'voorman'
      and not ('weekly' = any (r.alerts_off))
      and cardinality(dep.depots) > 0
      and private.push_has_phone(r.driver_id)
      and not exists (select 1 from public.push_queue q where q.dedupe_key = 'team_weekly:' || r.driver_id || ':' || monday)
    on conflict (dedupe_key) do nothing;
    get diagnostics n = row_count;
    added := added + n;
  end if;

  if added > 0 then
    perform private.push_kick();
  end if;
end;
$$;

select cron.schedule('voorman-tick', '* * * * *', 'select private.voorman_tick()');

-- ── For the voorman: which alerts they get ───────────────────────────────

-- The signed-in voorman's alerts: those turned off, and whether this account
-- has a phone that takes notifications. Null for anyone else.
create function public.voorman_alerts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  r public.driver_roles;
begin
  if me is null or cardinality(private.my_voorman_depots()) = 0 then
    return null;
  end if;
  select * into r from public.driver_roles x where x.driver_id = me;
  return jsonb_build_object('off', to_jsonb(r.alerts_off), 'phone', private.push_has_phone(me));
end;
$$;

-- Turns alerts off (the ones listed) and on (the rest).
create function public.voorman_alerts_set(off text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  clean text[];
begin
  if me is null or cardinality(private.my_voorman_depots()) = 0 then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct k order by k), '{}') into clean
  from unnest(coalesce(off, '{}')) k
  where k in ('sick', 'late', 'damage', 'requests', 'weekly');
  update public.driver_roles set alerts_off = clean where driver_id = me;
end;
$$;

-- ── Access ───────────────────────────────────────────────────────────────

revoke all on function
  private.voormen_for(text[], text, uuid[]),
  private.depots_of(uuid),
  private.voorman_on_sick(),
  private.voorman_on_damage(),
  private.voorman_on_leave(),
  private.voorman_on_swap(),
  private.voorman_tick()
from public, anon, authenticated;

revoke all on function public.voorman_alerts(), public.voorman_alerts_set(text[]) from public, anon;
grant execute on function public.voorman_alerts(), public.voorman_alerts_set(text[]) to authenticated;

commit;
