-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Planning board: taking a driver off a day, clearing an availability
-- answer, putting a day back to its standard week and making a new link for
-- a driver are ordinary planning edits, so they need Planning "edit" (2)
-- instead of "edit + delete". Publishing a week goes to the activity log.

begin;

do $$
declare
  t text;
begin
  foreach t in array array['plan_shifts', 'driver_availability', 'roster_days', 'availability_links'] loop
    execute format('drop policy "Can remove" on public.%I', t);
    execute format(
      'create policy "Can remove" on public.%I for delete to authenticated using ((select private.may(''planning'', 2)))', t
    );
  end loop;
end $$;

create trigger audit after insert or update or delete on public.plan_weeks
  for each row execute function private.audit_row();

commit;
