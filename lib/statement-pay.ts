/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// A driver's pay on a partner statement: a cut of each line of the partner's
// invoice, quantity × the driver's rate for that line ("Bezorging stop",
// "NSK pakket", "Toeslag zaterdag"), less what comes off. Lines are known by
// their description, exactly as the invoice words them. Shared by the server
// and the page, so it imports nothing but lib/driver-pay.ts.

import { COUNTS, RATES } from "./driver-pay";

/** What a driver is paid for, in the order the check shows it. */
export const WORK = [...COUNTS, "hours"] as const;
export type WorkKey = (typeof WORK)[number];
export type Work = Record<WorkKey, number>;

export type RateKey = (typeof RATES)[number];
/** A rate left null means the driver is not paid that way. */
export type Rates = Record<RateKey, number | null>;

/** Each rate's column in driver_rates and partner_rates. */
export const RATE_COLUMN: Record<RateKey, string> = {
  stop_rate: "stop_rate",
  hourly_rate: "hourly_rate",
  delivery_normal_rate: "delivery_normal",
  delivery_small_rate: "delivery_small",
  collection_normal_rate: "collection_normal",
  collection_small_rate: "collection_small",
  pickup_normal_rate: "pickup_normal",
  pickup_small_rate: "pickup_small",
};

/** Which rate pays each kind of work: every kind of stop is paid per stop. */
export const RATE_OF: Record<WorkKey, RateKey> = {
  delivery_stops: "stop_rate",
  collection_stops: "stop_rate",
  pickup_stops: "stop_rate",
  delivery_normal: "delivery_normal_rate",
  delivery_small: "delivery_small_rate",
  collection_normal: "collection_normal_rate",
  collection_small: "collection_small_rate",
  pickup_normal: "pickup_normal_rate",
  pickup_small: "pickup_small_rate",
  hours: "hourly_rate",
};

/** What comes off the driver's pay. */
export const OFF = ["van_rent", "fuel", "fines", "advance", "other_costs"] as const;
export type OffKey = (typeof OFF)[number];
export type Off = Record<OffKey, number>;

export type LineKind = WorkKey | "surcharge" | null;

export type PayLine = { description: string; quantity: number | null; amount: number };

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export const emptyRates = (): Rates => Object.fromEntries(RATES.map((k) => [k, null])) as Rates;

/**
 * What a statement line counts as. Lines with a count of stops, packages or
 * hours are work; Saturday and D12 surcharges go to the driver as they are;
 * everything else (courier rides, energy surcharge, sorting, deductions the
 * partner made) stays with Team Cargo.
 */
export function kindOfLine(description: string, quantity: number | null): LineKind {
  const s = description.toLowerCase();
  if (/toeslag/.test(s) && /zaterdag/.test(s)) return "surcharge";
  if (/saturday/.test(s) && /surcharge/.test(s)) return "surcharge";
  if (/\bd12\b/.test(s)) return "surcharge";
  if (quantity === null) return null;
  if (/koerier|courier|\brit\b|\bride\b/.test(s)) return null;
  // FedEx's stops where nothing was delivered: not paid by the driver's stop rate.
  if (/non-?payable|niet[- ]?betaal|unpaid/.test(s)) return null;
  const pickup = /afhaal|pick-?up/.test(s);
  const collection = /\bcoll(\.|ectie|ection)|ophaal/.test(s);
  const small = /klein|small/.test(s);
  if (/stop/.test(s)) return pickup ? "pickup_stops" : collection ? "collection_stops" : "delivery_stops";
  if (/pakket|parcel|package/.test(s)) {
    if (pickup) return small ? "pickup_small" : "pickup_normal";
    if (collection) return small ? "collection_small" : "collection_normal";
    if (small) return "delivery_small";
    if (/normaal|normal|bezorg|delivery|standaard|standard/.test(s)) return "delivery_normal";
    return null;
  }
  if (/\b(uren|uur|hours?)\b/.test(s)) return "hours";
  return null;
}

/** The rate in a driver's general rates (from the Betalingen import) that pays a line, by what it counts. */
export function generalRateKey(description: string): RateKey | null {
  const kind = kindOfLine(description, 1);
  return kind && kind !== "surcharge" ? RATE_OF[kind] : null;
}

/**
 * How a driver is paid on statements read from a partner's export (FedEx):
 * per payable stop, or per hour worked on the days they drove.
 */
export type PayMethod = "stop" | "hour";
/** The line that carries a driver's hours when they are paid per hour. */
export const HOURS_LINE = "Hours";

/** The counts a driver is paid for: per hour only their hours; per stop everything but hours. */
export function paidCounts(counts: Counts, method: PayMethod, hours: number): Counts {
  if (method === "hour") return { [HOURS_LINE]: hours };
  const out = { ...counts };
  delete out[HOURS_LINE];
  return out;
}

/** A line's description as the key for its count and rate: trimmed, single spaces. */
export const lineKey = (description: string) => description.trim().replace(/\s+/g, " ");

/** How many of each line, by description, in the order the lines appear. */
export type Counts = Record<string, number>;

/** A route's lines as counts. A line without a quantity counts once. */
export function countsOf(lines: { description: string; quantity: number | null }[]): Counts {
  const out: Counts = {};
  for (const l of lines) {
    const k = lineKey(l.description);
    if (!k) continue;
    out[k] = round3((out[k] ?? 0) + (l.quantity ?? 1));
  }
  return out;
}

/** The statement's counts with what was entered for the route laid over them. */
export function withEntered(counts: Counts, entered: Record<string, unknown> | null | undefined): Counts {
  const out = { ...counts };
  if (!entered) return out;
  for (const k of Object.keys(out)) {
    const v = entered[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = v;
  }
  return out;
}

/** Only the counts that differ from the statement, for storing; null when none do. */
export function enteredDiff(statement: Counts, entered: Counts): Counts | null {
  const out: Counts = {};
  for (const k of Object.keys(statement)) if (Math.abs((entered[k] ?? 0) - statement[k]) > 1e-9) out[k] = entered[k] ?? 0;
  return Object.keys(out).length ? out : null;
}

/** Counts added up, in the order each line first appears. */
export function addCounts(list: Counts[]): Counts {
  const out: Counts = {};
  for (const c of list) for (const [k, v] of Object.entries(c)) out[k] = round3((out[k] ?? 0) + v);
  return out;
}

/** The driver's rate per line, by description. Null: nothing for that line. */
export type LineRates = Record<string, number | null>;

export type PayRow = { key: string; count: number; rate: number | null; amount: number };

export type StatementPay = {
  rows: PayRow[];
  /** Counts × rates. */
  pay: number;
  off: number;
  /** Pay minus what comes off, excl. VAT. */
  toPay: number;
};

/** One row per line counted: count × rate; a line without a rate pays nothing. */
export function statementPay(counts: Counts, rates: LineRates, off: Off): StatementPay {
  const rows = Object.entries(counts)
    .filter(([, n]) => n !== 0)
    .map(([key, count]) => {
      const rate = rates[key] ?? null;
      return { key, count, rate, amount: rate === null ? 0 : round2(count * rate) };
    });
  const pay = round2(rows.reduce((s, r) => s + r.amount, 0));
  const offTotal = round2(OFF.reduce((s, k) => s + off[k], 0));
  return { rows, pay, off: offTotal, toPay: round2(pay - offTotal) };
}
