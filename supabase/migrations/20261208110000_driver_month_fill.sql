-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991

-- Fills a month's driver pay from what the portal already knows.
--
-- One Draft row per contractor and client they worked for that month, with:
--   * stops, hours and revenue from partner work (or the partner statements'
--     routes when a client has no partner work for the driver);
--   * the rates valid on the first of the month;
--   * on the driver's first row: the commission, the van they drove (rent off
--     their pay, lease and insurance as Team Cargo's cost), their fuel (only
--     when they pay their own fuel) and the fines and damage due that month.
-- A contractor with no work gets one empty row when they are Working.
--
-- Without a driver: adds the contractors that have no row for the month yet.
-- With a driver: replaces that driver's Draft rows (not when one is Ready or
-- Invoiced). Returns the number of rows written.

begin;

create function public.driver_month_fill(month date, driver uuid default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  m date := date_trunc('month', driver_month_fill.month)::date;
  m_end date := (date_trunc('month', driver_month_fill.month) + interval '1 month - 1 day')::date;
  written int;
begin
  if not private.may('invoicing', 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if driver is not null then
    if exists (
      select 1 from public.driver_months x
      where x.driver_id = driver and x.month = m and x.status <> 'Draft'
    ) then
      raise exception 'not draft' using errcode = '55000';
    end if;
    delete from public.driver_months x where x.driver_id = driver and x.month = m;
  end if;

  with
  who as (
    select d.id, b.cost_entity, coalesce(b.pays_own_fuel, true) as pays_own_fuel, b.agency_id, d.status
    from public.drivers d
    left join public.driver_business b on b.driver_id = d.id
    where d.engagement = 'Contractor'
      and (driver is null or d.id = driver)
      and not exists (select 1 from public.driver_months x where x.driver_id = d.id and x.month = m)
  ),
  work as (
    select w.driver_id, w.partner_id,
           sum(coalesce(w.stops_billable, w.stops_delivered, w.stops, 0))::int as stops,
           coalesce(sum(w.hours), 0) as hours,
           sum(w.amount) as revenue,
           string_agg(distinct w.route, ', ') as route
    from public.partner_work w
    join who on who.id = w.driver_id
    where w.work_date between m and m_end
    group by w.driver_id, w.partner_id
  ),
  routes as (
    select r.driver_id, s.partner_id, sum(r.amount) as revenue, string_agg(distinct r.code, ', ') as route
    from public.partner_statement_routes r
    join public.partner_statements s on s.id = r.statement_id
    join who on who.id = r.driver_id
    where coalesce(s.period_start, s.invoice_date) between m and m_end
      and not exists (
        select 1 from work w where w.driver_id = r.driver_id and w.partner_id is not distinct from s.partner_id
      )
    group by r.driver_id, s.partner_id
  ),
  lines as (
    select driver_id, partner_id, stops, hours, revenue, route from work
    union all
    select driver_id, partner_id, 0, 0, revenue, route from routes
  ),
  rows_ as (
    select who.id as driver_id, l.partner_id, l.stops, l.hours, l.revenue, l.route,
           row_number() over (partition by who.id order by l.revenue desc nulls last, l.partner_id) as n
    from who
    left join lines l on l.driver_id = who.id
    where l.driver_id is not null or who.status = 'Working'
  ),
  rate as (
    select distinct on (r.driver_id) r.*
    from public.driver_rates r
    join who on who.id = r.driver_id
    where r.valid_from <= m
    order by r.driver_id, r.valid_from desc
  ),
  van as (
    select distinct on (a.driver_id) a.driver_id, v.id as vehicle_id,
           coalesce(v.driver_rent_per_month, 0) as rent,
           coalesce(v.rent_per_month, 0) as lease,
           coalesce(v.insurance_per_month, 0) as insurance
    from public.vehicle_assignments a
    join public.vehicles v on v.id = a.vehicle_id
    join who on who.id = a.driver_id
    where a.starts_on <= m_end and (a.ends_on is null or a.ends_on >= m)
    order by a.driver_id, a.starts_on desc
  ),
  fuel as (
    select f.driver_id, sum(f.amount_excl) as amount
    from public.fuel_transactions f
    join who on who.id = f.driver_id and who.pays_own_fuel
    where f.occurred_on between m and m_end
    group by f.driver_id
  ),
  fines as (
    select c.driver_id, sum(p.amount) as amount
    from public.driver_charge_payments p
    join public.driver_charges c on c.id = p.charge_id
    join who on who.id = c.driver_id
    where p.pay_month = m
    group by c.driver_id
  ),
  ins as (
    insert into public.driver_months (
      driver_id, month, partner_id, route,
      delivery_stops, hours, revenue,
      stop_rate, hourly_rate,
      delivery_normal_rate, delivery_small_rate, collection_normal_rate,
      collection_small_rate, pickup_normal_rate, pickup_small_rate,
      commission, van_rent, fuel, fines,
      vehicle_id, lease_cost, insurance_cost, cost_entity,
      status, source
    )
    select r.driver_id, m, r.partner_id, r.route,
           coalesce(r.stops, 0), coalesce(r.hours, 0), r.revenue,
           rate.stop_rate, rate.hourly_rate,
           rate.delivery_normal, rate.delivery_small, rate.collection_normal,
           rate.collection_small, rate.pickup_normal, rate.pickup_small,
           case when r.n = 1 then coalesce(rate.commission, ag.commission, 0) else 0 end,
           case when r.n = 1 then coalesce(van.rent, 0) else 0 end,
           case when r.n = 1 then round(coalesce(fuel.amount, 0), 2) else 0 end,
           case when r.n = 1 then coalesce(fines.amount, 0) else 0 end,
           case when r.n = 1 then van.vehicle_id end,
           case when r.n = 1 then coalesce(van.lease, 0) else 0 end,
           case when r.n = 1 then coalesce(van.insurance, 0) else 0 end,
           coalesce(who.cost_entity, 'Team Cargo B.V.'),
           'Draft', 'Portal'
    from rows_ r
    join who on who.id = r.driver_id
    left join public.agencies ag on ag.id = who.agency_id
    left join rate on rate.driver_id = r.driver_id
    left join van on van.driver_id = r.driver_id
    left join fuel on fuel.driver_id = r.driver_id
    left join fines on fines.driver_id = r.driver_id
    returning 1
  )
  select count(*) into written from ins;
  return written;
end;
$$;

revoke all on function public.driver_month_fill(date, uuid) from public, anon;
grant execute on function public.driver_month_fill(date, uuid) to authenticated;

commit;
