-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Driver rates per line of a partner's invoice, in the invoice's own words:
-- DPD's "Bezorging stop", "Normaal pakket", "NSK pakket", "Afhaalpakket",
-- "Toeslag zaterdag" and so on. A driver gets a cut of each line: quantity ×
-- rate. A row without driver_id is the partner's standard rate; a row with
-- one is that driver's own rate on that partner's statements, and wins.
-- Dated by month: the latest row on or before a statement's last day applies,
-- and a partner's first standard rate for a line also covers earlier months.
--
-- Replaces partner_rates (rates per kind of work), which stays for now so the
-- version running before this one keeps working; its rates are copied here.

create table public.statement_rates (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null references public.partners (id) on delete cascade,
  -- Null: the partner's standard rate.
  driver_id uuid references public.drivers (id) on delete cascade,
  valid_from date not null check (extract(day from valid_from) = 1),
  description text not null check (length(btrim(description)) between 1 and 200),
  -- Null: the driver gets nothing for this line.
  rate numeric(10, 3) check (rate between 0 and 1000),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (partner_id, driver_id, valid_from, description)
);
create index on public.statement_rates (driver_id) where driver_id is not null;
comment on table public.statement_rates is
  'What a driver gets per unit of a partner invoice line (by its description), from valid_from on. driver_id null: the partner''s standard rate.';

create trigger touch before update on public.statement_rates for each row execute function private.touch_updated_at();
create trigger audit after insert or update or delete on public.statement_rates for each row execute function private.audit_row();

alter table public.statement_rates enable row level security;
revoke all on public.statement_rates from anon;
grant select, insert, update, delete on public.statement_rates to authenticated, service_role;

create policy "Can view" on public.statement_rates for select to authenticated
  using ((select private.may('invoicing', 1)));
create policy "Can add" on public.statement_rates for insert to authenticated
  with check ((select private.may('invoicing', 2)));
create policy "Can change" on public.statement_rates for update to authenticated
  using ((select private.may('invoicing', 2))) with check ((select private.may('invoicing', 2)));
create policy "Can remove" on public.statement_rates for delete to authenticated
  using ((select private.may('invoicing', 3)));

-- The lines each partner's invoices have, for its standard rates: one row per
-- description, in the order they first appear on a route.
create view public.partner_statement_descriptions with (security_invoker = true) as
  select s.partner_id, btrim(l.description) as description, min(l.position) as position, count(*) as lines
  from public.partner_statement_lines l
  join public.partner_statement_routes r on r.id = l.route_id
  join public.partner_statements s on s.id = r.statement_id
  where s.partner_id is not null and btrim(l.description) <> ''
  group by s.partner_id, btrim(l.description);
comment on view public.partner_statement_descriptions is
  'Each line description on a partner''s statements, for setting the partner''s standard driver rates.';
revoke all on public.partner_statement_descriptions from anon;
grant select on public.partner_statement_descriptions to authenticated, service_role;

-- Standard rates set per kind of work become rates per invoice line, for the
-- lines of that kind on the partner's statements (the same reading as
-- kindOfLine in lib/statement-pay.ts).
insert into public.statement_rates (partner_id, driver_id, valid_from, description, rate)
select partner_id, null, valid_from, description, rate
from (
  select pr.partner_id, pr.valid_from, d.description,
    case
      when s ~ 'toeslag|surcharge|\md12\M' then null
      when s ~ 'koerier|courier|\mrit\M|\mride\M' then null
      when s ~ 'stop' then pr.stop_rate
      when s ~ 'pakket|parcel|package' then
        case
          when s ~ 'afhaal|pick-?up' then case when s ~ 'klein|small' then pr.pickup_small else pr.pickup_normal end
          when s ~ '\mcoll(\.|ectie|ection)|ophaal' then case when s ~ 'klein|small' then pr.collection_small else pr.collection_normal end
          when s ~ 'klein|small' then pr.delivery_small
          when s ~ 'normaal|normal|bezorg|delivery|standaard|standard' then pr.delivery_normal
        end
      when s ~ '\m(uren|uur|hours?)\M' then pr.hourly_rate
    end as rate
  from public.partner_rates pr
  join public.partner_statement_descriptions d on d.partner_id = pr.partner_id
  cross join lateral (select lower(d.description) as s) x
) mapped
where rate is not null
on conflict do nothing;
