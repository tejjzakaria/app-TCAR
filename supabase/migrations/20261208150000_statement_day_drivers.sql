-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Statements read from a partner's Excel export (FedEx's package list) and
-- routes driven by more than one driver.
--
--   partner_statement_lines.driver_id   who drove that line's day, where it is
--                                       not the route's driver (null: the
--                                       route's driver)
--   partner_statement_routes.details    what the export says about the route:
--                                       packages, stops, payable and
--                                       non-payable stops, scan codes, per day
--
-- The partner-statements bucket also takes .xlsx files.

alter table public.partner_statement_lines
  add column if not exists driver_id uuid references public.drivers (id) on delete set null;
create index if not exists partner_statement_lines_driver_idx
  on public.partner_statement_lines (driver_id) where driver_id is not null;
comment on column public.partner_statement_lines.driver_id is
  'Who drove this line (its day), where not the route''s driver. Null: the route''s driver.';

alter table public.partner_statement_routes
  add column if not exists details jsonb check (details is null or jsonb_typeof(details) = 'object');
comment on column public.partner_statement_routes.details is
  'What an Excel export says about the route: { packages, stops, payable, non_payable, codes, days: [{ date, packages, stops, payable, non_payable, codes }] }.';

update storage.buckets
   set allowed_mime_types = array['application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
 where id = 'partner-statements';

-- Saves a statement with its routes and lines (and each route's details). Returns the new statement id.
create or replace function public.import_partner_statement(payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  sid uuid;
  rid uuid;
  r jsonb;
  l jsonb;
  ri int := 0;
  li int;
begin
  insert into partner_statements (
    partner_id, partner_name, invoice_number, invoice_date, period_start, period_end, currency, group_label,
    total_excl_vat, vat_rate, vat_amount, total_incl_vat, notes, file_path, file_name, model
  ) values (
    payload->>'partner_id', payload->>'partner_name', payload->>'invoice_number',
    (payload->>'invoice_date')::date, (payload->>'period_start')::date, (payload->>'period_end')::date,
    coalesce(payload->>'currency', 'EUR'), coalesce(nullif(payload->>'group_label', ''), 'Route'),
    (payload->>'total_excl_vat')::numeric, (payload->>'vat_rate')::numeric,
    (payload->>'vat_amount')::numeric, (payload->>'total_incl_vat')::numeric,
    payload->>'notes', payload->>'file_path', payload->>'file_name', payload->>'model'
  ) returning id into sid;

  for r in select * from jsonb_array_elements(payload->'routes') loop
    ri := ri + 1;
    insert into partner_statement_routes (statement_id, position, code, label, printed_subtotal, amount, details)
    values (sid, ri, r->>'code', r->>'label', (r->>'printed_subtotal')::numeric, (r->>'amount')::numeric,
            case when jsonb_typeof(r->'details') = 'object' then r->'details' end)
    returning id into rid;

    li := 0;
    for l in select * from jsonb_array_elements(r->'lines') loop
      li := li + 1;
      insert into partner_statement_lines (route_id, position, description, line_date, quantity, unit_price, amount, remark)
      values (rid, li, l->>'description', (l->>'date')::date, (l->>'quantity')::numeric, (l->>'unit_price')::numeric,
              (l->>'amount')::numeric, l->>'remark');
    end loop;
  end loop;

  return sid;
end $$;

revoke execute on function public.import_partner_statement(jsonb) from public, anon;
grant execute on function public.import_partner_statement(jsonb) to authenticated;

-- Sets who drove each route and, where someone else drove some days, who drove those.
-- drivers: [{ "route_id": uuid, "driver_id": uuid | null }]
-- days:    [{ "route_id": uuid, "date": "YYYY-MM-DD", "driver_id": uuid | null }]   null: the route's driver
create or replace function public.save_statement_drivers(statement uuid, drivers jsonb, days jsonb)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  a jsonb;
  n int := 0;
  hit int;
begin
  if not private.may('invoicing', 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(drivers) is distinct from 'array' or jsonb_typeof(days) is distinct from 'array' then
    raise exception 'drivers and days must be lists' using errcode = '22023';
  end if;
  perform 1 from public.partner_statements where id = statement;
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

  for a in select value from jsonb_array_elements(days) loop
    update public.partner_statement_lines l
       set driver_id = (a ->> 'driver_id')::uuid
      from public.partner_statement_routes r
     where r.id = l.route_id
       and r.id = (a ->> 'route_id')::uuid
       and r.statement_id = statement
       and l.line_date = (a ->> 'date')::date;
    get diagnostics hit = row_count;
    if hit = 0 then
      raise exception 'no day % on route %', a ->> 'date', a ->> 'route_id' using errcode = '22023';
    end if;
    n := n + 1;
  end loop;

  -- A day set to the route's own driver is simply the route's.
  update public.partner_statement_lines l
     set driver_id = null
    from public.partner_statement_routes r
   where r.id = l.route_id and r.statement_id = statement and l.driver_id = r.driver_id;

  update public.partner_statements set updated_at = now() where id = statement;
  return n;
end $$;

comment on function public.save_statement_drivers(uuid, jsonb, jsonb) is
  'Saves who drove each route of a statement and who drove the days someone else did. Needs Invoicing "Edit".';

revoke all on function public.save_statement_drivers(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_statement_drivers(uuid, jsonb, jsonb) to authenticated;
