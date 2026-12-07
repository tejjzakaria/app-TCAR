-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- What comes off a driver's pay on a partner statement, before their invoice.
--
-- After a statement is imported and the driver shares are set, each driver on
-- it gets four amounts filled in: van rent (bushuur), fuel (tank), fines
-- (boetes) and an advance already paid (voorschot). What the driver is paid
-- is their driver pay on the statement minus these. A saved row, even with
-- every amount at zero, means the driver is ready to invoice.
--
--   partner_statement_driver_costs   one row per statement and driver.
--
-- Same access as the statement: Invoicing "view" to see, "edit" to change.

begin;

create table public.partner_statement_driver_costs (
  statement_id uuid not null references public.partner_statements (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  van_rent numeric(10, 2) not null default 0 check (van_rent between 0 and 100000),
  fuel numeric(10, 2) not null default 0 check (fuel between 0 and 100000),
  fines numeric(10, 2) not null default 0 check (fines between 0 and 100000),
  advance numeric(10, 2) not null default 0 check (advance between 0 and 100000),
  updated_at timestamptz not null default now(),
  primary key (statement_id, driver_id)
);
create index on public.partner_statement_driver_costs (driver_id);
comment on table public.partner_statement_driver_costs is
  'Van rent, fuel, fines and advance taken off a driver''s pay on a partner statement, before their invoice.';

create trigger touch before update on public.partner_statement_driver_costs
  for each row execute function private.touch_updated_at();
create trigger audit after insert or update or delete on public.partner_statement_driver_costs
  for each row execute function private.audit_row();

alter table public.partner_statement_driver_costs enable row level security;
revoke all on public.partner_statement_driver_costs from anon;
grant select, insert, update, delete on public.partner_statement_driver_costs to authenticated, service_role;
create policy "Can view" on public.partner_statement_driver_costs for select to authenticated
  using ((select private.may('invoicing', 1)));
create policy "Can add" on public.partner_statement_driver_costs for insert to authenticated
  with check ((select private.may('invoicing', 2)));
create policy "Can change" on public.partner_statement_driver_costs for update to authenticated
  using ((select private.may('invoicing', 2))) with check ((select private.may('invoicing', 2)));
create policy "Can remove" on public.partner_statement_driver_costs for delete to authenticated
  using ((select private.may('invoicing', 2)));

commit;
