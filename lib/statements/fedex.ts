/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Two FedEx files are read here.
//
// FedEx's package export (Excel): one row per package scan, with its route,
// service day, scan code and address. Turned into stops per route and day:
// packages for the same address and postal code on the same route and day
// are one stop. A stop is not paid when every package there was scanned
// DEX08, DEX03 or DEX01 (not delivered); one delivered package pays it.
// Each day of a route becomes a "Payable stops" line, plus a "Non-payable
// stops" line when there were any, so a driver can be set per day and paid
// per payable stop.
//
// FedEx's Stop Activity Report (Excel, one file per day, decided 2026-12-09
// to be the count drivers are paid on): one row per scan with FedEx's own
// Stop ID and its Payable Stop Y/N, deliveries and pickups alike. A stop is
// one Stop ID on that day; it is payable when FedEx says so. These reports
// only cover the areas they were downloaded for, so on import they replace the
// package export's count for the routes they have, and the export keeps the
// others (combineFedex).
//
// The office's own FedEx workbook ("Final_Fedex_totaal …xlsx", decided
// 2026-12-09 to be where drivers come from): its "Pivot Merge" sheet is a
// pivot of the same Stop Activity Reports, left-joined with Shiftbase on
// (Stop Date, Route) for the driver's name (Shiftbase "123-Name", split on
// "-": Naam.2), counting distinct Stop IDs per day, route, name and Payable
// Stop. Its per-day counts equal readStopActivity's on every route-day, so
// only its names are taken (readPivotMerge). Its month totals are distinct
// counts too, but FedEx reuses Stop IDs every day, so those undercount (route
// 220 in Nov 2026: 239 against 1,216 summed over the days): never use them.

import "server-only";

export const NON_PAYABLE = ["DEX08", "DEX03", "DEX01"] as const;
export const PAYABLE_LINE = "Payable stops";
export const NON_PAYABLE_LINE = "Non-payable stops";

/** Counts for a route or one of its days, as stored in partner_statement_routes.details. */
export type StopCounts = {
  packages: number;
  stops: number;
  payable: number;
  non_payable: number;
  /** Package scans per scan code. */
  codes: Record<string, number>;
  /** Stop Activity Report only: payable stops that were pickups. */
  pickups?: number;
};
export type RouteDetails = StopCounts & {
  days: (StopCounts & { date: string })[];
  /** Where the count comes from: FedEx's Stop Activity Report, or the package export (also when missing: older imports). */
  source?: "stop-activity" | "package-export";
};

export type ExportLine = {
  description: string;
  date: string;
  quantity: number;
  unit_price: null;
  amount: number;
  remark: null;
};
export type ExportRoute = {
  code: string;
  label: null;
  printed_subtotal: null;
  amount: number;
  details: RouteDetails;
  lines: ExportLine[];
};
export type FedexExport = { periodStart: string; periodEnd: string; routes: ExportRoute[]; totals: StopCounts };

const HEADERS = { route: "route", date: "service date", code: "scan code", address: "address1", postal: "postal code" } as const;
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** The row of column names, if the sheet is FedEx's package export. */
function findHeader(rows: string[][]) {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const names = rows[i].map(norm);
    const at = Object.fromEntries(Object.entries(HEADERS).map(([k, h]) => [k, names.indexOf(h)])) as Record<keyof typeof HEADERS, number>;
    if (Object.values(at).every((x) => x >= 0)) return { row: i, at };
  }
  return null;
}

/** An Excel day number (46356) or a written date ("2026-11-09", "9-11-2026") as YYYY-MM-DD. */
function isoDay(v: string): string | null {
  const s = v.trim();
  if (/^\d+(\.\d+)?$/.test(s)) {
    const serial = Math.floor(Number(s));
    if (serial < 20_000 || serial > 80_000) return null;
    return new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000).toISOString().slice(0, 10);
  }
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

const empty = (): StopCounts => ({ packages: 0, stops: 0, payable: 0, non_payable: 0, codes: {} });
const byCode = (a: string, b: string) => {
  const na = Number(a);
  const nb = Number(b);
  return Number.isFinite(na) && Number.isFinite(nb) ? na - nb : a.localeCompare(b);
};

/** Null when the rows are not FedEx's package export. */
export function readFedexExport(rows: string[][]): FedexExport | null {
  const header = findHeader(rows);
  if (!header) return null;
  const { at } = header;
  const notPaid = new Set<string>(NON_PAYABLE);

  // route → day → stop (address + postal code) → whether any package there counts.
  type Stop = { paid: boolean };
  type Day = StopCounts & { stops_: Map<string, Stop> };
  const routes = new Map<string, Map<string, Day>>();
  for (const row of rows.slice(header.row + 1)) {
    const code = (row[at.route] ?? "").trim();
    const date = isoDay(row[at.date] ?? "");
    if (!code || !date) continue; // blank rows, the "applied filters" line at the end
    const scan = (row[at.code] ?? "").trim().toUpperCase();
    const address = norm(row[at.address] ?? "");
    const postal = (row[at.postal] ?? "").replace(/\s+/g, "").toUpperCase();

    let days = routes.get(code);
    if (!days) routes.set(code, (days = new Map()));
    let day = days.get(date);
    if (!day) days.set(date, (day = { ...empty(), stops_: new Map() }));
    day.packages++;
    if (scan) day.codes[scan] = (day.codes[scan] ?? 0) + 1;
    const key = `${address}|${postal}`;
    const stop = day.stops_.get(key);
    const paid = !notPaid.has(scan);
    if (stop) stop.paid ||= paid;
    else day.stops_.set(key, { paid });
  }
  if (!routes.size) return null;

  const days = new Map<string, Map<string, StopCounts>>();
  for (const [code, byDay] of routes) {
    const out = new Map<string, StopCounts>();
    for (const [date, d] of byDay) {
      const stops = [...d.stops_.values()];
      out.set(date, {
        packages: d.packages,
        stops: stops.length,
        payable: stops.filter((s) => s.paid).length,
        non_payable: stops.filter((s) => !s.paid).length,
        codes: d.codes,
      });
    }
    days.set(code, out);
  }
  return build(days, "package-export");
}

// ── Shared: day counts → routes, lines and totals ───────────────────────────

const add = (to: StopCounts, c: StopCounts) => {
  to.packages += c.packages;
  to.stops += c.stops;
  to.payable += c.payable;
  to.non_payable += c.non_payable;
  if (c.pickups !== undefined) to.pickups = (to.pickups ?? 0) + c.pickups;
  for (const [k, n] of Object.entries(c.codes)) to.codes[k] = (to.codes[k] ?? 0) + n;
};
const sortCodes = (codes: Record<string, number>) => Object.fromEntries(Object.entries(codes).sort((a, b) => b[1] - a[1]));

/** One route from its days: a "Payable stops" line per day, plus "Non-payable stops" where there were any. */
function buildRoute(code: string, byDay: Map<string, StopCounts>, source: RouteDetails["source"]): ExportRoute {
  const details: RouteDetails = { ...empty(), days: [], source };
  const lines: ExportLine[] = [];
  for (const date of [...byDay.keys()].sort()) {
    const c = byDay.get(date)!;
    const day: StopCounts & { date: string } = { date, ...c, codes: sortCodes(c.codes) };
    details.days.push(day);
    add(details, day);
    lines.push({ description: PAYABLE_LINE, date, quantity: day.payable, unit_price: null, amount: 0, remark: null });
    if (day.non_payable)
      lines.push({ description: NON_PAYABLE_LINE, date, quantity: day.non_payable, unit_price: null, amount: 0, remark: null });
  }
  details.codes = sortCodes(details.codes);
  return { code, label: null, printed_subtotal: null, amount: 0, details, lines };
}

function totalsOf(routes: ExportRoute[]) {
  const totals = empty();
  for (const r of routes) add(totals, r.details);
  return totals;
}

function build(days: Map<string, Map<string, StopCounts>>, source: RouteDetails["source"]): FedexExport | null {
  const out = [...days.keys()].sort(byCode).map((code) => buildRoute(code, days.get(code)!, source));
  const allDays = out.flatMap((r) => r.details.days.map((d) => d.date)).sort();
  if (!allDays.length) return null;
  return { periodStart: allDays[0], periodEnd: allDays[allDays.length - 1], routes: out, totals: totalsOf(out) };
}

// ── FedEx's Stop Activity Report ────────────────────────────────────────────

const STOP_HEADERS = {
  route: "route",
  date: "stop date",
  type: "stop type",
  code: "scan cd",
  stop: "stop id",
  payable: "payable stop",
} as const;

/** Stops per route and day in one or more Stop Activity Reports (route → day → counts). */
export type StopActivity = Map<string, Map<string, StopCounts>>;

/** Null when the rows are not a FedEx Stop Activity Report. */
export function readStopActivity(rows: string[][]): StopActivity | null {
  let header: { row: number; at: Record<keyof typeof STOP_HEADERS, number> } | null = null;
  for (let i = 0; i < Math.min(rows.length, 10) && !header; i++) {
    const names = rows[i].map(norm);
    const at = Object.fromEntries(Object.entries(STOP_HEADERS).map(([k, h]) => [k, names.indexOf(h)])) as Record<
      keyof typeof STOP_HEADERS,
      number
    >;
    if (Object.values(at).every((x) => x >= 0)) header = { row: i, at };
  }
  if (!header) return null;
  const { at } = header;

  // route → day → Stop ID → payable, pickup. FedEx numbers stops per day, so the same day in two files collapses.
  type Stop = { paid: boolean; pickup: boolean };
  const routes = new Map<string, Map<string, { packages: number; codes: Record<string, number>; stops: Map<string, Stop> }>>();
  const seenScan = new Set<string>();
  for (const row of rows.slice(header.row + 1)) {
    const code = (row[at.route] ?? "").trim();
    const date = isoDay(row[at.date] ?? "");
    const stopId = (row[at.stop] ?? "").trim().replace(/\.0+$/, "");
    if (!code || !date || !stopId) continue;
    const scan = (row[at.code] ?? "").trim().toUpperCase();
    let days = routes.get(code);
    if (!days) routes.set(code, (days = new Map()));
    let day = days.get(date);
    if (!day) days.set(date, (day = { packages: 0, codes: {}, stops: new Map() }));
    // The same report twice (a day downloaded again) must not count its scans twice.
    const scanKey = `${code}|${date}|${row.join("\u0001")}`;
    if (!seenScan.has(scanKey)) {
      seenScan.add(scanKey);
      day.packages++;
      if (scan) day.codes[scan] = (day.codes[scan] ?? 0) + 1;
    }
    const paid = (row[at.payable] ?? "").trim().toUpperCase() === "Y";
    const pickup = norm(row[at.type] ?? "") === "pickup";
    const stop = day.stops.get(stopId);
    if (stop) {
      stop.paid ||= paid;
      stop.pickup &&= pickup;
    } else day.stops.set(stopId, { paid, pickup });
  }
  if (!routes.size) return null;

  const out: StopActivity = new Map();
  for (const [code, byDay] of routes) {
    const days = new Map<string, StopCounts>();
    for (const [date, d] of byDay) {
      const stops = [...d.stops.values()];
      days.set(date, {
        packages: d.packages,
        stops: stops.length,
        payable: stops.filter((s) => s.paid).length,
        non_payable: stops.filter((s) => !s.paid).length,
        pickups: stops.filter((s) => s.paid && s.pickup).length,
        codes: d.codes,
      });
    }
    out.set(code, days);
  }
  return out;
}

/** Several Stop Activity Reports (one per day) as one; a day in more than one file is counted once. */
export function mergeStopActivity(reports: StopActivity[]): StopActivity {
  const out: StopActivity = new Map();
  for (const report of reports)
    for (const [code, days] of report) {
      let to = out.get(code);
      if (!to) out.set(code, (to = new Map()));
      for (const [date, c] of days) {
        const seen = to.get(date);
        // The same day again: keep the larger count (a later download has every scan of the earlier one).
        if (!seen || c.stops > seen.stops) to.set(date, c);
      }
    }
  return out;
}

/**
 * The statement from FedEx's files: routes in the Stop Activity Reports are
 * counted from them (FedEx's Stop IDs, pickups included), every other route
 * from the package export. With a package export, its period is the
 * statement's and report days outside it are left out; without one, the
 * reports' own days are.
 */
export function combineFedex(exported: FedexExport | null, stops: StopActivity | null): FedexExport | null {
  if (!stops?.size) return exported;
  const from = exported?.periodStart ?? null;
  const to = exported?.periodEnd ?? null;
  const routes = new Map<string, ExportRoute>();
  for (const r of exported?.routes ?? []) routes.set(r.code, r);
  for (const [code, days] of stops) {
    const within = new Map([...days].filter(([date]) => (!from || date >= from) && (!to || date <= to)));
    if (within.size) routes.set(code, buildRoute(code, within, "stop-activity"));
  }
  const out = [...routes.values()].sort((a, b) => byCode(a.code, b.code));
  const allDays = out.flatMap((r) => r.details.days.map((d) => d.date)).sort();
  if (!allDays.length) return null;
  return {
    periodStart: from ?? allDays[0],
    periodEnd: to ?? allDays[allDays.length - 1],
    routes: out,
    totals: totalsOf(out),
  };
}

// ── The office workbook's "Pivot Merge": who drove each route each day ─────

/** The sheet with the drivers per route and day. */
export const PIVOT_SHEET = "Pivot Merge";

/** route → day (YYYY-MM-DD) → the driver's name there; "" when the workbook names no one. */
export type FedexDrivers = Map<string, Map<string, string>>;

/** "Martin Capellan (geen timecard)" → "Martin Capellan"; "(blank)" → "". */
const cleanName = (s: string) => {
  const t = s.trim();
  return t === "(blank)" ? "" : t.replace(/\s*\([^)]*\)\s*$/, "").trim();
};

/**
 * Who drove each route on each day, from the Pivot Merge sheet: the first
 * table with Stop Date, Route and Naam columns, a date on the first row of
 * each day and "… Total" rows between days. Null when the sheet has no such
 * table or no rows.
 */
export function readPivotMerge(rows: string[][]): FedexDrivers | null {
  let head = -1;
  let col = { date: -1, route: -1, name: -1 };
  for (let i = 0; i < Math.min(rows.length, 20) && head < 0; i++) {
    const cells = rows[i].map(norm);
    const date = cells.indexOf("stop date");
    const route = cells.indexOf("route", date + 1);
    const name = cells.findIndex((c, j) => j > route && /^naam(\.\d+)?$/.test(c));
    if (date >= 0 && route > date && name > route) {
      head = i;
      col = { date, route, name };
    }
  }
  if (head < 0) return null;

  const out: FedexDrivers = new Map();
  let day: string | null = null;
  for (const row of rows.slice(head + 1)) {
    const d = (row[col.date] ?? "").trim();
    const route = (row[col.route] ?? "").trim().replace(/\.0$/, "");
    if (/total$/i.test(d) || /total$/i.test(route)) {
      if (/^grand total$/i.test(d) || /^grand total$/i.test(route)) break;
      continue;
    }
    if (d) day = isoDay(d);
    if (!day || !route) continue;
    if (!out.has(route)) out.set(route, new Map());
    const days = out.get(route)!;
    const name = cleanName(row[col.name] ?? "");
    if (!days.get(day)) days.set(day, name);
  }
  return out.size ? out : null;
}
