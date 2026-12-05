-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Gives service_role (the role behind the project's secret keys) the access it
-- has on a standard Supabase project: every table, sequence and function in
-- public, now and for tables created later.
--
-- The earlier migrations granted only to authenticated and relied on Supabase's
-- default grants for service_role, which this project does not have, so the
-- spreadsheet import (scripts/import) could not write with the secret key.
--
-- Nothing changes for signed-in users or the access rules: service_role is
-- only used by server-side scripts holding the secret key, and it already
-- bypasses Row Level Security. Changes it makes still go to the activity log
-- (as "System").

begin;

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

commit;
