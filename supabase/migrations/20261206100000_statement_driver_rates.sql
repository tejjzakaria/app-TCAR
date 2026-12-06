-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver pay on partner statements comes from a share per unit, not a typed total.
-- For each kind of line on a statement (description + the partner's unit price)
-- someone with Invoicing "Edit" sets what the driver gets per unit; a route's
-- driver pay is then the sum of quantity × share over its lines (a line without
-- a quantity counts once). The shares are remembered per partner, so the next
-- statement from that partner starts with them filled in.

alter table public.partner_statement_lines
  add column driver_rate numeric(12, 4) check (driver_rate is null or driver_rate >= 0);

comment on column public.partner_statement_lines.driver_rate is
  'What the driver gets per unit of this line (per line when it has no quantity). Set per kind of line with save_partner_statement.';

create table public.partner_driver_rates (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null references public.partners (id) on delete cascade,
  description text not null,
  unit_price numeric(12, 4),
  driver_rate numeric(12, 4) not null check (driver_rate >= 0),
  updated_at timestamptz not null default now()
);
-- One remembered share per partner and kind of line; a line without a unit price is its own kind.
create unique index partner_driver_rates_key on public.partner_driver_rates (partner_id, description, coalesce(unit_price, -1));

comment on table public.partner_driver_rates is
  'Last driver share per unit used for a kind of statement line, per partner. Fills in the next statement.';

alter table public.partner_driver_rates enable row level security;
create policy "Can view" on public.partner_driver_rates for select to authenticated using ((select private.may('invoicing', 1)));
create policy "Can add" on public.partner_driver_rates for insert to authenticated with check ((select private.may('invoicing', 2)));
create policy "Can change" on public.partner_driver_rates for update to authenticated
  using ((select private.may('invoicing', 2))) with check ((select private.may('invoicing', 2)));
create policy "Can remove" on public.partner_driver_rates for delete to authenticated using ((select private.may('invoicing', 2)));
revoke all on public.partner_driver_rates from anon;
grant select, insert, update, delete on public.partner_driver_rates to authenticated;

-- Typing a route's pay is gone: it is worked out from the shares.
drop function public.save_partner_statement_pay(uuid, jsonb);

-- drivers: [{ "route_id": uuid, "driver_id": uuid | null }]
-- rates:   [{ "description": text, "unit_price": number | null, "driver_rate": number | null }]  (null rate clears it)
create function public.save_partner_statement(statement uuid, drivers jsonb, rates jsonb)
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
  price numeric;
  rate numeric;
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
    price := (a ->> 'unit_price')::numeric;
    rate := (a ->> 'driver_rate')::numeric;
    update public.partner_statement_lines l
       set driver_rate = rate
      from public.partner_statement_routes r
     where r.id = l.route_id
       and r.statement_id = statement
       and l.description = a ->> 'description'
       and l.unit_price is not distinct from price;
    get diagnostics hit = row_count;
    if hit = 0 then
      raise exception 'no line "%" on this statement', a ->> 'description' using errcode = '22023';
    end if;
    if pid is not null then
      if rate is null then
        delete from public.partner_driver_rates
         where partner_id = pid and description = a ->> 'description' and coalesce(unit_price, -1) = coalesce(price, -1);
      else
        insert into public.partner_driver_rates (partner_id, description, unit_price, driver_rate)
        values (pid, a ->> 'description', price, rate)
        on conflict (partner_id, description, coalesce(unit_price, -1))
        do update set driver_rate = excluded.driver_rate, updated_at = now();
      end if;
    end if;
    n := n + 1;
  end loop;

  -- Each route's pay: quantity × share over the lines that have a share; none, no pay yet.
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
  'Saves route drivers and the driver share per kind of line, then works out each route''s driver pay. Needs Invoicing "Edit".';

revoke all on function public.save_partner_statement(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_partner_statement(uuid, jsonb, jsonb) to authenticated;
