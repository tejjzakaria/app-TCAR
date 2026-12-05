-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Back office: room for what the HR, fleet and partner spreadsheets track, so
-- they can be imported (part 2 of the import plan; part 1 was security).
--
--   drivers               + names split, work email, employment status, leave
--                           date and reason, days available, automatic-only licence
--   driver_private        + EU citizen, payroll tax credit (loonheffingskorting)
--   driver_external_ids   the driver's number in ADP, Kenjo, Shiftbase, ...;
--                           most sheets are matched on the ADP number
--   driver_contracts      contract 1, 2, 3 ... with employer and dates
--   driver_documents      + KIWA, NIWO, dangerous-goods training, partner badge;
--                           badges belong to one partner; issue date, reference
--                           number (never for ID or licence numbers), scan
--   vehicles              plate, VIN, ownership and rental, APK, RVV permit
--   vehicle_assignments   who drove which vehicle when, for which depot and route
--   fuel_cards            last 4 digits and who has it; never the PIN
--   driver_charges        fines and damage costs passed on to drivers
--   driver_charge_payments  their instalments, deducted from pay
--   driver_items          uniform, shoes and scanners on loan
--   shifts                one row per driver per working day (Shiftbase, Kenjo)
--   partner_work          what partners pay for, per route and day: hours,
--                           stops, rate and amount (FedEx, Transmission)
--
-- Who can do what (Admin can always do everything; everyone needs two-step sign-in):
--   read by the whole team: drivers, documents, external ids, vehicles and
--     their assignments, fuel cards, items, shifts
--   contracts             HR and Finance read; HR changes
--   charges               HR and Finance read; Finance changes
--   partner_work          Finance only (it is revenue)
--
-- Large imports: shifts and partner_work log only changes and deletions in the
-- audit log, not every imported row.

begin;

-- ── Drivers: details from the Employee list ──────────────────────────────

alter table public.drivers
  add column first_name text,
  add column name_prefix text, -- "van", "de", "el"
  add column last_name text,
  add column email text,       -- work email; the private one is in driver_private
  add column employment text not null default 'Active'
    check (employment in ('Onboarding', 'Active', 'Offboarded', 'Never started')),
  add column left_on date,
  add column leave_reason text,
  add column available_days smallint[] not null default '{}'
    check (available_days <@ '{1,2,3,4,5,6,7}'::smallint[]), -- ISO weekdays, 1 = Monday
  add column licence_automatic_only boolean not null default false,
  add constraint drivers_left_check check (left_on is null or started_on is null or left_on >= started_on),
  add constraint drivers_email_check check (email is null or email = lower(email));

comment on column public.drivers.status is 'Planning status: Working, Starting, Available or On leave.';
comment on column public.drivers.employment is 'Where the driver is in employment: Onboarding, Active, Offboarded or Never started.';
create index drivers_email_idx on public.drivers (email);
create index drivers_employment_idx on public.drivers (employment);

alter table public.driver_private
  add column eu_citizen boolean,
  add column payroll_tax_credit boolean,     -- loonheffingskorting applied
  add column payroll_tax_credit_from date;

-- ── Numbers in other systems ─────────────────────────────────────────────

create table public.driver_external_ids (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  system text not null check (system in ('ADP', 'Timesheet', 'Kenjo', 'Shiftbase', 'Ementor')),
  external_id text not null check (external_id <> ''),
  unique (system, external_id)
);
create index on public.driver_external_ids (driver_id);
comment on table public.driver_external_ids is
  'The driver''s number in payroll and time-tracking systems. A partner''s own id (FedEx id, Amazon id) is on the placement.';

-- ── Contracts ────────────────────────────────────────────────────────────

create table public.driver_contracts (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  number smallint not null check (number > 0),  -- contract 1, 2, 3 ...
  employer text not null default 'Team Cargo',  -- or the payrolling company
  contract_type text not null default 'Fixed-term'
    check (contract_type in ('Agency', 'Fixed-term', 'Permanent', 'On call')),
  hours_per_week numeric(4, 1) check (hours_per_week is null or hours_per_week between 0 and 60),
  starts_on date not null,
  ends_on date,
  notes text,
  check (ends_on is null or ends_on >= starts_on),
  unique (driver_id, number)
);

-- ── Documents: more types, badges per partner ────────────────────────────

alter table public.driver_documents drop constraint driver_documents_doc_type_check;
alter table public.driver_documents drop constraint driver_documents_driver_id_doc_type_key;
alter table public.driver_documents
  add constraint driver_documents_doc_type_check check (doc_type in (
    'ID card', 'Driving licence', 'Residence permit', 'VOG certificate', 'BSN registration',
    'KIWA statement', 'NIWO certificate', 'Dangerous goods training', 'Partner badge'
  )),
  add column partner_id text references public.partners (id) on delete cascade,
  add column issued_on date,
  add column requested_on date,
  add column reference text,
  add column file_path text, -- object in the driver-documents bucket
  -- Identity numbers stay as the last 4 characters only.
  add constraint driver_documents_reference_check check (
    reference is null or doc_type not in ('ID card', 'Driving licence', 'Residence permit', 'BSN registration')
  ),
  add constraint driver_documents_badge_check check (partner_id is null or doc_type = 'Partner badge'),
  add constraint driver_documents_dates_check check (expires_on is null or issued_on is null or expires_on >= issued_on),
  add constraint driver_documents_one_per_type unique nulls not distinct (driver_id, doc_type, partner_id);
create index on public.driver_documents (partner_id);
comment on column public.driver_documents.reference is 'KIWA, NIWO or badge number. Never an ID, licence or BSN number.';

-- ── Vehicles ─────────────────────────────────────────────────────────────

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  plate text not null unique check (plate ~ '^[A-Z0-9]+$'), -- without dashes: "VDB14R"
  vin text unique,
  make text,
  model text,
  vehicle_class text check (vehicle_class in ('Van', 'Box truck', 'Car', 'Other')),
  length_m numeric(4, 2),
  max_mass_kg int check (max_mass_kg is null or max_mass_kg > 0),
  build_year smallint,
  first_registered_on date,
  apk_expires_on date,
  rvv_permit_until date,          -- RVV exemption for city centres
  ownership text check (ownership in ('Owned', 'Leased', 'Rented', 'Partner')),
  provider text,                  -- Avis, Hertz, Mobility Center, the leasing company
  rent_per_month numeric(10, 2) check (rent_per_month is null or rent_per_month >= 0),
  rent_from date,
  rent_until date,
  insurer text,
  km_start int,
  status text not null default 'Active' check (status in ('Active', 'Off road', 'Returned', 'Sold')),
  notes text,
  created_at timestamptz not null default now(),
  check (rent_until is null or rent_from is null or rent_until >= rent_from)
);

create table public.vehicle_assignments (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  driver_id uuid references public.drivers (id) on delete set null,
  depot_id text references public.depots (id) on delete set null,
  route text,
  starts_on date not null,
  ends_on date,
  check (ends_on is null or ends_on >= starts_on)
);
create index on public.vehicle_assignments (vehicle_id);
create index on public.vehicle_assignments (driver_id);
create index on public.vehicle_assignments (depot_id);
-- A vehicle has at most one current assignment.
create unique index vehicle_assignments_one_current on public.vehicle_assignments (vehicle_id) where ends_on is null;

-- ── Fuel cards ───────────────────────────────────────────────────────────

create table public.fuel_cards (
  id uuid primary key default gen_random_uuid(),
  provider text,                  -- Shell, Travelcard, ...
  card_last4 text not null check (card_last4 ~ '^[0-9]{4}$'),
  driver_id uuid references public.drivers (id) on delete set null,
  vehicle_id uuid references public.vehicles (id) on delete set null,
  issued_on date,
  returned_on date,
  status text not null default 'Active' check (status in ('Active', 'Blocked', 'Returned')),
  notes text,
  check (returned_on is null or issued_on is null or returned_on >= issued_on)
);
create index on public.fuel_cards (driver_id);
create index on public.fuel_cards (vehicle_id);
comment on table public.fuel_cards is 'Fuel cards. Only the last 4 digits; PINs are never stored.';

-- ── Charges passed on to drivers ─────────────────────────────────────────

create table public.driver_charges (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  kind text not null check (kind in ('Traffic fine', 'Damage', 'Equipment', 'Uniform', 'Other')),
  occurred_on date,
  amount numeric(10, 2) not null check (amount > 0),
  description text,
  location text,
  reference text,                 -- decision number of the fine (CJIB / beschikkingsnummer)
  vehicle_id uuid references public.vehicles (id) on delete set null,
  plate text,                     -- as written on the fine, when the vehicle is not on file
  status text not null default 'Open' check (status in ('Open', 'Deducting', 'Settled', 'Waived', 'Disputed')),
  recorded_on date,
  settled_on date,
  created_at timestamptz not null default now()
);
create index on public.driver_charges (driver_id);
create index on public.driver_charges (vehicle_id);
create index on public.driver_charges (status);

create table public.driver_charge_payments (
  id uuid primary key default gen_random_uuid(),
  charge_id uuid not null references public.driver_charges (id) on delete cascade,
  pay_month date not null check (extract(day from pay_month) = 1), -- first day of the month
  amount numeric(10, 2) not null check (amount > 0),
  deducted_on date,
  unique (charge_id, pay_month)
);

-- ── Items on loan ────────────────────────────────────────────────────────

create table public.driver_items (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  item text not null check (item in (
    'Rain jacket', 'Winter jacket', 'T-shirt', 'Sweater', 'Trousers', 'Vest', 'Safety shoes', 'Scanner', 'Other'
  )),
  size text,
  quantity smallint not null default 1 check (quantity > 0),
  issued_on date,
  returned_on date,
  deposit numeric(8, 2) check (deposit is null or deposit >= 0),
  charged numeric(8, 2) check (charged is null or charged >= 0), -- passed on when not returned
  notes text,
  check (returned_on is null or issued_on is null or returned_on >= issued_on)
);
create index on public.driver_items (driver_id);

-- ── Daily shifts ─────────────────────────────────────────────────────────

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  depot_id text references public.depots (id) on delete set null, -- null when the source does not say
  work_date date not null,
  route text,
  vehicle_class text check (vehicle_class in ('Van', 'Box truck', 'Car', 'Other')),
  starts_at timestamptz,
  ends_at timestamptz,
  break_minutes int not null default 0 check (break_minutes between 0 and 600),
  hours numeric(5, 2) check (hours is null or hours between 0 and 24), -- worked, without breaks
  source text not null check (source in ('Shiftbase', 'Kenjo', 'Partner', 'Manual')),
  source_ref text,                -- the row's id in the source, so an import can run twice
  approved boolean not null default false,
  note text,
  created_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  unique (source, source_ref)
);
create index on public.shifts (driver_id, work_date);
create index on public.shifts (depot_id, work_date);
create index on public.shifts (work_date);

-- ── What partners pay for ────────────────────────────────────────────────

create table public.partner_work (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null references public.partners (id) on delete cascade,
  depot_id text references public.depots (id) on delete set null,
  work_date date not null,
  period_end date,                -- the partner's settlement week or period
  route text,
  driver_id uuid references public.drivers (id) on delete set null,
  driver_name text,               -- as the partner wrote it, kept while unmatched
  activity text,                  -- "Hourly route", "Cluster base", "Stops", "Box truck", ...
  vehicle_class text check (vehicle_class in ('Van', 'Box truck', 'Car', 'Other')),
  starts_at timestamptz,
  ends_at timestamptz,
  break_minutes int check (break_minutes is null or break_minutes between 0 and 600),
  hours numeric(6, 2) check (hours is null or hours >= 0),
  stops int check (stops is null or stops >= 0),
  stops_delivered int check (stops_delivered is null or stops_delivered >= 0),
  stops_billable int check (stops_billable is null or stops_billable >= 0),
  quantity numeric(12, 3),
  rate numeric(10, 4),
  amount numeric(12, 2),          -- may be negative for corrections and deductions
  source text not null check (source in (
    'FedEx settlement', 'FedEx cluster', 'FedEx stop scans', 'Transmission rides', 'Transmission box trucks', 'Statement', 'Manual'
  )),
  source_ref text,
  statement_id uuid references public.partner_statements (id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  unique (source, source_ref)
);
create index on public.partner_work (partner_id, work_date);
create index on public.partner_work (driver_id, work_date);
create index on public.partner_work (depot_id);
create index on public.partner_work (statement_id);
comment on table public.partner_work is
  'What a partner pays for, per route and day. Stop scans are counted per route and day; recipients'' addresses and tracking numbers are not stored.';

-- ── Audit ────────────────────────────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array[
    'driver_external_ids', 'driver_contracts', 'vehicles', 'vehicle_assignments', 'fuel_cards',
    'driver_charges', 'driver_charge_payments', 'driver_items'
  ] loop
    execute format(
      'create trigger audit after insert or update or delete on public.%I for each row execute function private.audit_row()', t
    );
  end loop;
end $$;
-- Imported in thousands: log changes and deletions only.
create trigger audit after update or delete on public.shifts
  for each row execute function private.audit_row();
create trigger audit after update or delete on public.partner_work
  for each row execute function private.audit_row();

-- ── Row Level Security ───────────────────────────────────────────────────

-- read: null = everyone on the team; otherwise these roles (plus Admin).
-- write: roles that may add and change rows; remove: roles that may delete.
create or replace function pg_temp.secure(t text, read text[], write text[], remove text[])
returns void
language plpgsql
as $$
declare
  rule text := case when read is null then '(select private.is_staff())'
                    else format('(select private.has_role(variadic %L::text[]))', read) end;
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('revoke all on public.%I from anon, public', t);
  execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  execute format('create policy "Team can read" on public.%I for select to authenticated using (%s)', t, rule);
  rule := format('(select private.has_role(variadic %L::text[]))', write);
  execute format('create policy "Allowed roles can add" on public.%I for insert to authenticated with check (%s)', t, rule);
  execute format('create policy "Allowed roles can change" on public.%I for update to authenticated using (%s) with check (%s)', t, rule, rule);
  rule := format('(select private.has_role(variadic %L::text[]))', remove);
  execute format('create policy "Allowed roles can remove" on public.%I for delete to authenticated using (%s)', t, rule);
end;
$$;

--                     table                    read              write                  remove
select pg_temp.secure('driver_external_ids',    null,             '{HR,Recruiter}',      '{HR}');
select pg_temp.secure('driver_contracts',       '{HR,Finance}',   '{HR}',                '{HR}');
select pg_temp.secure('vehicles',               null,             '{Planner,Finance}',   '{Planner}');
select pg_temp.secure('vehicle_assignments',    null,             '{Planner}',           '{Planner}');
select pg_temp.secure('fuel_cards',             null,             '{Planner,Finance}',   '{Planner,Finance}');
select pg_temp.secure('driver_charges',         '{HR,Finance}',   '{Finance}',           '{Finance}');
select pg_temp.secure('driver_charge_payments', '{HR,Finance}',   '{Finance}',           '{Finance}');
select pg_temp.secure('driver_items',           null,             '{HR,Planner}',        '{HR,Planner}');
select pg_temp.secure('shifts',                 null,             '{Planner,Finance}',   '{Planner,Finance}');
select pg_temp.secure('partner_work',           '{Finance}',      '{Finance}',           '{Finance}');

drop function pg_temp.secure(text, text[], text[], text[]);

commit;
