-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- The Rates page is gone: driver pay is now set per route on each partner
-- statement (see partner_statement_routes). Nothing reads these tables any more.
-- Dropping a table also drops its policies and indexes.

drop table if exists public.rate_history;
drop table if exists public.rate_changes;
drop table if exists public.rate_overrides;
drop table if exists public.rate_values;
