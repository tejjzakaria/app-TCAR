-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991

-- Placement history: moving a driver to another depot ends their placement and
-- starts a new one, instead of overwriting the depot on the old row. Every row
-- stays, so a driver's placements are where they were and where they are now.
--
--   * placements.note: why the placement started (e.g. "Moved to Utrecht at the
--     partner's request"), shown in the history.
--   * change_placement(): ends a placement the day before a new one starts and
--     adds the new one, in one transaction. It runs as the signed-in person, so
--     the placements rules (Placements, level 2) decide who may do it.

begin;

alter table public.placements
  add column if not exists note text check (note is null or char_length(note) <= 300);

comment on column public.placements.note is 'Why this placement started, e.g. a move from another depot. Shown in the placement history.';

create or replace function public.change_placement(
  from_placement uuid,
  new_depot text,
  new_starts_on date,
  new_contract_type text default null,
  new_route text default null,
  new_partner_ref text default null,
  new_note text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  prev public.placements;
  new_id uuid;
begin
  if not private.may('placements', 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if new_starts_on is null or new_depot is null then
    raise exception 'depot and start date are required' using errcode = '22023';
  end if;

  select * into prev from public.placements p where p.id = from_placement for update;
  if not found then
    raise exception 'placement not found' using errcode = 'P0002';
  end if;
  -- The old placement keeps at least its first day.
  if new_starts_on <= prev.starts_on then
    raise exception 'the new placement must start after %', prev.starts_on using errcode = '22023', hint = 'starts_too_early';
  end if;
  -- One that already ended before the new start has nothing to end.
  if prev.ends_on is not null and prev.ends_on < new_starts_on - 1 then
    raise exception 'placement already ended on %', prev.ends_on using errcode = '22023', hint = 'already_ended';
  end if;

  update public.placements p set ends_on = new_starts_on - 1 where p.id = prev.id;

  insert into public.placements (driver_id, depot_id, contract_type, starts_on, route, partner_ref, note)
  values (
    prev.driver_id,
    new_depot,
    coalesce(new_contract_type, prev.contract_type),
    new_starts_on,
    nullif(btrim(new_route), ''),
    nullif(btrim(new_partner_ref), ''),
    nullif(btrim(new_note), '')
  )
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function public.change_placement(uuid, text, date, text, text, text, text) from public, anon;
grant execute on function public.change_placement(uuid, text, date, text, text, text, text) to authenticated;

commit;
