/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { amsterdam, date, digits, duration, email, minutes, num, round, stableId, text } from "../clean.ts";
import type { Import, Person } from "../context.ts";
import { table, ExcelDate, type Cell, type Workbook } from "../xlsx.ts";

/**
 * Daily work: Shiftbase and Kenjo clock-ins become shifts; FedEx settlements,
 * FedEx cluster lines, FedEx stop scans and Transmission's day sheets become
 * partner work (what the partner pays for).
 *
 * Stop scans are stored only as counts per route and day. Addresses, postcodes
 * and tracking numbers in that sheet are never read.
 */

function span(day: string, start: number | null, end: number | null): { starts_at: string | null; ends_at: string | null } {
  if (start === null || end === null) return { starts_at: start === null ? null : amsterdam(day, start), ends_at: null };
  const endDay = end <= start ? new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString().slice(0, 10) : day;
  return { starts_at: amsterdam(day, start), ends_at: amsterdam(endDay, end) };
}

/** Hours from an Excel duration ("08:30" as a time) or a plain number of hours. */
function hours(v: Cell): number | null {
  if (v instanceof ExcelDate) return round(v.serial * 24);
  const n = num(v);
  return n === null ? null : round(n);
}

function clampHours(h: number | null): number | null {
  return h !== null && h >= 0 && h <= 24 ? h : null;
}

function clampBreak(m: number | null): number | null {
  return m !== null && m >= 0 && m <= 600 ? m : null;
}

/** A unique, stable reference per row, from what the row says rather than where it sits in the sheet. */
function refMaker() {
  const seen = new Map<string, number>();
  return (...parts: (string | number | null)[]) => {
    const base = parts.map((p) => p ?? "").join("|");
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  };
}

export function readShiftbase(ctx: Import, wb: Workbook): void {
  const SOURCE = "Shiftbase";
  const rows = table(wb, "Shiftbase", 1);
  const timesheetOf = (raw: string) => /^\s*(\d{2,4})\s*-/.exec(raw)?.[1] ?? null;
  const nameOf = (raw: string) => raw.replace(/^\s*\d+\s*-\s*/, "");

  // First pass: rows written "226-Full Name" teach which timesheet number is whose,
  // so rows written "226-Ahmed" can be matched on the number in the second pass.
  for (const r of rows) {
    const raw = text(r.get("Naam"));
    const timesheet = raw ? timesheetOf(raw) : null;
    if (!raw || !timesheet || nameOf(raw).split(" ").length < 2) continue;
    const p = ctx.peek({ name: nameOf(raw) });
    if (p) ctx.learn(p, { timesheet });
  }

  // Route and day FedEx paid for. A shift with another name ("Dagdienst", "Route 302") on a
  // route and day FedEx paid for was FedEx work: true for 96–100% of such shifts.
  const paid = new Set<string>();
  for (const r of table(wb, "Fedex Vracht", 1)) {
    const d = date(r.get("Transaction Date"));
    const rt = digits(r.get("Route nr"));
    if (d && rt) paid.add(`${rt}|${d}`);
  }

  let n = 0;
  for (const r of rows) {
    const raw = text(r.get("Naam"));
    const day = date(r.get("Datum"));
    if (!raw || !day) continue;
    const status = text(r.get("Status"));
    if (status === "Afgekeurd") continue; // rejected in Shiftbase: not worked
    const timesheet = timesheetOf(raw);
    // "Naam2" is the sheet's own lookup of the full name; it helps when Naam is a first name only.
    const fullName = text(r.get("Naam2"));
    const first = nameOf(raw).split(" ").length < 2 && fullName ? ctx.peek({ name: fullName, onDate: day }) : null;
    const p = first ?? ctx.match(SOURCE, r.row, { name: nameOf(raw), timesheet, onDate: day, partner: "fedex", firstNameOnly: true });
    if (!p) continue;
    if (timesheet) ctx.learn(p, { timesheet });
    const shift = text(r.get("Dienst")) ?? "";
    const start = minutes(r.get("Starttijd"));
    const end = minutes(r.get("Eindtijd"));
    const routeNr = digits(r.get("Routenr"));
    const namedFedex = /fedex/i.test(shift);
    const inferred = !namedFedex && !!routeNr && paid.has(`${routeNr}|${day}`);
    const fedex = namedFedex || inferred;
    // "Route M54": a DPD route code (DPD routes in the Employee list are written the same way).
    const dpd = !fedex && /route\s*m\s*54\b/i.test(shift);
    const route = routeNr ?? /route\s*(\w+)/i.exec(shift)?.[1]?.toUpperCase() ?? null;
    const partner = fedex ? "fedex" : dpd ? "dpd" : null;
    if (inferred)
      ctx.flag(p, "Worked out", SOURCE, `fedex-inferred|${shift}`, (k) =>
        k === 1
          ? `A Shiftbase shift named "${shift}" was counted as FedEx work because FedEx paid for the same route that day.`
          : `${k} Shiftbase shifts named "${shift}" were counted as FedEx work because FedEx paid for the same route those days.`,
      );
    if (dpd)
      ctx.flag(
        p,
        "Worked out",
        SOURCE,
        `dpd-inferred|${shift}`,
        (k) =>
          `${k === 1 ? `A Shiftbase shift` : `${k} Shiftbase shifts`} named "${shift}" ${k === 1 ? "was" : "were"} counted as DPD work: M54 looks like a DPD route. Check the partner.`,
      );
    ctx.add("shifts", {
      id: stableId("shift", "Shiftbase", p.id, day, start ?? ""),
      driver_id: p.id,
      depot_id: fedex ? "fedex-ams" : dpd ? "dpd" : null,
      work_date: day,
      route,
      vehicle_class: null,
      ...span(day, start, end),
      break_minutes: clampBreak(num(r.get("Pauze"))) ?? 0,
      hours: clampHours(hours(r.get("Gewerkt"))),
      source: "Shiftbase",
      source_ref: `${p.id}|${day}|${start ?? ""}`,
      approved: status === "Goedgekeurd",
      note: namedFedex
        ? null
        : inferred
          ? `"${shift}": counted as FedEx, FedEx paid for route ${routeNr} that day`
          : dpd
            ? `"${shift}": counted as DPD`
            : shift || null,
    });
    ctx.worked(p, day, partner);
    if (fedex && route)
      routeDay.set(`${route}|${day}`, routeDay.has(`${route}|${day}`) && routeDay.get(`${route}|${day}`) !== p ? null : p);
    n++;
  }
  ctx.count(SOURCE, rows.length, n);
}

/** Who drove a FedEx route on a day, according to Shiftbase (null when two people did). */
const routeDay = new Map<string, Person | null>();

export function readKenjo(ctx: Import, wb: Workbook): void {
  const SOURCE = "Kenjo Actual";
  const rows = table(wb, "Kenjo Actual", 1);
  let n = 0;
  for (const r of rows) {
    const name = text(r.get("Medewerker"));
    const day = date(r.get("Datum"));
    if (!name || !day) continue;
    const p = ctx.match(SOURCE, r.row, { name, email: email(r.get("E-mail")), adp: digits(r.get("Medewerkernummer")), onDate: day });
    if (!p) continue;
    const start = minutes(r.get("Begintijd"));
    const ref = text(r.get("Invoer-ID")) ?? `${p.id}|${day}|${start ?? ""}`;
    ctx.add("shifts", {
      id: stableId("shift", "Kenjo", ref),
      driver_id: p.id,
      depot_id: null,
      work_date: day,
      route: null,
      vehicle_class: null,
      ...span(day, start, minutes(r.get("Eindtijd"))),
      break_minutes: clampBreak(duration(r.get("Pauze-uren"), "hours")) ?? 0,
      hours: clampHours(hours(r.get("Duur (uren)"))),
      source: "Kenjo",
      source_ref: ref,
      approved: true,
      note: null,
    });
    ctx.worked(p, day);
    n++;
  }
  ctx.count(SOURCE, rows.length, n);
}

function driverFor(
  ctx: Import,
  source: string,
  row: number,
  name: string | null,
  day: string,
  partner: string,
  firstNameOnly = false,
): Person | null {
  if (!name) return null;
  const p = ctx.match(source, row, { name, onDate: day, partner, firstNameOnly });
  if (p) ctx.worked(p, day, partner);
  return p;
}

export function readFedex(ctx: Import, wb: Workbook): void {
  // Settlement lines: what FedEx paid per route and day.
  {
    const SOURCE = "Fedex Vracht";
    const rows = table(wb, "Fedex Vracht", 1);
    const ref = refMaker();
    let n = 0;
    for (const r of rows) {
      const day = date(r.get("Transaction Date"));
      const amount = num(r.get("Settlement Amount"));
      if (!day || amount === null) continue;
      const route = text(r.get("Route nr"));
      const activity = text(r.get("Description"));
      const name = text(r.get("Naam"));
      // Lines without a usable name get the driver Shiftbase has on that route that day.
      const byRoute = route ? (routeDay.get(`${digitsOnly(route)}|${day}`) ?? null) : null;
      const named = name ? driverFor(ctx, SOURCE, r.row, name, day, "fedex", true) : null;
      const p = named ?? byRoute;
      const viaRoute = !named && !!byRoute;
      if (byRoute && viaRoute) {
        ctx.worked(byRoute, day, "fedex");
        ctx.flag(
          byRoute,
          "Worked out",
          SOURCE,
          "route-day",
          (k) =>
            `${k === 1 ? "A FedEx settlement line" : `${k} FedEx settlement lines`} without a matching driver name ${k === 1 ? "was" : "were"} linked to this driver because Shiftbase has them on that route that day.`,
        );
      }
      const start = minutes(r.get("Start Time HH:MM"));
      const end = minutes(r.get("End Time HH:MM"));
      const rate = num(r.get("Rate"));
      const sourceRef = ref(route, day, activity, start, amount);
      ctx.add("partner_work", {
        id: stableId("partner_work", "FedEx settlement", sourceRef),
        partner_id: "fedex",
        depot_id: "fedex-ams",
        work_date: day,
        period_end: date(r.get("Eind periode")),
        route,
        driver_id: p?.id ?? null,
        driver_name: name,
        activity,
        vehicle_class: /truck/i.test(activity ?? "") ? "Box truck" : /van/i.test(activity ?? "") ? "Van" : null,
        ...span(day, start, end),
        break_minutes: clampBreak(duration(r.get("Break Duration HH:MM"))),
        hours: hours(r.get("Total Hours Worked HH:MM")),
        stops: null,
        stops_delivered: null,
        stops_billable: null,
        quantity: null,
        rate: rate !== null && rate > 0 && rate < 500 ? rate : null,
        amount: round(amount),
        source: "FedEx settlement",
        source_ref: sourceRef,
        statement_id: null,
        note: viaRoute ? "Driver taken from Shiftbase (same route and day): check" : null,
      });
      n++;
    }
    ctx.count(SOURCE, rows.length, n);
  }

  // Cluster routes: a fixed base plus a price per stop.
  {
    const SOURCE = "Fedex Cluster";
    const rows = table(wb, "Fedex Cluster", 1);
    const ref = refMaker();
    let n = 0;
    for (const r of rows) {
      const day = date(r.get("Transaction Date"));
      const amount = num(r.get("Settlement Amount"));
      if (!day || amount === null) continue;
      const activity = text(r.get("Activity Description"));
      const sourceRef = ref(day, activity, amount);
      ctx.add("partner_work", {
        id: stableId("partner_work", "FedEx cluster", sourceRef),
        partner_id: "fedex",
        depot_id: "fedex-ams",
        work_date: day,
        period_end: date(r.get("Weekeinde")),
        route: null,
        driver_id: null,
        driver_name: null,
        activity,
        vehicle_class: null,
        starts_at: null,
        ends_at: null,
        break_minutes: null,
        hours: null,
        stops: null,
        stops_delivered: null,
        stops_billable: null,
        quantity: num(r.get("Quantity")),
        rate: num(r.get("Rate")),
        amount: round(amount),
        source: "FedEx cluster",
        source_ref: sourceRef,
        statement_id: null,
        note: null,
      });
      n++;
    }
    ctx.count(SOURCE, rows.length, n);
  }

  // Stop scans: counts per route and day only.
  {
    const SOURCE = "DB Stop Activity";
    const rows = table(wb, "DB Stop Activity", 1);
    const days = new Map<string, { route: string; day: string; stops: Set<string>; payable: Set<string> }>();
    for (const r of rows) {
      const day = date(r.get("Stop Date"));
      const route = text(r.get("Area/Route"));
      const stop = text(r.get("Stop ID"));
      if (!day || !route || !stop) continue; // also skips the repeated header lines
      const key = `${route}|${day}`;
      let d = days.get(key);
      if (!d) days.set(key, (d = { route, day, stops: new Set(), payable: new Set() }));
      d.stops.add(stop);
      if (/^y/i.test(text(r.get("Payable Stop")) ?? "")) d.payable.add(stop);
    }
    for (const d of days.values()) {
      const sourceRef = `${d.route}|${d.day}`;
      ctx.add("partner_work", {
        id: stableId("partner_work", "FedEx stop scans", sourceRef),
        partner_id: "fedex",
        depot_id: "fedex-ams",
        work_date: d.day,
        period_end: null,
        route: d.route,
        driver_id: null,
        driver_name: null,
        activity: "Stop scans",
        vehicle_class: null,
        starts_at: null,
        ends_at: null,
        break_minutes: null,
        hours: null,
        stops: d.stops.size,
        stops_delivered: null,
        stops_billable: d.payable.size,
        quantity: null,
        rate: null,
        amount: null,
        source: "FedEx stop scans",
        source_ref: sourceRef,
        statement_id: null,
        note: null,
      });
    }
    ctx.count(SOURCE, rows.length, days.size);
  }
}

export function readTransmission(ctx: Import, wb: Workbook): void {
  {
    const SOURCE = "Transmission Ritten";
    const rows = table(wb, "Ritten", 1);
    const ref = refMaker();
    let n = 0;
    for (const r of rows) {
      const day = date(r.get("Datum"));
      const name = text(r.get("Naam"));
      if (!day || !name) continue;
      const p = driverFor(ctx, SOURCE, r.row, name, day, "transmission", true);
      const rate = num(r.get("Stopprijs"));
      const stops = num(r.get("Stops"));
      const sourceRef = ref(day, name.toLowerCase(), text(r.get("Route")));
      ctx.add("partner_work", {
        id: stableId("partner_work", "Transmission rides", sourceRef),
        partner_id: "transmission",
        depot_id: "transmission-alm",
        work_date: day,
        period_end: null,
        route: text(r.get("Route")),
        driver_id: p?.id ?? null,
        driver_name: name,
        activity: "Delivery route",
        vehicle_class: "Van",
        starts_at: null,
        ends_at: null,
        break_minutes: null,
        hours: null,
        stops: stops !== null && stops >= 0 ? Math.round(stops) : null,
        stops_delivered: nonNegative(num(r.get("Geleverde stops"))),
        stops_billable: nonNegative(num(r.get("te factureren stops"))),
        quantity: null,
        rate: rate !== null && rate >= 3 && rate <= 10 ? rate : null,
        amount: round(num(r.get("Factuur bedrag"))),
        source: "Transmission rides",
        source_ref: sourceRef,
        statement_id: null,
        note: null,
      });
      n++;
    }
    ctx.count(SOURCE, rows.length, n);
  }
  {
    const SOURCE = "Transmission Bakwagens";
    const rows = table(wb, "Bakwagens", 1);
    const ref = refMaker();
    let n = 0;
    for (const r of rows) {
      const day = date(r.get("Datum"));
      const name = text(r.get("Chauffeur"));
      if (!day || !name) continue;
      const p = driverFor(ctx, SOURCE, r.row, name, day, "transmission", true);
      const start = minutes(r.get("Aanvang diensttijd"));
      const sourceRef = ref(day, name.toLowerCase(), start);
      ctx.add("partner_work", {
        id: stableId("partner_work", "Transmission box trucks", sourceRef),
        partner_id: "transmission",
        depot_id: "transmission-alm",
        work_date: day,
        period_end: null,
        route: null,
        driver_id: p?.id ?? null,
        driver_name: name,
        activity: "Box truck shift",
        vehicle_class: "Box truck",
        ...span(day, start, minutes(r.get("Einde diensttijd"))),
        break_minutes: clampBreak(duration(r.get("Pauze"))),
        hours: hours(r.get("Gewerkte uren")),
        stops: null,
        stops_delivered: null,
        stops_billable: null,
        quantity: null,
        rate: num(r.get("Kosten p/u")),
        amount: round(num(r.get("Totaal kosten"))),
        source: "Transmission box trucks",
        source_ref: sourceRef,
        statement_id: null,
        note: null,
      });
      n++;
    }
    ctx.count(SOURCE, rows.length, n);
  }
}

function digitsOnly(v: string): string {
  return v.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
}

function nonNegative(n: number | null): number | null {
  return n !== null && n >= 0 ? Math.round(n) : null;
}
