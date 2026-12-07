-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Self-employed (ZZP) drivers and their monthly pay, as Team Cargo ran it in
-- the "Betalingen" workbook (decided 2026-12-07).
--
-- A ZZP driver has their own company. They are contracted through an agency
-- (Future Manager B.V.), which keeps a commission per driver per month. Each
-- month the driver is paid their OWN rates times what they did: stops,
-- normal and small packages for delivery, collection and pick-up, hours, and
-- surcharges. Van rent, fuel, fines and advances come off. Team Cargo sends
-- the agency one self-billing invoice per month for all its drivers, split
-- by the Team Cargo company that carries the cost.
--
--   drivers.engagement     Employee (payroll) or Contractor (ZZP).
--   agencies               the agencies contractors work through.
--   driver_business        a contractor's company: name, KvK, VAT number,
--                          agency, Team Cargo company, own fuel or not.
--   driver_rates           a driver's rates and commission, from a date.
--   driver_months          one driver's work in one month for one client:
--                          counts, surcharges, hours, the rates used, revenue
--                          and what came off.
--   vehicles               + insurance and road tax per month, + the rent a
--                          driver pays for the van per month (the lease Team
--                          Cargo pays is the existing rent_per_month).
--   fuel_cards             + a label ("TANKCARD 12").
--   fuel_transactions      every fill-up on a card, with the driver it is
--                          charged to.
--
-- Access: agencies, rates and months follow Invoicing; a contractor's company
-- follows Drivers to see and Invoicing to change; fuel follows Fleet. The IBAN
-- stays in driver_private (encrypted).

begin;

-- ── Employee or contractor ─────────────────────────────────────────────────

alter table public.drivers
  add column engagement text not null default 'Employee' check (engagement in ('Employee', 'Contractor'));
comment on column public.drivers.engagement is
  'Employee: on Team Cargo''s payroll. Contractor: self-employed (ZZP), paid by self-billing through an agency.';

-- The driver number used in the Betalingen workbook ("Chaffeur ID").
alter table public.driver_external_ids drop constraint driver_external_ids_system_check;
alter table public.driver_external_ids
  add constraint driver_external_ids_system_check
  check (system in ('ADP', 'Timesheet', 'Kenjo', 'Shiftbase', 'Ementor', 'Betalingen'));

-- ── Agencies ───────────────────────────────────────────────────────────────

create table public.agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (btrim(name) <> ''),
  address text,
  postcode text,
  city text,
  email text,
  phone text,
  kvk text,
  vat_number text,
  -- What the agency keeps per driver per month unless a driver's rates say otherwise.
  commission numeric(10, 2) not null default 0 check (commission between 0 and 10000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.agencies is 'Agencies self-employed drivers are contracted through; Team Cargo self-bills them monthly.';

-- ── A contractor's company ─────────────────────────────────────────────────

create table public.driver_business (
  driver_id uuid primary key references public.drivers (id) on delete cascade,
  company_name text not null check (btrim(company_name) <> ''),
  kvk text check (kvk is null or kvk ~ '^[0-9]{8}$'),
  vat_number text,
  agency_id uuid references public.agencies (id) on delete set null,
  -- The Team Cargo company that carries this driver's cost (Kostenpost).
  cost_entity text not null default 'Team Cargo B.V.'
    check (cost_entity in ('Team Cargo B.V.', 'Team Cargo Nederland B.V.')),
  -- Pays for their own fuel: fill-ups on their card come off their pay.
  pays_own_fuel boolean not null default true,
  notes text,
  updated_at timestamptz not null default now()
);
create index on public.driver_business (agency_id);
comment on table public.driver_business is
  'A self-employed driver''s company. The invoices made for them carry this name, KvK and VAT number.';

-- ── Rates ──────────────────────────────────────────────────────────────────

create table public.driver_rates (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  valid_from date not null,
  stop_rate numeric(10, 3) check (stop_rate between 0 and 1000),
  hourly_rate numeric(10, 2) check (hourly_rate between 0 and 1000),
  delivery_normal numeric(10, 3) check (delivery_normal between 0 and 1000),
  delivery_small numeric(10, 3) check (delivery_small between 0 and 1000),
  collection_normal numeric(10, 3) check (collection_normal between 0 and 1000),
  collection_small numeric(10, 3) check (collection_small between 0 and 1000),
  pickup_normal numeric(10, 3) check (pickup_normal between 0 and 1000),
  pickup_small numeric(10, 3) check (pickup_small between 0 and 1000),
  -- Null: the agency's commission.
  commission numeric(10, 2) check (commission between 0 and 10000),
  note text,
  updated_at timestamptz not null default now(),
  unique (driver_id, valid_from)
);
comment on table public.driver_rates is
  'What a driver earns per stop, per package and per hour from valid_from on; the latest row on or before a month applies.';

-- ── One driver, one month, one client ──────────────────────────────────────

create table public.driver_months (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  partner_id text references public.partners (id) on delete set null,
  -- The client as written in the source, kept when it matches no partner ("Allround").
  client text,
  route text,
  -- Counts
  delivery_stops integer not null default 0 check (delivery_stops >= 0),
  delivery_normal integer not null default 0 check (delivery_normal >= 0),
  delivery_small integer not null default 0 check (delivery_small >= 0),
  collection_stops integer not null default 0 check (collection_stops >= 0),
  collection_normal integer not null default 0 check (collection_normal >= 0),
  collection_small integer not null default 0 check (collection_small >= 0),
  pickup_stops integer not null default 0 check (pickup_stops >= 0),
  pickup_normal integer not null default 0 check (pickup_normal >= 0),
  pickup_small integer not null default 0 check (pickup_small >= 0),
  not_delivered integer not null default 0 check (not_delivered >= 0),
  hours numeric(7, 2) not null default 0 check (hours between 0 and 1000),
  -- Surcharges and fixed amounts, in euros
  express numeric(10, 2) not null default 0,
  daw numeric(10, 2) not null default 0,
  extra_writer numeric(10, 2) not null default 0,
  day_allowance numeric(10, 2) not null default 0,
  service_d10 numeric(10, 2) not null default 0,
  surcharge_d12 numeric(10, 2) not null default 0,
  fuel_surcharge numeric(10, 2) not null default 0,
  saturday_surcharge numeric(10, 2) not null default 0,
  -- The rates used this month (copied from driver_rates, editable); null: not paid that way.
  stop_rate numeric(10, 3),
  hourly_rate numeric(10, 2),
  delivery_normal_rate numeric(10, 3),
  delivery_small_rate numeric(10, 3),
  collection_normal_rate numeric(10, 3),
  collection_small_rate numeric(10, 3),
  pickup_normal_rate numeric(10, 3),
  pickup_small_rate numeric(10, 3),
  -- What the client pays Team Cargo for this work (Omzet).
  revenue numeric(12, 2),
  -- What comes off the driver's pay
  commission numeric(10, 2) not null default 0 check (commission between 0 and 10000),
  van_rent numeric(10, 2) not null default 0 check (van_rent between 0 and 100000),
  fuel numeric(10, 2) not null default 0 check (fuel between 0 and 100000),
  fines numeric(10, 2) not null default 0 check (fines between 0 and 100000),
  advance numeric(10, 2) not null default 0 check (advance between 0 and 100000),
  other_costs numeric(10, 2) not null default 0 check (other_costs between 0 and 100000),
  -- The van this month, and what it cost Team Cargo
  vehicle_id uuid references public.vehicles (id) on delete set null,
  lease_cost numeric(10, 2) not null default 0 check (lease_cost >= 0),
  insurance_cost numeric(10, 2) not null default 0 check (insurance_cost >= 0),
  cost_entity text check (cost_entity in ('Team Cargo B.V.', 'Team Cargo Nederland B.V.')),
  status text not null default 'Draft' check (status in ('Draft', 'Ready', 'Invoiced')),
  notes text,
  source text,
  source_ref text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.driver_months (month, driver_id);
create index on public.driver_months (driver_id);
create index on public.driver_months (partner_id, month);
create index on public.driver_months (vehicle_id);
comment on table public.driver_months is
  'A driver''s work in one month for one client: counts, surcharges and hours times the rates used, what came off, and the revenue.';

-- ── Van costs ──────────────────────────────────────────────────────────────

alter table public.vehicles
  add column insurance_per_month numeric(10, 2) check (insurance_per_month is null or insurance_per_month >= 0),
  add column driver_rent_per_month numeric(10, 2) check (driver_rent_per_month is null or driver_rent_per_month >= 0);
comment on column public.vehicles.insurance_per_month is 'Insurance and road tax per month.';
comment on column public.vehicles.driver_rent_per_month is 'What a driver pays per month to use this van (van rent off their pay).';

-- ── Fuel ───────────────────────────────────────────────────────────────────

alter table public.fuel_cards add column label text;
comment on column public.fuel_cards.label is 'The name on the card, e.g. "TANKCARD 12".';

create table public.fuel_transactions (
  id uuid primary key default gen_random_uuid(),
  card_id uuid references public.fuel_cards (id) on delete set null,
  driver_id uuid references public.drivers (id) on delete set null,
  vehicle_id uuid references public.vehicles (id) on delete set null,
  occurred_on date not null,
  occurred_at time,
  station text,
  product text,
  volume numeric(10, 2),
  amount_excl numeric(10, 2) not null,
  amount_incl numeric(10, 2),
  invoice_ref text,
  receipt text,
  odometer integer,
  source_ref text unique,
  created_at timestamptz not null default now()
);
create index on public.fuel_transactions (driver_id, occurred_on);
create index on public.fuel_transactions (card_id, occurred_on);
create index on public.fuel_transactions (vehicle_id);
comment on table public.fuel_transactions is 'Fill-ups on Team Cargo fuel cards, with the driver each is charged to.';

-- ── Triggers ───────────────────────────────────────────────────────────────

create trigger touch before update on public.agencies for each row execute function private.touch_updated_at();
create trigger touch before update on public.driver_business for each row execute function private.touch_updated_at();
create trigger touch before update on public.driver_rates for each row execute function private.touch_updated_at();
create trigger touch before update on public.driver_months for each row execute function private.touch_updated_at();

create trigger audit after insert or update or delete on public.agencies for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.driver_business for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.driver_rates for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.driver_months for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.fuel_transactions for each row execute function private.audit_row();

-- ── Access ─────────────────────────────────────────────────────────────────

alter table public.agencies enable row level security;
alter table public.driver_business enable row level security;
alter table public.driver_rates enable row level security;
alter table public.driver_months enable row level security;
alter table public.fuel_transactions enable row level security;

revoke all on public.agencies, public.driver_business, public.driver_rates, public.driver_months, public.fuel_transactions from anon;
grant select, insert, update, delete
  on public.agencies, public.driver_business, public.driver_rates, public.driver_months, public.fuel_transactions
  to authenticated, service_role;

create policy "Can view" on public.agencies for select to authenticated
  using ((select private.may('invoicing', 1)));
create policy "Can add" on public.agencies for insert to authenticated
  with check ((select private.may('invoicing', 2)));
create policy "Can change" on public.agencies for update to authenticated
  using ((select private.may('invoicing', 2))) with check ((select private.may('invoicing', 2)));
create policy "Can remove" on public.agencies for delete to authenticated
  using ((select private.may('invoicing', 3)));

create policy "Can view" on public.driver_business for select to authenticated
  using ((select private.may('drivers', 1)) or (select private.may('invoicing', 1)));
create policy "Can add" on public.driver_business for insert to authenticated
  with check ((select private.may('drivers', 2)) or (select private.may('invoicing', 2)));
create policy "Can change" on public.driver_business for update to authenticated
  using ((select private.may('drivers', 2)) or (select private.may('invoicing', 2)))
  with check ((select private.may('drivers', 2)) or (select private.may('invoicing', 2)));
create policy "Can remove" on public.driver_business for delete to authenticated
  using ((select private.may('drivers', 3)) or (select private.may('invoicing', 3)));

create policy "Can view" on public.driver_rates for select to authenticated
  using ((select private.may('invoicing', 1)));
create policy "Can add" on public.driver_rates for insert to authenticated
  with check ((select private.may('invoicing', 2)));
create policy "Can change" on public.driver_rates for update to authenticated
  using ((select private.may('invoicing', 2))) with check ((select private.may('invoicing', 2)));
create policy "Can remove" on public.driver_rates for delete to authenticated
  using ((select private.may('invoicing', 3)));

create policy "Can view" on public.driver_months for select to authenticated
  using ((select private.may('invoicing', 1)));
create policy "Can add" on public.driver_months for insert to authenticated
  with check ((select private.may('invoicing', 2)));
create policy "Can change" on public.driver_months for update to authenticated
  using ((select private.may('invoicing', 2))) with check ((select private.may('invoicing', 2)));
create policy "Can remove" on public.driver_months for delete to authenticated
  using ((select private.may('invoicing', 3)));

create policy "Can view" on public.fuel_transactions for select to authenticated
  using ((select private.may('fleet', 1)) or (select private.may('invoicing', 1)));
create policy "Can add" on public.fuel_transactions for insert to authenticated
  with check ((select private.may('fleet', 2)));
create policy "Can change" on public.fuel_transactions for update to authenticated
  using ((select private.may('fleet', 2))) with check ((select private.may('fleet', 2)));
create policy "Can remove" on public.fuel_transactions for delete to authenticated
  using ((select private.may('fleet', 3)));

commit;
