-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Checking a driver's work and pay on a partner statement (decided 2026-12-07).
--
-- Invoicing is now only partner statements: a statement is read from the PDF,
-- a driver is set per route, and the driver's pay follows from the route's
-- lines (stops, packages, surcharges) times the driver's own rates. Per
-- driver and statement someone checks the figures and marks them checked.
--
--   partner_statement_routes.entered   counts entered for a route where they
--                                      differ from what the statement says,
--                                      e.g. {"delivery_stops": 1248}.
--   partner_statement_drivers          (was partner_statement_driver_costs,
--                                      never used) one row per driver and
--                                      statement: what comes off their pay,
--                                      surcharges, the client name on their
--                                      invoice, and who checked it. A null
--                                      amount means "work it out": van rent
--                                      from their van, fuel from their card,
--                                      fines from what is due that month,
--                                      surcharges from the statement.

begin;

alter table public.partner_statement_routes
  add column entered jsonb check (entered is null or jsonb_typeof(entered) = 'object');
comment on column public.partner_statement_routes.entered is
  'Counts entered for this route where they differ from the statement (keys as in driver_months: delivery_stops, delivery_normal, … and hours).';

alter table public.partner_statement_driver_costs rename to partner_statement_drivers;

alter table public.partner_statement_drivers
  alter column van_rent drop not null,
  alter column van_rent drop default,
  alter column fuel drop not null,
  alter column fuel drop default,
  alter column fines drop not null,
  alter column fines drop default,
  alter column advance drop not null,
  alter column advance drop default,
  add column other_costs numeric(10, 2) check (other_costs between 0 and 100000),
  add column surcharges numeric(10, 2) check (surcharges between -100000 and 100000),
  add column client_name text check (client_name is null or btrim(client_name) <> ''),
  add column checked_at timestamptz,
  add column checked_by uuid references auth.users (id) on delete set null;

comment on table public.partner_statement_drivers is
  'A driver on a partner statement: what comes off their pay, surcharges, the client name on their invoice and who checked it. Null amounts are worked out.';
comment on column public.partner_statement_drivers.surcharges is
  'Surcharges paid to the driver in euros; null: the statement''s Saturday and D12 surcharges on their routes.';
comment on column public.partner_statement_drivers.checked_at is 'When someone marked this driver''s work and pay checked.';

commit;
