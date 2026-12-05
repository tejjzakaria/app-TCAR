-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Usual routes for planning: a current placement without a route gets the
-- route the driver drove most at that depot in the last 90 days of shifts
-- (Shiftbase). Routes already filled in are left as they are. Planning starts
-- from the placement's route and can switch it per day.

begin;

with hist as (
  select
    s.driver_id,
    s.depot_id,
    s.route,
    row_number() over (partition by s.driver_id, s.depot_id order by count(*) desc, max(s.work_date) desc) as rk
  from public.shifts s
  where s.route is not null
    and s.depot_id is not null
    and s.work_date >= current_date - 90
  group by s.driver_id, s.depot_id, s.route
)
update public.placements p
set route = h.route
from hist h
where h.rk = 1
  and h.driver_id = p.driver_id
  and h.depot_id = p.depot_id
  and p.route is null
  and (p.ends_on is null or p.ends_on >= current_date);

commit;
