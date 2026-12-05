-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Clean slate: remove the demo data so the portal starts empty.
--
-- Kept: sign-in accounts (auth.users, profiles, notification_prefs), the team
-- list and company details, the five partner companies (without their demo
-- details) and every imported partner statement with its routes, lines and PDF.
--
-- DELETE, not TRUNCATE ... CASCADE: partner_statement_routes references drivers,
-- and a cascading truncate would empty it. DELETE runs each foreign key's own
-- rule instead, so a statement route just loses its driver (on delete set null).

begin;

delete from public.timesheets;
delete from public.placements;
delete from public.partner_requests;
delete from public.roster_days;
delete from public.driver_documents;
delete from public.drivers;
delete from public.depots;
delete from public.applications;
delete from public.invoices;
delete from public.report_months;
delete from public.partner_retention;

update public.partners set account_manager = null, contract_renews_on = null;

commit;
