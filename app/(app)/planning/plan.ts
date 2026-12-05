/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { ShiftInput } from "./actions";
import type { PlanDay, PlanDriver, PlanShift, PlanningData } from "./types";

export const dayKey = (depotId: string, day: string) => `${depotId}|${day}`;

export function dayMap(days: PlanDay[]) {
  return new Map(days.map((d) => [dayKey(d.depotId, d.day), d]));
}

/**
 * A new shift for a driver at a depot on a day: their usual route there, their
 * usual van unless someone else has it that day, and the day's times.
 */
export function defaultsFor(driver: PlanDriver, depotId: string, day: string, data: PlanningData, days: Map<string, PlanDay>): ShiftInput {
  const settings = days.get(dayKey(depotId, day));
  const vanTaken = data.shifts.some((s) => s.day === day && s.vehicleId === driver.usualVehicleId && s.driverId !== driver.id);
  const van =
    driver.usualVehicleId && data.vehicles.some((v) => v.id === driver.usualVehicleId) && !vanTaken ? driver.usualVehicleId : null;
  return {
    day,
    depotId,
    driverId: driver.id,
    route: driver.placements.find((p) => p.depotId === depotId)?.route ?? null,
    vehicleId: van,
    startsAt: settings?.startsAt ?? null,
    endsAt: settings?.endsAt ?? null,
    note: null,
  };
}

/** The shift as the actions take it. */
export const inputOf = (s: PlanShift): ShiftInput => ({
  day: s.day,
  depotId: s.depotId,
  driverId: s.driverId,
  route: s.route,
  vehicleId: s.vehicleId,
  startsAt: s.startsAt,
  endsAt: s.endsAt,
  note: s.note,
});

/** Usual routes at a depot (from placements), for quick picking. */
export function routesAt(depotId: string, drivers: PlanDriver[]) {
  const set = new Set<string>();
  for (const d of drivers) for (const p of d.placements) if (p.depotId === depotId && p.route) set.add(p.route);
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** Calls a server action; a network failure becomes an error result. */
export async function run<T extends { ok: boolean }>(
  action: () => Promise<T>,
  unreachable: string,
): Promise<T | { ok: false; error: string }> {
  try {
    return await action();
  } catch {
    return { ok: false, error: unreachable };
  }
}
