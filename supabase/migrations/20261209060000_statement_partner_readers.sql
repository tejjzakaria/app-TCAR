-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Statements read per partner, with drivers matched automatically.
--
--   partner_statements.daily_file_path/_name   the partner's daily report uploaded
--                                              with the statement (DPD's Excel)
--   partner_statements.review                  what the import could not match,
--                                              to check: { tours_not_billed, ... }
--   partner_statement_routes.matching          who drove the route, as matched:
--                                              { source, people: [{ name, phone,
--                                              driver_id, how, days, saturdays,
--                                              work, candidates }], measures }
--   partner_driver_names                       a name in a partner's report that
--                                              was confirmed to be a driver, so
--                                              next month matches it again

alter table public.partner_statements
  add column if not exists daily_file_path text,
  add column if not exists daily_file_name text,
  add column if not exists review jsonb check (review is null or jsonb_typeof(review) = 'object');
comment on column public.partner_statements.daily_file_path is
  'The partner''s daily report uploaded with the statement (DPD: Excel with one row per tour and day), in the partner-statements bucket.';
comment on column public.partner_statements.review is
  'What the import could not match, for the statement page to show: { tours_not_billed: [code], period: { from, to } }.';

alter table public.partner_statement_routes
  add column if not exists matching jsonb check (matching is null or jsonb_typeof(matching) = 'object');
comment on column public.partner_statement_routes.matching is
  'Who drove the route, as matched on import and corrected since: { source: excel | planning | previous, people: [{ name, phone, driver_id, how, days, saturdays, work: { stops, parcels, pickups, cr, total, saturday_stops }, candidates }], measures: { line: work key } }. Pay splits each line by the people''s work.';

create table if not exists public.partner_driver_names (
  partner_id text not null references public.partners (id) on delete cascade,
  name_key text not null check (name_key ~ '^[a-z0-9]+$'),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (partner_id, name_key)
);
comment on table public.partner_driver_names is
  'A name as a partner writes it in its reports (lower case, letters and digits only), confirmed to be this driver.';

alter table public.partner_driver_names enable row level security;
revoke all on public.partner_driver_names from anon;
grant select, insert, update, delete on public.partner_driver_names to authenticated, service_role;

drop policy if exists "Can view" on public.partner_driver_names;
drop policy if exists "Can add" on public.partner_driver_names;
drop policy if exists "Can change" on public.partner_driver_names;
drop policy if exists "Can remove" on public.partner_driver_names;
create policy "Can view" on public.partner_driver_names for select to authenticated
  using ((select private.may('invoicing', 1)));
create policy "Can add" on public.partner_driver_names for insert to authenticated
  with check ((select private.may('invoicing', 2)));
create policy "Can change" on public.partner_driver_names for update to authenticated
  using ((select private.may('invoicing', 2))) with check ((select private.may('invoicing', 2)));
create policy "Can remove" on public.partner_driver_names for delete to authenticated
  using ((select private.may('invoicing', 2)));
