-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- The Reports page is gone, and nothing reads its two tables any more:
-- report_months (monthly figures) and partner_retention. Both are empty.
-- Dropping a table also drops its policies, triggers and indexes.
--
-- The "reports" permission area goes with them: it is removed from anyone's
-- access list that still has it (lib/access.ts no longer offers it).
-- Past activity log entries about these tables stay as they are.

begin;

drop table if exists public.partner_retention;
drop table if exists public.report_months;

update public.team_members
set access = access - 'reports'
where access ? 'reports';

commit;
