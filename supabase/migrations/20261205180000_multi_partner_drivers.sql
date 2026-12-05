-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Drivers can work for several partners at once.
--
-- Before: drivers.depot_id held one "home" depot, so a driver belonged to one
-- partner, and a timesheet was one row per driver per week.
--
-- After:
--   * placements are the only link between a driver and a partner depot. A
--     driver has as many open placements as partners they work for. Each
--     placement also keeps the partner's route and the partner's own id for
--     the driver (FedEx id, Amazon transporter id, ...).
--   * drivers.depot_id is gone. Any value it held becomes an open placement
--     first, so no driver loses their partner.
--   * a timesheet belongs to a depot: one row per driver, depot and week, so
--     hours worked for DPD and GLS in the same week stay apart.

begin;

-- ── Placements: route and partner id per placement ───────────────────────

alter table public.placements
  add column route text,
  add column partner_ref text,
  add constraint placements_dates_check check (ends_on is null or ends_on >= starts_on);

comment on column public.placements.route is 'The partner''s route for this driver, e.g. "M58" or "301".';
comment on column public.placements.partner_ref is 'The partner''s own id for this driver, e.g. a FedEx id or Amazon transporter id.';

-- ── Drivers: carry the home depot over as a placement, then drop it ──────

insert into public.placements (driver_id, depot_id, contract_type, starts_on)
select d.id, d.depot_id, 'Agency', coalesce(d.started_on, current_date)
from public.drivers d
where d.depot_id is not null
  and not exists (
    select 1 from public.placements p
    where p.driver_id = d.id and p.depot_id = d.depot_id and (p.ends_on is null or p.ends_on >= current_date)
  );

-- ── Timesheets: one per driver, depot and week ───────────────────────────

alter table public.timesheets add column depot_id text references public.depots (id) on delete cascade;

-- Existing timesheets go to the driver's home depot, else their latest placement.
update public.timesheets t
set depot_id = coalesce(
  (select d.depot_id from public.drivers d where d.id = t.driver_id),
  (select p.depot_id from public.placements p where p.driver_id = t.driver_id order by p.starts_on desc limit 1)
)
where t.depot_id is null;

-- Fails, and rolls everything back, if a timesheet has no depot to go to.
alter table public.timesheets alter column depot_id set not null;
alter table public.timesheets drop constraint if exists timesheets_driver_id_week_start_key;
alter table public.timesheets add constraint timesheets_driver_depot_week_key unique (driver_id, depot_id, week_start);
create index on public.timesheets (depot_id);

alter table public.drivers drop column depot_id; -- its index goes with it

commit;
