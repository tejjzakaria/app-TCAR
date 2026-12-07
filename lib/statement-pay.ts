/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// A driver's pay on a partner statement: the routes' lines are read as work
// (stops, packages, hours) and surcharges, and the work is paid at the
// driver's own rates, the way lib/driver-pay.ts pays a month. Shared by the
// server and the page, so it imports nothing but that file.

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

export const emptyWork = (): Work => Object.fromEntries(WORK.map((k) => [k, 0])) as Work;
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

/** A route's lines as work, surcharges and the lines left over. */
export function readLines<L extends PayLine>(lines: L[]): { work: Work; surcharges: number; other: L[] } {
  const work = emptyWork();
  let surcharges = 0;
  const other: L[] = [];
  for (const l of lines) {
    const kind = kindOfLine(l.description, l.quantity);
    if (kind === "surcharge") surcharges += l.amount;
    else if (kind) work[kind] += l.quantity ?? 0;
    else other.push(l);
  }
  for (const k of WORK) work[k] = round3(work[k]);
  return { work, surcharges: round2(surcharges), other };
}

/** The partner's own words for the work and the rates that pay it. */
export type Labels = { work: Partial<Record<WorkKey, string>>; rates: Partial<Record<RateKey, string>> };

/**
 * Labels in the statement's own words: each kind of work is named as its
 * lines are ("Bezorging stop", "Normaal pakket"), and each rate as the work
 * it pays. Kinds with several wordings list them all: "Stops delivered / Pickup stops".
 */
export function labelsOf(lines: { description: string; quantity: number | null }[]): Labels {
  const words = new Map<WorkKey, string[]>();
  for (const l of lines) {
    const kind = kindOfLine(l.description, l.quantity);
    if (!kind || kind === "surcharge") continue;
    const d = l.description.trim().replace(/\s+/g, " ");
    const list = words.get(kind) ?? [];
    if (d && !list.includes(d)) list.push(d);
    words.set(kind, list);
  }
  const work: Labels["work"] = {};
  const byRate: Partial<Record<RateKey, string[]>> = {};
  for (const k of WORK) {
    const list = words.get(k);
    if (!list?.length) continue;
    work[k] = list.join(" / ");
    byRate[RATE_OF[k]] = [...(byRate[RATE_OF[k]] ?? []), ...list];
  }
  const rates: Labels["rates"] = {};
  for (const [k, list] of Object.entries(byRate) as [RateKey, string[]][]) rates[k] = [...new Set(list)].join(" / ");
  return { work, rates };
}

/** The statement's work with what was entered for the route laid over it. */
export function withEntered(work: Work, entered: Partial<Record<string, unknown>> | null | undefined): Work {
  const out = { ...work };
  if (!entered) return out;
  for (const k of WORK) {
    const v = entered[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = v;
  }
  return out;
}

/** Only the counts that differ from the statement, for storing; null when none do. */
export function enteredDiff(statement: Work, entered: Work): Partial<Work> | null {
  const out: Partial<Work> = {};
  for (const k of WORK) if (Math.abs(entered[k] - statement[k]) > 1e-9) out[k] = entered[k];
  return Object.keys(out).length ? out : null;
}

export function addWork(list: Work[]): Work {
  const out = emptyWork();
  for (const w of list) for (const k of WORK) out[k] += w[k];
  for (const k of WORK) out[k] = round3(out[k]);
  return out;
}

export type PayRow = { key: WorkKey; count: number; rate: number | null; amount: number };

/** One row per kind of work done: count × rate. A missing rate pays nothing. */
export function payRows(work: Work, rates: Rates): PayRow[] {
  return WORK.filter((k) => work[k] !== 0).map((k) => {
    const rate = rates[RATE_OF[k]];
    return { key: k, count: work[k], rate, amount: rate === null ? 0 : round2(work[k] * rate) };
  });
}

export type StatementPay = {
  rows: PayRow[];
  /** Counts × rates. */
  work: number;
  surcharges: number;
  /** Work plus surcharges. */
  pay: number;
  off: number;
  /** Pay minus what comes off, excl. VAT. */
  toPay: number;
};

export function statementPay(work: Work, rates: Rates, surcharges: number, off: Off): StatementPay {
  const rows = payRows(work, rates);
  const earned = round2(rows.reduce((s, r) => s + r.amount, 0));
  const pay = round2(earned + surcharges);
  const offTotal = round2(OFF.reduce((s, k) => s + off[k], 0));
  return { rows, work: earned, surcharges: round2(surcharges), pay, off: offTotal, toPay: round2(pay - offTotal) };
}
