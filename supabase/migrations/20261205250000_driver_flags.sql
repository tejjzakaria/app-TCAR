-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Review flags: things the spreadsheet import was not sure about, per driver.
--
-- The import links rows from 15 sheets to drivers. Some links are guesses (a
-- first name only, part of a name), some facts are worked out rather than read
-- (working now, a partner inferred from FedEx's settlements, a start date
-- nobody wrote down), and some rows were merged. Each of those becomes a flag
-- on the driver, shown on the Drivers page until someone marks it as checked.
--
-- Who can do what (Admin can do everything):
--   read:  the whole team, like drivers
--   mark as checked, add, remove: HR

begin;

create table public.driver_flags (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  kind text not null check (kind in ('Guessed match', 'Worked out', 'Approximate date', 'Merged', 'Left out')),
  source text not null check (char_length(source) between 1 and 80),     -- the sheet, e.g. "Shiftbase"
  message text not null check (char_length(message) between 1 and 500),  -- one plain sentence
  row_count int check (row_count is null or row_count > 0),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by text,
  check ((resolved_at is null) = (resolved_by is null))
);
create index driver_flags_open_idx on public.driver_flags (driver_id) where resolved_at is null;

alter table public.driver_flags enable row level security;
revoke all on public.driver_flags from anon, public;
grant select, insert, update, delete on public.driver_flags to authenticated;
create policy "Team can read" on public.driver_flags for select to authenticated using ((select private.is_staff()));
create policy "HR can add" on public.driver_flags for insert to authenticated with check ((select private.has_role('HR')));
create policy "HR can change" on public.driver_flags for update to authenticated using ((select private.has_role('HR'))) with check ((select private.has_role('HR')));
create policy "HR can remove" on public.driver_flags for delete to authenticated using ((select private.has_role('HR')));

-- Like every other table: additions, changes and deletions go to the activity log.
create trigger audit after insert or update or delete on public.driver_flags
  for each row execute function private.audit_row();

commit;
