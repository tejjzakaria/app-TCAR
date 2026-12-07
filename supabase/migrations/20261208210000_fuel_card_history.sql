-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Who had which fuel card when (decided 2026-12-07). Until now a card only
-- knew who has it today (fuel_cards.driver_id). Fines, fill-ups and damage
-- are checked against the driver who had the van and the card on the day, and
-- older periods are typed in by hand from the driver profile.
--
--   fuel_card_assignments   one row per period a driver had a card; ends_on
--                           null = has it now (at most one open row per card).
--
-- fuel_cards.driver_id stays the card's current holder. A trigger keeps the
-- history in step whenever it changes (Fleet page, bulk edits, imports): the
-- open period ends the day before and a new one starts today (taken back with
-- no new driver: it ends today), unless the portal already opened the new
-- period itself with its own first day.
-- Vans already have their history in vehicle_assignments.

begin;

create table public.fuel_card_assignments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.fuel_cards (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  starts_on date not null,
  ends_on date,
  created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index on public.fuel_card_assignments (card_id, starts_on);
create index on public.fuel_card_assignments (driver_id, starts_on);
create unique index fuel_card_assignments_one_open on public.fuel_card_assignments (card_id) where ends_on is null;
comment on table public.fuel_card_assignments is
  'Who had which fuel card when. ends_on null = has it now. Kept in step with fuel_cards.driver_id by a trigger.';

-- The card's current holder as history: since it was issued, or since its first fill-up charged to them.
insert into public.fuel_card_assignments (card_id, driver_id, starts_on)
select c.id, c.driver_id, least(
  coalesce(c.issued_on, current_date),
  coalesce((select min(f.occurred_on) from public.fuel_transactions f where f.card_id = c.id and f.driver_id = c.driver_id), current_date)
)
from public.fuel_cards c
where c.driver_id is not null;

-- ── Keep the history in step with fuel_cards.driver_id ──────────────────────

create or replace function private.fuel_card_history()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.driver_id is not distinct from old.driver_id then
    return new;
  end if;
  -- Whoever else had it stops the day before the new driver starts (or on the day their period started);
  -- a card taken back with no new driver stops today.
  update public.fuel_card_assignments a
     set ends_on = greatest(a.starts_on, case when new.driver_id is null then current_date else current_date - 1 end)
   where a.card_id = new.id
     and a.ends_on is null
     and a.driver_id is distinct from new.driver_id;
  if new.driver_id is not null and not exists (
    select 1 from public.fuel_card_assignments a
     where a.card_id = new.id and a.driver_id = new.driver_id and a.ends_on is null
  ) then
    insert into public.fuel_card_assignments (card_id, driver_id, starts_on) values (new.id, new.driver_id, current_date);
  end if;
  return new;
end;
$$;

create trigger history after insert or update of driver_id on public.fuel_cards
  for each row execute function private.fuel_card_history();

create trigger audit after insert or update or delete on public.fuel_card_assignments
  for each row execute function private.audit_row();

-- ── Row Level Security: as fuel cards (Fleet) ──────────────────────────────

alter table public.fuel_card_assignments enable row level security;
revoke all on public.fuel_card_assignments from anon;
grant select, insert, update, delete on public.fuel_card_assignments to authenticated, service_role;

create policy "Can view" on public.fuel_card_assignments for select to authenticated
  using ((select private.may('fleet', 1)) or (select private.may('invoicing', 1)));
create policy "Can add" on public.fuel_card_assignments for insert to authenticated
  with check ((select private.may('fleet', 2)));
create policy "Can change" on public.fuel_card_assignments for update to authenticated
  using ((select private.may('fleet', 2))) with check ((select private.may('fleet', 2)));
create policy "Can remove" on public.fuel_card_assignments for delete to authenticated
  using ((select private.may('fleet', 3)));

commit;
