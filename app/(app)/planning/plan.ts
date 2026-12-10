/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { ShiftInput } from "./actions";
import type { PlanDay, PlanDriver, PlanShift, PlanningData } from "./types";

export const dayKey = (depotId: string, day: string) => `${depotId}|${day}`;

/** Remembers the depot picked on the board between visits. */
export const DEPOT_COOKIE = "tc_plan_depot";
/** The "all depots" choice in the depot switcher. */
export const ALL_DEPOTS = "all";

/** Copy weeks: the most weeks one block holds, and the most weeks one copy goes to. */
export const MAX_COPY_BLOCK = 4;
export const MAX_COPY_WEEKS = 12;
/** Copy a day: the most days one copy goes to (about six months of every day). */
export const MAX_COPY_DAYS = 186;

export function dayMap(days: PlanDay[]) {
  return new Map(days.map((d) => [dayKey(d.depotId, d.day), d]));
}

/** The van the driver had on a day (the latest one given that covers it). */
export function vanOn(driver: PlanDriver, day: string): string | null {
  let van: string | null = null;
  for (const v of driver.vans) if (v.from <= day && (!v.to || v.to >= day)) van = v.vehicleId;
  return van;
}

/**
 * The driver's own van for a day, if it is on the board and nobody else drives
 * it that day (another shift than `shiftId`).
 */
export function freeVanFor(driver: PlanDriver, day: string, data: PlanningData, shiftId?: string): string | null {
  const van = vanOn(driver, day);
  if (!van || !data.vehicles.some((v) => v.id === van)) return null;
  const taken = data.shifts.some((s) => s.day === day && s.vehicleId === van && s.driverId !== driver.id && s.id !== shiftId);
  return taken ? null : van;
}

/**
 * A new shift for a driver at a depot on a day: their usual route there, their
 * own van unless someone else has it that day, and the day's times.
 */
export function defaultsFor(
  driver: PlanDriver,
  depotId: string,
  day: string,
  data: PlanningData,
  days: Map<string, PlanDay>,
  shiftId?: string,
): ShiftInput {
  const settings = days.get(dayKey(depotId, day));
  const van = freeVanFor(driver, day, data, shiftId);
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

/** "45, 46 ,,47" → ["45", "46", "47"]: the routes of a shift, each once. */
export function splitRoutes(route: string | null | undefined): string[] {
  const seen = new Map<string, string>();
  for (const r of (route ?? "").split(",")) {
    const v = r.trim().replace(/\s+/g, " ");
    if (v && !seen.has(v.toUpperCase())) seen.set(v.toUpperCase(), v);
  }
  return [...seen.values()];
}

/** ["45", "46"] → "45, 46", as a shift stores its routes; null for none. */
export const joinRoutes = (routes: string[]) => routes.join(", ") || null;

/** Usual routes at a depot (from placements, one chip per route), for quick picking. */
export function routesAt(depotId: string, drivers: PlanDriver[]) {
  const set = new Set<string>();
  for (const d of drivers) for (const p of d.placements) if (p.depotId === depotId) for (const r of splitRoutes(p.route)) set.add(r);
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

const minutes = (v: string) => +v.slice(0, 2) * 60 + +v.slice(3, 5);

/** Minutes from start to end ("HH:MM"); an end at or before the start is the next morning. */
export function spanMinutes(startsAt: string, endsAt: string) {
  const span = minutes(endsAt) - minutes(startsAt);
  return span <= 0 ? span + 24 * 60 : span;
}

/** Hours worked, without the break, rounded to two decimals as the database stores them. */
export const workedHours = (startsAt: string, endsAt: string, breakMinutes: number) =>
  Math.round(((spanMinutes(startsAt, endsAt) - breakMinutes) / 60) * 100) / 100;

/** The break the Working Hours Act asks for this many minutes at work: 30 minutes after 5.5 hours, 45 after 10. */
export const usualBreakFor = (worked: number) => (worked > 600 ? 45 : worked > 330 ? 30 : 0);

/** The break the Working Hours Act asks for one stretch of work ("HH:MM" to "HH:MM"). */
export function usualBreak(startsAt: string, endsAt: string) {
  return usualBreakFor(spanMinutes(startsAt, endsAt));
}

/**
 * The usual break for one of a driver's shifts on a day, counting the whole
 * day (a driver may drive more than one shift): the break for all their time
 * that day, less the breaks of their other shifts. `others`: the other shifts'
 * times and breaks.
 */
export function usualDayBreak(startsAt: string, endsAt: string, others: { startsAt: string; endsAt: string; breakMinutes: number }[]) {
  const worked = others.reduce((n, o) => n + spanMinutes(o.startsAt, o.endsAt), spanMinutes(startsAt, endsAt));
  const taken = others.reduce((n, o) => n + o.breakMinutes, 0);
  return Math.max(0, usualBreakFor(worked) - taken);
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
