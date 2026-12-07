-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991

-- RDW (Dutch vehicle register) data on each vehicle.
--
-- vehicles.rdw holds the register's details for the plate (category, body,
-- fuel, emissions, size, payload, list price…), as read from an RDW export.
-- rdw_checked_at says when; rdw is null with a date when the RDW knew nothing
-- about the plate. The details the Fleet page already keeps in their own
-- columns (make, model, APK, first registration, length) are set from it too.
-- Plates the fleet does not have yet are added as new vehicles.

begin;

alter table public.vehicles
  add column rdw jsonb check (rdw is null or jsonb_typeof(rdw) = 'object'),
  add column rdw_checked_at timestamptz;

comment on column public.vehicles.rdw is 'Details from the RDW register for this plate, as last imported. Null with rdw_checked_at set: the RDW had no data.';
comment on column public.vehicles.rdw_checked_at is 'When the RDW details were last imported.';

-- Sets RDW details on the vehicles whose plate is in rows, in one go, and
-- adds the plates that are not in the fleet yet as new Active vehicles:
--   rows: [{plate, rdw, make, model, apk_expires_on, first_registered_on,
--           build_year, length_m, vehicle_class}]
-- Plates without dashes, as stored. A null rdw means the RDW had no data:
-- only the check date changes, and such a plate is never added. Make, model,
-- APK, first registration and length follow the RDW when it has them; build
-- year and vehicle class are only filled in when empty, as those are kept by
-- hand.
-- Returns {"updated": ["VDB14R", ...], "added": ["V13PTS", ...]}.
create or replace function public.import_rdw(rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  updated text[];
  added text[];
begin
  if not private.may('fleet', 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(rows) is distinct from 'array' then
    raise exception 'rows must be an array' using errcode = '22023';
  end if;

  with r as (
    select *
    from jsonb_to_recordset(rows) as x(
      plate text,
      rdw jsonb,
      make text,
      model text,
      apk_expires_on date,
      first_registered_on date,
      build_year smallint,
      length_m numeric,
      vehicle_class text
    )
  ),
  done as (
    update public.vehicles v
    set rdw = r.rdw,
        rdw_checked_at = now(),
        make = coalesce(r.make, v.make),
        model = coalesce(r.model, v.model),
        apk_expires_on = coalesce(r.apk_expires_on, v.apk_expires_on),
        first_registered_on = coalesce(r.first_registered_on, v.first_registered_on),
        length_m = coalesce(r.length_m, v.length_m),
        build_year = coalesce(v.build_year, r.build_year),
        vehicle_class = coalesce(v.vehicle_class, r.vehicle_class)
    from r
    where v.plate = r.plate
    returning v.plate
  )
  select coalesce(array_agg(plate order by plate), '{}') into updated from done;

  with r as (
    select *
    from jsonb_to_recordset(rows) as x(
      plate text,
      rdw jsonb,
      make text,
      model text,
      apk_expires_on date,
      first_registered_on date,
      build_year smallint,
      length_m numeric,
      vehicle_class text
    )
  ),
  done as (
    insert into public.vehicles (
      plate, make, model, vehicle_class, build_year, first_registered_on, apk_expires_on, length_m, rdw, rdw_checked_at
    )
    select distinct on (r.plate)
      r.plate, r.make, r.model, r.vehicle_class, r.build_year, r.first_registered_on, r.apk_expires_on, r.length_m, r.rdw, now()
    from r
    where r.rdw is not null and r.plate <> all (updated)
    on conflict (plate) do nothing
    returning plate
  )
  select coalesce(array_agg(plate order by plate), '{}') into added from done;

  return jsonb_build_object('updated', to_jsonb(updated), 'added', to_jsonb(added));
end;
$$;

revoke all on function public.import_rdw(jsonb) from public, anon;
grant execute on function public.import_rdw(jsonb) to authenticated;

commit;
