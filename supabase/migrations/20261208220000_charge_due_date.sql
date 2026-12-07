-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- The last day to pay a fine (uiterste betaaldatum on the CJIB decision), so
-- the driver profile can show the next deadline (decided 2026-12-07).

begin;

alter table public.driver_charges add column due_on date;
comment on column public.driver_charges.due_on is 'The last day to pay the fine, as written on the decision.';

commit;
