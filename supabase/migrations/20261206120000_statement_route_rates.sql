-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- A route can pay the driver its own rate for a kind of line (a hard route pays
-- more, say). The statement keeps its shares explicitly: one standard share per
-- kind of line, plus any route that has its own. Each line's driver_rate is then
-- the route's own rate when it has one, else the standard share; a route's pay
-- is quantity × that rate over its lines. Route rates are remembered per partner
-- and route code, so the same route on the next statement starts with them.

create table public.partner_statement_rates (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references public.partner_statements (id) on delete cascade,
  -- null: the standard share for the whole statement.
  route_id uuid references public.partner_statement_routes (id) on delete cascade,
  description text not null,
  unit_price numeric(12, 4),
  driver_rate numeric(12, 4) not null check (driver_rate >= 0),
  updated_at timestamptz not null default now()
);
create unique index partner_statement_rates_key on public.partner_statement_rates (
  statement_id,
  coalesce(route_id, '00000000-0000-0000-0000-000000000000'::uuid),
  description,
  coalesce(unit_price, -1)
);
create index partner_statement_rates_route_idx on public.partner_statement_rates (route_id) where route_id is not null;

comment on table public.partner_statement_rates is
  'Driver share per unit on a partner statement: the standard one per kind of line (route_id null) and any route''s own rate.';

alter table public.partner_statement_rates enable row level security;
create policy "Can view" on public.partner_statement_rates for select to authenticated using ((select private.may('invoicing', 1)));
create policy "Can add" on public.partner_statement_rates for insert to authenticated with check ((select private.may('invoicing', 2)));
create policy "Can change" on public.partner_statement_rates for update to authenticated
  using ((select private.may('invoicing', 2))) with check ((select private.may('invoicing', 2)));
create policy "Can remove" on public.partner_statement_rates for delete to authenticated using ((select private.may('invoicing', 2)));
revoke all on public.partner_statement_rates from anon;
grant select, insert, update, delete on public.partner_statement_rates to authenticated;

-- Shares already saved become the statement's standard shares.
insert into public.partner_statement_rates (statement_id, description, unit_price, driver_rate)
select r.statement_id, l.description, l.unit_price, max(l.driver_rate)
  from public.partner_statement_lines l
  join public.partner_statement_routes r on r.id = l.route_id
 where l.driver_rate is not null
 group by r.statement_id, l.description, l.unit_price;

-- Remembered shares can belong to one route code of the partner.
alter table public.partner_driver_rates add column route_code text;
comment on column public.partner_driver_rates.route_code is
  'The partner''s route code this rate is for; null for the standard share of that kind of line.';
drop index public.partner_driver_rates_key;
create unique index partner_driver_rates_key on public.partner_driver_rates (
  partner_id,
  coalesce(route_code, ''),
  description,
  coalesce(unit_price, -1)
);

-- drivers: [{ "route_id": uuid, "driver_id": uuid | null }]
-- rates:   [{ "route_id": uuid | null, "description": text, "unit_price": number | null, "driver_rate": number | null }]
--          route_id null: the standard share; a route: that route's own rate. A null rate removes it.
create or replace function public.save_partner_statement(statement uuid, drivers jsonb, rates jsonb)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  a jsonb;
  n int := 0;
  hit int;
  pid text;
  route uuid;
  rcode text;
  price numeric;
  rate numeric;
  descr text;
begin
  if not private.may('invoicing', 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(drivers) is distinct from 'array' or jsonb_typeof(rates) is distinct from 'array' then
    raise exception 'drivers and rates must be lists' using errcode = '22023';
  end if;
  select partner_id into pid from public.partner_statements where id = statement;
  if not found then
    raise exception 'gone' using errcode = 'P0002';
  end if;

  for a in select value from jsonb_array_elements(drivers) loop
    update public.partner_statement_routes
       set driver_id = (a ->> 'driver_id')::uuid
     where id = (a ->> 'route_id')::uuid and statement_id = statement;
    get diagnostics hit = row_count;
    if hit = 0 then
      raise exception 'route % is not on this statement', a ->> 'route_id' using errcode = '22023';
    end if;
    n := n + 1;
  end loop;

  for a in select value from jsonb_array_elements(rates) loop
    route := (a ->> 'route_id')::uuid;
    descr := a ->> 'description';
    price := (a ->> 'unit_price')::numeric;
    rate := (a ->> 'driver_rate')::numeric;
    rcode := null;
    if route is not null then
      select code into rcode from public.partner_statement_routes where id = route and statement_id = statement;
      if not found then
        raise exception 'route % is not on this statement', route using errcode = '22023';
      end if;
    end if;
    -- The kind of line must be on the statement (on that route, for a route's own rate).
    perform 1
       from public.partner_statement_lines l
       join public.partner_statement_routes r on r.id = l.route_id
      where r.statement_id = statement
        and (route is null or r.id = route)
        and l.description = descr
        and l.unit_price is not distinct from price;
    if not found then
      raise exception 'no line "%" here', descr using errcode = '22023';
    end if;

    if rate is null then
      delete from public.partner_statement_rates
       where statement_id = statement
         and route_id is not distinct from route
         and description = descr
         and coalesce(unit_price, -1) = coalesce(price, -1);
    else
      insert into public.partner_statement_rates (statement_id, route_id, description, unit_price, driver_rate)
      values (statement, route, descr, price, rate)
      on conflict (statement_id, coalesce(route_id, '00000000-0000-0000-0000-000000000000'::uuid), description, coalesce(unit_price, -1))
      do update set driver_rate = excluded.driver_rate, updated_at = now();
    end if;

    if pid is not null then
      if rate is null then
        delete from public.partner_driver_rates
         where partner_id = pid
           and route_code is not distinct from rcode
           and description = descr
           and coalesce(unit_price, -1) = coalesce(price, -1);
      else
        insert into public.partner_driver_rates (partner_id, route_code, description, unit_price, driver_rate)
        values (pid, rcode, descr, price, rate)
        on conflict (partner_id, coalesce(route_code, ''), description, coalesce(unit_price, -1))
        do update set driver_rate = excluded.driver_rate, updated_at = now();
      end if;
    end if;
    n := n + 1;
  end loop;

  -- Each line: the route's own rate, else the standard share.
  update public.partner_statement_lines l
     set driver_rate = coalesce(
           (select o.driver_rate from public.partner_statement_rates o
             where o.statement_id = statement and o.route_id = l.route_id
               and o.description = l.description and o.unit_price is not distinct from l.unit_price),
           (select d.driver_rate from public.partner_statement_rates d
             where d.statement_id = statement and d.route_id is null
               and d.description = l.description and d.unit_price is not distinct from l.unit_price))
   where l.route_id in (select id from public.partner_statement_routes where statement_id = statement);

  -- Each route's pay: quantity × rate over the lines that have one; none, no pay yet.
  update public.partner_statement_routes r
     set driver_pay = p.pay
    from (
      select r2.id,
             round(sum(coalesce(l.quantity, 1) * l.driver_rate) filter (where l.driver_rate is not null), 2) as pay
        from public.partner_statement_routes r2
        left join public.partner_statement_lines l on l.route_id = r2.id
       where r2.statement_id = statement
       group by r2.id
    ) p
   where r.id = p.id and r.driver_pay is distinct from p.pay;

  update public.partner_statements set updated_at = now() where id = statement;
  return n;
end $$;

comment on function public.save_partner_statement(uuid, jsonb, jsonb) is
  'Saves route drivers, the standard driver share per kind of line and any route''s own rate, then works out each route''s driver pay. Needs Invoicing "Edit".';

revoke all on function public.save_partner_statement(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_partner_statement(uuid, jsonb, jsonb) to authenticated;
