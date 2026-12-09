/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { addDays, daysBetween, todayIso } from "@/lib/dates";
import { loadArchived } from "@/lib/archive/server";
import { fetchAll } from "@/lib/fetch-all";
import type { RdwData } from "@/lib/fleet/rdw";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import type { Incident } from "./incidents";
import type { VanCheck } from "./van-checks";
import type { Assignment, DateState, FleetData, FuelCard, Vehicle } from "./view";

/** A date this close (in days) counts as "due soon". */
const SOON_DAYS = 30;

type One<T> = T | null;

/** Where a deadline such as the APK stands today. */
export function dateState(iso: string | null, today: string): DateState {
  if (!iso) return "none";
  const left = daysBetween(today, iso);
  if (left < 0) return "expired";
  return left <= SOON_DAYS ? "soon" : "ok";
}

const VEHICLE =
  "id, plate, make, model, vehicle_class, build_year, apk_expires_on, rvv_permit_until, ownership, provider, rent_per_month, rent_until, insurer, status, notes, first_registered_on, length_m" as const;

/**
 * Every vehicle with its RDW details and archive state; without the archive
 * columns while the database has none yet (migration 20261208190000 not applied).
 */
async function loadVehicles(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"]) {
  const read = (select: string) =>
    fetchAll<VehicleRow>((from, to) => supabase.from("vehicles").select(select).order("plate").range(from, to), "vehicles");
  try {
    return await read(`${VEHICLE}, rdw, rdw_checked_at, archived_at, archived_reason`);
  } catch (e) {
    if (!(e instanceof Error) || !/archived/.test(e.message)) throw e;
    return (await read(`${VEHICLE}, rdw, rdw_checked_at`)).map((v) => ({ ...v, archived_at: null, archived_reason: null }));
  }
}

/** Drivers for the pickers: archived ones left out (all of them while the database has no archive column yet). */
async function loadPickDrivers(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"]) {
  const read = (archived: boolean) =>
    fetchAll<{ id: string; full_name: string }>((from, to) => {
      const q = supabase.from("drivers").select("id, full_name");
      return (archived ? q.is("archived_at", null) : q).order("full_name").order("id").range(from, to);
    }, "drivers");
  try {
    return await read(true);
  } catch (e) {
    if (!(e instanceof Error) || !/archived/.test(e.message)) throw e;
    return read(false);
  }
}

type VehicleRow = {
  id: string;
  plate: string;
  make: string | null;
  model: string | null;
  vehicle_class: string | null;
  build_year: number | null;
  apk_expires_on: string | null;
  rvv_permit_until: string | null;
  ownership: string | null;
  provider: string | null;
  rent_per_month: number | null;
  rent_until: string | null;
  insurer: string | null;
  status: string;
  notes: string | null;
  first_registered_on: string | null;
  length_m: number | null;
  rdw: RdwData | null;
  rdw_checked_at: string | null;
  archived_at: string | null;
  archived_reason: string | null;
};

/** Everything the Fleet page shows, read as the signed-in user. */
export async function loadFleet(): Promise<FleetData> {
  const { supabase } = await requireUser();
  const today = todayIso();

  type AssignmentRow = {
    id: string;
    vehicle_id: string;
    route: string | null;
    starts_on: string;
    ends_on: string | null;
    driver: One<{ id: string; full_name: string }>;
    depot: One<{ city: string; partner: One<{ name: string }> }>;
  };
  type CardRow = {
    id: string;
    provider: string | null;
    card_last4: string | null;
    issued_on: string | null;
    returned_on: string | null;
    status: string;
    notes: string | null;
    driver: One<{ id: string; full_name: string }>;
    vehicle: One<{ plate: string }>;
  };

  type CheckRow = {
    id: string;
    day: string;
    plate: string;
    method: string;
    matched: boolean;
    photos: Record<string, { path: string; taken_at: string }> | null;
    damage: boolean | null;
    damage_note: string | null;
    completed_at: string | null;
    handled_at: string | null;
    handled_by: string | null;
    driver: One<{ id: string; full_name: string }>;
    planned: One<{ plate: string }>;
    shift: One<{ route: string | null; depot: One<{ city: string; partner: One<{ name: string }> }> }>;
    clock: { clock_in_at: string; clock_out_at: string | null; break_minutes: number | null }[] | null;
  };
  type IncidentRow = {
    id: string;
    kind: string;
    note: string;
    photos: string[] | null;
    reported_at: string;
    status: "open" | "handled";
    handled_at: string | null;
    handled_by: string | null;
    depot: One<{ city: string; partner: One<{ name: string }> }>;
    vehicle: One<{ plate: string }>;
    driver: One<{ id: string; full_name: string }>;
    reporter: One<{ id: string; full_name: string }>;
  };
  const since = addDays(today, -60);

  // Incidents team leaders reported (a year back). Before migration 20261209080000 there is no table: none.
  const incidentsP = supabase
    .from("incidents")
    .select(
      "id, kind, note, photos, reported_at, status, handled_at, handled_by, depot:depots(city, partner:partners(name)), vehicle:vehicles(plate), driver:drivers!incidents_driver_id_fkey(id, full_name), reporter:drivers!incidents_reported_by_fkey(id, full_name)",
    )
    .gte("reported_at", addDays(today, -365))
    .order("reported_at", { ascending: false })
    .limit(2000)
    .then(({ data, error }) => (error ? [] : ((data ?? []) as unknown as IncidentRow[])));

  const [vehicleRows, allAssignments, allCards, allChecks, driverRows, archived, incidentRows] = await Promise.all([
    loadVehicles(supabase),
    fetchAll<AssignmentRow>(
      (from, to) =>
        supabase
          .from("vehicle_assignments")
          .select("id, vehicle_id, route, starts_on, ends_on, driver:drivers(id, full_name), depot:depots(city, partner:partners(name))")
          .order("starts_on", { ascending: false })
          .order("id")
          .range(from, to),
      "vehicle assignments",
    ),
    fetchAll<CardRow>(
      (from, to) =>
        supabase
          .from("fuel_cards")
          .select("id, provider, card_last4, issued_on, returned_on, status, notes, driver:drivers(id, full_name), vehicle:vehicles(plate)")
          .order("id")
          .range(from, to),
      "fuel cards",
    ),
    fetchAll<CheckRow>(
      (from, to) =>
        supabase
          .from("van_checks")
          .select(
            "id, day, plate, method, matched, photos, damage, damage_note, completed_at, handled_at, handled_by, driver:drivers(id, full_name), planned:vehicles!van_checks_planned_vehicle_id_fkey(plate), shift:plan_shifts(route, depot:depots(city, partner:partners(name))), clock:shift_clocks(clock_in_at, clock_out_at, break_minutes)",
          )
          .gte("day", since)
          .order("day", { ascending: false })
          .order("started_at", { ascending: false })
          .range(from, to),
      "van checks",
    ),
    loadPickDrivers(supabase),
    loadArchived(supabase),
    incidentsP,
  ]);
  // Nothing of archived drivers and vehicles shows in the tables: their van use, fuel cards and van checks are left out.
  const archivedPlates = new Set(vehicleRows.filter((v) => archived.vehicles.has(v.id)).map((v) => v.plate));
  const gone = (driverId: string | null | undefined, plate: string | null | undefined) =>
    (!!driverId && archived.drivers.has(driverId)) || (!!plate && archivedPlates.has(plate));
  const assignmentRows = allAssignments.filter((a) => !archived.vehicles.has(a.vehicle_id) && !gone(a.driver?.id, null));
  const cardRows = allCards.filter((c) => !gone(c.driver?.id, c.vehicle?.plate));
  const checkRows = allChecks.filter((c) => !gone(c.driver?.id, c.plate));

  const plateOf = new Map(vehicleRows.map((v) => [v.id, v.plate]));
  const isCurrent = (a: { starts_on: string; ends_on: string | null }) => a.starts_on <= today && (!a.ends_on || a.ends_on >= today);
  const where = (a: AssignmentRow) => (a.depot ? (a.depot.partner ? `${a.depot.partner.name} · ${a.depot.city}` : a.depot.city) : null);

  const assignments: Assignment[] = assignmentRows.map((a) => ({
    id: a.id,
    plate: plateOf.get(a.vehicle_id) ?? "—",
    driverId: a.driver?.id ?? null,
    driver: a.driver?.full_name ?? null,
    depot: where(a),
    route: a.route,
    startsOn: a.starts_on,
    endsOn: a.ends_on,
    current: isCurrent(a),
    raw: pickRaw(a, ["route", "starts_on", "ends_on"]),
  }));

  const vehicles: Vehicle[] = vehicleRows.map((v) => {
    // Everyone driving it now (a van can be shared), newest first.
    const now = assignmentRows.filter((a) => a.vehicle_id === v.id && isCurrent(a));
    return {
      id: v.id,
      plate: v.plate,
      model: [v.make, v.model].filter(Boolean).join(" ") || null,
      vehicleClass: v.vehicle_class,
      buildYear: v.build_year,
      apk: v.apk_expires_on,
      apkState: v.status === "Active" ? dateState(v.apk_expires_on, today) : "none",
      rvv: v.rvv_permit_until,
      rvvState: v.status === "Active" ? dateState(v.rvv_permit_until, today) : "none",
      ownership: v.ownership,
      provider: v.provider,
      rentPerMonth: v.rent_per_month === null ? null : Number(v.rent_per_month),
      rentUntil: v.rent_until,
      insurer: v.insurer,
      status: v.status,
      notes: v.notes,
      firstRegistered: v.first_registered_on,
      lengthM: v.length_m === null ? null : Number(v.length_m),
      rdw: v.rdw,
      rdwCheckedAt: v.rdw_checked_at,
      archivedAt: v.archived_at,
      archivedReason: v.archived_reason,
      drivers: now.filter((a) => a.driver).map((a) => ({ id: a.driver!.id, name: a.driver!.full_name })),
      depot: now.map(where).find(Boolean) ?? null,
      route: now.map((a) => a.route).find(Boolean) ?? null,
      raw: pickRaw(v, [
        "plate",
        "make",
        "model",
        "vehicle_class",
        "build_year",
        "apk_expires_on",
        "rvv_permit_until",
        "ownership",
        "provider",
        "rent_per_month",
        "rent_until",
        "insurer",
        "status",
        "notes",
      ]),
    };
  });

  const fuelCards: FuelCard[] = cardRows
    .map((c) => ({
      id: c.id,
      provider: c.provider,
      last4: c.card_last4,
      driverId: c.driver?.id ?? null,
      driver: c.driver?.full_name ?? null,
      plate: c.vehicle?.plate ?? null,
      issuedOn: c.issued_on,
      returnedOn: c.returned_on,
      status: c.status,
      notes: c.notes,
      raw: pickRaw(c, ["provider", "card_last4", "issued_on", "returned_on", "status", "notes"]),
    }))
    .sort((a, b) => Number(a.status !== "Active") - Number(b.status !== "Active") || (a.driver ?? "~").localeCompare(b.driver ?? "~"));

  const vanChecks: VanCheck[] = checkRows.map((c) => {
    const depot = c.shift?.depot;
    const clock = c.clock?.[0] ?? null;
    return {
      id: c.id,
      day: c.day,
      plate: c.plate,
      method: c.method,
      matched: c.matched,
      planned: c.planned?.plate ?? null,
      driverId: c.driver?.id ?? null,
      driver: c.driver?.full_name ?? null,
      where: [depot ? (depot.partner ? `${depot.partner.name} ${depot.city}` : depot.city) : null, c.shift?.route].filter(Boolean).join(" · ") || null,
      photos: Object.keys(c.photos ?? {}).length,
      damage: c.damage,
      damageNote: c.damage_note,
      completed: Boolean(c.completed_at),
      // Finished without the damage question: only the QR scan (migration 20261209120000).
      qrOnly: Boolean(c.completed_at) && c.damage === null,
      clockIn: clock?.clock_in_at ?? null,
      clockOut: clock?.clock_out_at ?? null,
      handledAt: c.handled_at,
      handledBy: c.handled_by,
    };
  });

  const drivers = driverRows.map((d) => ({ id: d.id, name: d.full_name }));

  const incidents: Incident[] = incidentRows.map((i) => ({
    id: i.id,
    kind: i.kind,
    note: i.note,
    photos: i.photos?.length ?? 0,
    reportedAt: i.reported_at,
    depot: i.depot ? (i.depot.partner ? `${i.depot.partner.name} ${i.depot.city}` : i.depot.city) : null,
    plate: i.vehicle?.plate ?? null,
    driverId: i.driver?.id ?? null,
    driver: i.driver?.full_name ?? null,
    reporterId: i.reporter?.id ?? null,
    reporter: i.reporter?.full_name ?? null,
    status: i.status,
    handledAt: i.handled_at,
    handledBy: i.handled_by,
  }));

  return { vehicles, assignments, fuelCards, vanChecks, incidents, drivers };
}
