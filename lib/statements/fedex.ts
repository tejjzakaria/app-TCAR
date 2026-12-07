/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// FedEx's package export (Excel): one row per package scan, with its route,
// service day, scan code and address. Turned into stops per route and day:
// packages for the same address and postal code on the same route and day
// are one stop. A stop is not paid when every package there was scanned
// DEX08, DEX03 or DEX01 (not delivered); one delivered package pays it.
// Each day of a route becomes a "Payable stops" line, plus a "Non-payable
// stops" line when there were any, so a driver can be set per day and paid
// per payable stop.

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
};
export type RouteDetails = StopCounts & { days: (StopCounts & { date: string })[] };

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

  const add = (to: StopCounts, c: StopCounts) => {
    to.packages += c.packages;
    to.stops += c.stops;
    to.payable += c.payable;
    to.non_payable += c.non_payable;
    for (const [k, n] of Object.entries(c.codes)) to.codes[k] = (to.codes[k] ?? 0) + n;
  };

  const totals = empty();
  const allDays: string[] = [];
  const out: ExportRoute[] = [...routes.keys()].sort(byCode).map((code) => {
    const details: RouteDetails = { ...empty(), days: [] };
    const lines: ExportLine[] = [];
    for (const date of [...routes.get(code)!.keys()].sort()) {
      const d = routes.get(code)!.get(date)!;
      const stops = [...d.stops_.values()];
      const day: StopCounts & { date: string } = {
        date,
        packages: d.packages,
        stops: stops.length,
        payable: stops.filter((s) => s.paid).length,
        non_payable: stops.filter((s) => !s.paid).length,
        codes: Object.fromEntries(Object.entries(d.codes).sort((a, b) => b[1] - a[1])),
      };
      details.days.push(day);
      add(details, day);
      allDays.push(date);
      lines.push({ description: PAYABLE_LINE, date, quantity: day.payable, unit_price: null, amount: 0, remark: null });
      if (day.non_payable)
        lines.push({ description: NON_PAYABLE_LINE, date, quantity: day.non_payable, unit_price: null, amount: 0, remark: null });
    }
    details.codes = Object.fromEntries(Object.entries(details.codes).sort((a, b) => b[1] - a[1]));
    add(totals, details);
    return { code, label: null, printed_subtotal: null, amount: 0, details, lines };
  });
  allDays.sort();
  return { periodStart: allDays[0], periodEnd: allDays[allDays.length - 1], routes: out, totals };
}
