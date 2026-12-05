/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Formatters } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import type { PlanDepot, PlanDriver, PlanShift, PlanVehicle } from "./types";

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
  | { code: "notPlaced" }
  | { code: "apk"; plate: string; expiresOn: string }
  | { code: "vanTwice"; plate: string }
  | { code: "vanGone" };

/** Warnings that need attention (the rest is information). */
export const isSerious = (w: Warning) => w.code !== "noAnswer" && w.code !== "notPlaced";

export type Lookup = {
  drivers: Map<string, PlanDriver>;
  vehicles: Map<string, PlanVehicle>;
  shiftsByDay: Map<string, PlanShift[]>;
};

export function lookup(drivers: PlanDriver[], vehicles: PlanVehicle[], shifts: PlanShift[]): Lookup {
  const byDay = new Map<string, PlanShift[]>();
  for (const s of shifts) byDay.set(s.day, [...(byDay.get(s.day) ?? []), s]);
  return { drivers: new Map(drivers.map((d) => [d.id, d])), vehicles: new Map(vehicles.map((v) => [v.id, v])), shiftsByDay: byDay };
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
  const elsewhere = sameDay.filter((x) => x.driverId === s.driverId).map((x) => x.depotId);
  if (elsewhere.length) out.push({ code: "twice", depotIds: elsewhere });
  if (driver && !driver.placements.some((p) => p.depotId === s.depotId)) out.push({ code: "notPlaced" });
  if (s.vehicleId) {
    const v = l.vehicles.get(s.vehicleId);
    if (!v) out.push({ code: "vanGone" });
    else {
      if (v.apkExpiresOn && v.apkExpiresOn < s.day) out.push({ code: "apk", plate: v.plate, expiresOn: v.apkExpiresOn });
      if (sameDay.some((x) => x.vehicleId === s.vehicleId)) out.push({ code: "vanTwice", plate: v.plate });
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
    case "twice":
      return tw.twice(w.depotIds.map((id) => depotName(depots.get(id))).join(", "));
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
