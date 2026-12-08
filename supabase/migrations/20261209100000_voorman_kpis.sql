-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver app: the voorman (team leader) role, phase 4: KPIs (decided 2026-12-08).
--
-- public.voorman_kpis(weeks) gives the last 4 or 12 full weeks (Monday to
-- Sunday, before this week) at the voorman's depots, one row per driver,
-- depot and week, so the app can total them per depot, per driver and per
-- week:
--   shifts     planned for them (not cancelled; no-shows count)
--   timed      clocked in on a shift with a start time
--   on_time    of those, clocked in at most 15 minutes after the start
--   no_show    marked no-show
--   sick       shifts their sick reports took off the plan
--   damage     van checks finished with damage, plus incidents reported
--              about them at that depot that day
--   fines      traffic fines on a day they worked there (a count: never
--              amounts; waived fines left out)
-- Nothing about pay, rates or contracts.

begin;

create function public.voorman_kpis(weeks int default 4)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  depots text[] := private.my_voorman_depots();
  n int := greatest(1, least(coalesce(voorman_kpis.weeks, 4), 26));
  monday date := private.nl_today() - (extract(isodow from private.nl_today())::int - 1);
  from_day date := monday - 7 * n;
  to_day date := monday - 1;
begin
  if me is null or cardinality(depots) = 0 then
    return null;
  end if;
  return jsonb_build_object(
    'from', from_day,
    'to', to_day,
    'weeks', n,
    'rows', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'driver_id', r.driver_id,
          'name', btrim(d.full_name),
          'me', r.driver_id = me,
          'depot_id', r.depot_id,
          'week', r.week,
          'shifts', r.shifts,
          'timed', r.timed,
          'on_time', r.on_time,
          'no_show', r.no_show,
          'sick', r.sick,
          'damage', r.damage,
          'fines', r.fines
        ) order by r.week, btrim(d.full_name)), '[]'::jsonb)
      from (
        select
          x.driver_id,
          x.depot_id,
          x.week,
          count(*) filter (where x.counts) as shifts,
          count(*) filter (where x.timed) as timed,
          count(*) filter (where x.timed and x.on_time) as on_time,
          count(*) filter (where x.status = 'no_show') as no_show,
          count(*) filter (where x.sick) as sick,
          sum(x.damage) as damage,
          sum(x.fines) as fines
        from (
          select
            s.driver_id,
            s.depot_id,
            s.day - (extract(isodow from s.day)::int - 1) as week,
            s.status,
            s.status in ('planned', 'confirmed', 'no_show') as counts,
            k.clock_in_at is not null and s.starts_at is not null as timed,
            k.clock_in_at <= ((s.day + s.starts_at) at time zone 'Europe/Amsterdam') + interval '15 minutes' as on_time,
            s.status = 'cancelled' and exists (
              select 1 from public.sick_reports sr where s.id = any (sr.released)
            ) as sick,
            case when s.status = 'cancelled' then 0 else
              (select count(*) from public.van_checks c
               where c.plan_shift_id = s.id and c.completed_at is not null and c.damage)
              + (select count(*) from public.incidents i
                 where i.driver_id = s.driver_id and i.depot_id = s.depot_id
                   and (i.reported_at at time zone 'Europe/Amsterdam')::date = s.day)
            end as damage,
            case when s.status = 'cancelled' then 0 else
              (select count(*) from public.driver_charges f
               where f.driver_id = s.driver_id and f.kind = 'Traffic fine'
                 and f.status <> 'Waived' and f.occurred_on = s.day)
            end as fines
          from public.plan_shifts s
          left join public.shift_clocks k on k.plan_shift_id = s.id
          where s.depot_id = any (depots)
            and s.day between from_day and to_day
        ) x
        group by x.driver_id, x.depot_id, x.week
      ) r
      join public.drivers d on d.id = r.driver_id
      where r.shifts > 0 or r.sick > 0
    )
  );
end;
$$;

revoke all on function public.voorman_kpis(int) from public, anon;
grant execute on function public.voorman_kpis(int) to authenticated;

commit;
