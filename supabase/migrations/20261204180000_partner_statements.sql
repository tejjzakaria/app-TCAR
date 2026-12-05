-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Partner statements: invoices or self-billing statements received from DPD,
-- GLS, FedEx and other partners. The PDF is kept in Storage; the lines read from
-- it are grouped per route, and each route gets a driver and the driver's pay.

-- ── Tables ───────────────────────────────────────────────────────────────

create table public.partner_statements (
  id uuid primary key default gen_random_uuid(),
  partner_id text references public.partners (id) on delete set null, -- null = partner not recognised
  partner_name text not null,                                          -- as printed on the document
  invoice_number text,
  invoice_date date,
  period_start date,
  period_end date,
  currency text not null default 'EUR',
  total_excl_vat numeric(12, 2),
  vat_rate numeric(5, 2),
  vat_amount numeric(12, 2),
  total_incl_vat numeric(12, 2),
  notes text,                                                          -- what the reader flagged as unclear
  file_path text not null,                                             -- object in the partner-statements bucket
  file_name text not null,
  model text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index partner_statements_created_idx on public.partner_statements (created_at desc);

create table public.partner_statement_routes (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references public.partner_statements (id) on delete cascade,
  position int not null,
  code text not null,                    -- e.g. 045, H05, M58
  label text,
  printed_subtotal numeric(12, 2),       -- as printed; null when none was printed for this route alone
  amount numeric(12, 2) not null,        -- sum of the route's lines
  driver_id uuid references public.drivers (id) on delete set null,
  driver_pay numeric(12, 2) check (driver_pay is null or driver_pay >= 0),
  unique (statement_id, position)
);
create index partner_statement_routes_statement_idx on public.partner_statement_routes (statement_id);

create table public.partner_statement_lines (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.partner_statement_routes (id) on delete cascade,
  position int not null,
  description text not null,
  quantity numeric(14, 3),
  unit_price numeric(12, 4),
  amount numeric(12, 2) not null,
  remark text,
  unique (route_id, position)
);

-- ── Access: signed-in staff only ─────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['partner_statements', 'partner_statement_routes', 'partner_statement_lines'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "Staff can read" on public.%I for select to authenticated using (true)', t);
    execute format('create policy "Staff can add" on public.%I for insert to authenticated with check (true)', t);
    execute format('create policy "Staff can change" on public.%I for update to authenticated using (true) with check (true)', t);
    execute format('create policy "Staff can remove" on public.%I for delete to authenticated using (true)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- ── Writes in one transaction ────────────────────────────────────────────
-- Both run as the caller (security invoker), so the policies above apply.

-- Saves a statement with its routes and lines. Returns the new statement id.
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
    partner_id, partner_name, invoice_number, invoice_date, period_start, period_end, currency,
    total_excl_vat, vat_rate, vat_amount, total_incl_vat, notes, file_path, file_name, model
  ) values (
    payload->>'partner_id', payload->>'partner_name', payload->>'invoice_number',
    (payload->>'invoice_date')::date, (payload->>'period_start')::date, (payload->>'period_end')::date,
    coalesce(payload->>'currency', 'EUR'),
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
      insert into partner_statement_lines (route_id, position, description, quantity, unit_price, amount, remark)
      values (rid, li, l->>'description', (l->>'quantity')::numeric, (l->>'unit_price')::numeric,
              (l->>'amount')::numeric, l->>'remark');
    end loop;
  end loop;

  return sid;
end $$;

-- Sets the driver and pay of a statement's routes.
-- assignments: [{ "route_id": uuid, "driver_id": uuid | null, "driver_pay": number | null }, ...]
create or replace function public.save_partner_statement_pay(statement uuid, assignments jsonb)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  a jsonb;
  n int := 0;
  hit int;
begin
  for a in select * from jsonb_array_elements(assignments) loop
    update partner_statement_routes
       set driver_id = (a->>'driver_id')::uuid,
           driver_pay = (a->>'driver_pay')::numeric
     where id = (a->>'route_id')::uuid and statement_id = statement;
    get diagnostics hit = row_count;
    if hit = 0 then
      raise exception 'Route % is not on statement %', a->>'route_id', statement;
    end if;
    n := n + 1;
  end loop;
  update partner_statements set updated_at = now() where id = statement;
  return n;
end $$;

revoke execute on function public.import_partner_statement(jsonb) from public, anon;
revoke execute on function public.save_partner_statement_pay(uuid, jsonb) from public, anon;
grant execute on function public.import_partner_statement(jsonb) to authenticated;
grant execute on function public.save_partner_statement_pay(uuid, jsonb) to authenticated;

-- ── Storage: private bucket for the PDFs ─────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('partner-statements', 'partner-statements', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

create policy "Staff can read partner statements" on storage.objects
  for select to authenticated using (bucket_id = 'partner-statements');
create policy "Staff can upload partner statements" on storage.objects
  for insert to authenticated with check (bucket_id = 'partner-statements');
create policy "Staff can remove partner statements" on storage.objects
  for delete to authenticated using (bucket_id = 'partner-statements');
