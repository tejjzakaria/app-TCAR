/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Formatters } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import type { PlanDay, PlanDepot, PlanDriver, PlanShift, PlanVehicle } from "./types";

/**
 * Things to look at on a planned shift. None of them stops planning: an
 * expired document or a driver who said no is shown, and the planner decides.
 */
export type Warning =
  | { code: "doc"; type: string; expiresOn: string }
  | { code: "unavailable" }
  | { code: "noAnswer" }
  | { code: "onLeave" }
  | { code: "twice"; depotIds: string[] }
  | { code: "overlap"; times: string }
  | { code: "notPlaced" }
  | { code: "apk"; plate: string; expiresOn: string }
  | { code: "vanTwice"; plate: string }
  | { code: "vanGone" };

/**
 * Warnings that need attention (the rest is information). A driver may drive
 * more than one shift a day, so "twice" is information; times that overlap
 * ("overlap") need attention.
 */
export const isSerious = (w: Warning) => w.code !== "noAnswer" && w.code !== "notPlaced" && w.code !== "twice";

export type Lookup = {
  drivers: Map<string, PlanDriver>;
  vehicles: Map<string, PlanVehicle>;
  shiftsByDay: Map<string, PlanShift[]>;
  /** "driverId|day" of drivers planned at a depot this person may not see. */
  elsewhere: Set<string>;
  /** Each depot's times per day ("depotId|day"), for shifts without their own. */
  days: Map<string, PlanDay>;
};

/** Stands for a depot the planner may not see, in "twice" warnings and the drivers panel. */
export const OTHER_DEPOT = "";

export function lookup(
  drivers: PlanDriver[],
  vehicles: PlanVehicle[],
  shifts: PlanShift[],
  elsewhere: { driverId: string; day: string }[] = [],
  days: PlanDay[] = [],
): Lookup {
  const byDay = new Map<string, PlanShift[]>();
  for (const s of shifts) byDay.set(s.day, [...(byDay.get(s.day) ?? []), s]);
  return {
    drivers: new Map(drivers.map((d) => [d.id, d])),
    vehicles: new Map(vehicles.map((v) => [v.id, v])),
    shiftsByDay: byDay,
    elsewhere: new Set(elsewhere.map((e) => `${e.driverId}|${e.day}`)),
    days: new Map(days.map((d) => [`${d.depotId}|${d.day}`, d])),
  };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d/;
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** A shift's planned times (its own, else the depot's that day) as minutes from midnight; null when not known. */
function spanOf(s: PlanShift, l: Lookup): { from: number; to: number; label: string } | null {
  const day = l.days.get(`${s.depotId}|${s.day}`);
  const start = s.startsAt ?? day?.startsAt ?? null;
  const end = s.endsAt ?? day?.endsAt ?? null;
  if (!start || !end || !TIME.test(start) || !TIME.test(end)) return null;
  const from = minutesOf(start);
  let to = minutesOf(end);
  // An end at or before the start is the next morning.
  if (to <= from) to += 24 * 60;
  return { from, to, label: `${start.slice(0, 5)}–${end.slice(0, 5)}` };
}

/** Whether two shifts' planned times overlap; unknown times count as overlapping (as in the database). */
export function shiftsOverlap(a: PlanShift, b: PlanShift, l: Lookup): boolean {
  const x = spanOf(a, l);
  const y = spanOf(b, l);
  return !x || !y || (x.from < y.to && y.from < x.to);
}

/**
 * Where each driver is planned on a day: their depot ids, OTHER_DEPOT for one
 * the planner may not see (a driver may have several shifts). `skip` leaves
 * out one shift.
 */
export function plannedOn(l: Lookup, day: string, skip?: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (driverId: string, depotId: string) => {
    const list = out.get(driverId) ?? [];
    if (!list.includes(depotId)) list.push(depotId);
    out.set(driverId, list);
  };
  for (const s of l.shiftsByDay.get(day) ?? []) if (s.id !== skip) add(s.driverId, s.depotId);
  for (const k of l.elsewhere) {
    const [driverId, d] = k.split("|");
    if (d === day) add(driverId, OTHER_DEPOT);
  }
  return out;
}

/** Warnings about the driver on a day, whether or not they are planned yet. */
export function driverWarnings(driver: PlanDriver, day: string): Warning[] {
  const out: Warning[] = [];
  for (const d of driver.documents) if (d.expiresOn < day) out.push({ code: "doc", type: d.type, expiresOn: d.expiresOn });
  if (driver.status === "On leave") out.push({ code: "onLeave" });
  const a = driver.availability[day];
  if (a === false) out.push({ code: "unavailable" });
  else if (a === undefined) out.push({ code: "noAnswer" });
  return out;
}

/** Everything to look at on one planned shift. */
export function shiftWarnings(s: PlanShift, l: Lookup): Warning[] {
  const driver = l.drivers.get(s.driverId);
  const out: Warning[] = driver ? driverWarnings(driver, s.day) : [];
  const sameDay = (l.shiftsByDay.get(s.day) ?? []).filter((x) => x.id !== s.id);
  const mine = sameDay.filter((x) => x.driverId === s.driverId);
  // The driver's other shifts that day: fine (information), unless the times overlap.
  const clash = mine.filter((x) => shiftsOverlap(s, x, l));
  if (clash.length) out.push({ code: "overlap", times: clash.map((x) => spanOf(x, l)?.label ?? "?").join(", ") });
  const elsewhere = [...new Set(mine.map((x) => x.depotId))];
  if (l.elsewhere.has(`${s.driverId}|${s.day}`)) elsewhere.push(OTHER_DEPOT);
  if (elsewhere.length) out.push({ code: "twice", depotIds: elsewhere });
  if (driver && !driver.placements.some((p) => p.depotId === s.depotId)) out.push({ code: "notPlaced" });
  if (s.vehicleId) {
    const v = l.vehicles.get(s.vehicleId);
    if (!v) out.push({ code: "vanGone" });
    else {
      if (v.apkExpiresOn && v.apkExpiresOn < s.day) out.push({ code: "apk", plate: v.plate, expiresOn: v.apkExpiresOn });
      // The same van on the driver's own other shift that day is fine.
      if (sameDay.some((x) => x.vehicleId === s.vehicleId && x.driverId !== s.driverId)) out.push({ code: "vanTwice", plate: v.plate });
    }
  }
  return out;
}

/** The warning as a sentence. */
export function describe(w: Warning, t: Messages<"planning">, f: Formatters, depots: Map<string, PlanDepot>): string {
  const tw = t.warnings;
  switch (w.code) {
    case "doc":
      return tw.doc(t.docTypes[w.type as keyof typeof t.docTypes] ?? w.type, f.date(w.expiresOn));
    case "unavailable":
      return tw.unavailable;
    case "noAnswer":
      return tw.noAnswer;
    case "onLeave":
      return tw.onLeave;
    case "overlap":
      return tw.overlap(w.times);
    case "twice":
      return tw.twice(w.depotIds.map((id) => (id === OTHER_DEPOT ? tw.otherDepot : depotName(depots.get(id)))).join(", "));
    case "notPlaced":
      return tw.notPlaced;
    case "apk":
      return tw.apk(w.plate, f.date(w.expiresOn));
    case "vanTwice":
      return tw.vanTwice(w.plate);
    case "vanGone":
      return tw.vanGone;
  }
}

/** "FedEx Amsterdam"; a depot named after its partner ("DPD depot") keeps its own name. */
export const depotName = (d: PlanDepot | undefined) =>
  d ? (d.city.toLowerCase().startsWith(d.partner.toLowerCase()) ? d.city : `${d.partner} ${d.city}`) : "—";

/** "Jan de Vries" → "Jan V." for tight spaces. */
export function shortName(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name;
  const last = parts[parts.length - 1];
  return `${parts[0]} ${last[0]?.toUpperCase() ?? ""}.`;
}
