/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { lineKey } from "@/lib/statement-pay";
import { emptyWork, type Work, type WorkKey } from "./matching";

/**
 * DPD: a monthly "Factuurspecificatie Toerbus" PDF with one block per tour
 * (route), and an Excel report with one row per tour and day that says who
 * drove it and what they delivered.
 */

/** Added to the general reading instructions for a DPD invoice. */
export const DPD_INSTRUCTIONS = `This is a DPD invoice ("Factuurspecificatie Toerbus"). How DPD lays it out:
- The table has the columns Ritnummer (the tour), Dienst (the service), Aantal (quantity), Prijs per dienst (unit price) and Totaal bedrag. The tour code (like "045", "H05", "M21") is printed only on the first line of its block; every line below it belongs to that tour until the next code or "Sub totaal". group_label is "Tour".
- "Energietoeslag" has a quantity but no unit price: set unit_price null and copy the amount.
- Some lines are printed after a "-" instead of a tour code, with an "Opmerking:" remark that names the tour, like "Opmerking: Tour M58 Afhaalroute maand november 2026". Put each of these lines under the tour its remark names ("M58", "M54"), with the label from the remark ("Afhaalroute", "Partijen Amsterdam"). A line whose remark names no tour (like "Opmerking: Extra stops 21-11-2026") belongs to the tour of the nearest line above it that names one.
- A remark can run over two printed lines ("... maand" / "november 2026"): join it into one remark.
- When one "Sub totaal" covers several tours (for example M58 and M54 together), printed_subtotal is null for each of them, and say so in notes.
- The lines carry no dates: the invoice covers the whole period.`;

/** One row of DPD's daily report: one tour on one day. */
export type DpdDay = {
  date: string;
  tour: string;
  name: string;
  phone: string | null;
  vehicle: string | null;
  work: Work;
};

const HEADERS = {
  date: ["day"],
  tour: ["tour"],
  name: ["driver"],
  phone: ["tel", "phone", "telefoon"],
  vehicle: ["vehicle"],
  stops: ["deliveries - stops"],
  parcels: ["deliveries - parcels"],
  pickups: ["pickups - stops"],
  cr: ["cr - stops"],
  total: ["total stops - ofd"],
} as const;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** "46328" (an Excel date number) or "2026-11-02…" → "2026-11-02"; null for anything else. */
function excelDate(v: string): string | null {
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Math.floor(Number(s));
    if (n < 30000 || n > 80000) return null;
    return new Date(Date.UTC(1899, 11, 30) + n * 86_400_000).toISOString().slice(0, 10);
  }
  return null;
}

const count = (v: string | undefined) => {
  const n = Number((v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Tour codes as the invoice prints them: "45" and "045" are the same tour. */
export const tourKey = (code: string) => {
  const c = code.trim().toUpperCase().replace(/\s+/g, "");
  return /^\d+$/.test(c) ? c.replace(/^0+(?=\d)/, "").padStart(3, "0") : c;
};

/** DPD's daily report as rows; null when the sheet is not one (no Day, Tour and Driver columns). */
export function readDpdDaily(rows: string[][]): DpdDay[] | null {
  const headerAt = rows.findIndex((r) => {
    const cells = r.map(norm);
    return cells.includes("day") && cells.includes("tour") && cells.includes("driver");
  });
  if (headerAt < 0) return null;
  const header = rows[headerAt].map(norm);
  const col = Object.fromEntries(
    Object.entries(HEADERS).map(([k, names]) => [k, header.findIndex((h) => (names as readonly string[]).includes(h))]),
  ) as Record<keyof typeof HEADERS, number>;
  const cell = (r: string[], k: keyof typeof HEADERS) => (col[k] >= 0 ? (r[col[k]] ?? "") : "");

  const out: DpdDay[] = [];
  for (const r of rows.slice(headerAt + 1)) {
    const date = excelDate(cell(r, "date"));
    const tour = cell(r, "tour").trim();
    const name = cell(r, "name").trim().replace(/\s+/g, " ");
    // The last row sums the columns: it has no day or tour.
    if (!date || !tour || !name) continue;
    const work = emptyWork();
    for (const k of ["stops", "parcels", "pickups", "cr", "total"] as const) work[k] = count(cell(r, k));
    if (!work.total) work.total = work.stops + work.pickups + work.cr;
    if (new Date(`${date}T12:00:00Z`).getUTCDay() === 6) work.saturday_stops = work.stops;
    const phone = cell(r, "phone").trim();
    const vehicle = cell(r, "vehicle").trim();
    out.push({ date, tour: tourKey(tour), name, phone: phone || null, vehicle: vehicle || null, work });
  }
  return out;
}

/** Which work in the daily report each invoice line is split by when two people drove the tour. */
export function dpdMeasure(description: string): WorkKey {
  const d = lineKey(description).toLowerCase();
  if (/zaterdag/.test(d)) return "saturday_stops";
  if (/bezorging|stop/.test(d) && !/extra/.test(d)) return "stops";
  if (/afhaal/.test(d)) return "pickups";
  if (/coll/.test(d)) return "cr";
  if (/pakket|parcel/.test(d)) return "parcels";
  return "total";
}
