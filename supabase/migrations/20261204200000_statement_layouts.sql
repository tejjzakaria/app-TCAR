-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Partner statements come in many layouts: some bill per route, others per
-- tour, driver or vehicle, and some list each day separately. Keep what the
-- document groups by, and the day of each line when it has one.

alter table public.partner_statements add column if not exists group_label text not null default 'Route';
alter table public.partner_statement_lines add column if not exists line_date date;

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
    insert into partner_statement_routes (statement_id, position, code, label, printed_subtotal, amount)
    values (sid, ri, r->>'code', r->>'label', (r->>'printed_subtotal')::numeric, (r->>'amount')::numeric)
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
