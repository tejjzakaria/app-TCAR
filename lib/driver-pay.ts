/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// A contractor's pay for one month and client, worked out the way Team Cargo's
// old calculation tool did. Shared by the portal and the Betalingen import, so
// it imports nothing.

/** The fields of a driver_months row the sums read. Numbers may come as strings from Postgres. */
export type PayInput = {
  delivery_stops: number | string;
  collection_stops: number | string;
  pickup_stops: number | string;
  delivery_normal: number | string;
  delivery_small: number | string;
  collection_normal: number | string;
  collection_small: number | string;
  pickup_normal: number | string;
  pickup_small: number | string;
  hours: number | string;
  express: number | string;
  daw: number | string;
  extra_writer: number | string;
  day_allowance: number | string;
  service_d10: number | string;
  surcharge_d12: number | string;
  fuel_surcharge: number | string;
  saturday_surcharge: number | string;
  stop_rate: number | string | null;
  hourly_rate: number | string | null;
  delivery_normal_rate: number | string | null;
  delivery_small_rate: number | string | null;
  collection_normal_rate: number | string | null;
  collection_small_rate: number | string | null;
  pickup_normal_rate: number | string | null;
  pickup_small_rate: number | string | null;
  revenue: number | string | null;
  commission: number | string;
  van_rent: number | string;
  fuel: number | string;
  fines: number | string;
  advance: number | string;
  other_costs: number | string;
  lease_cost: number | string;
  insurance_cost: number | string;
};

export const COUNTS = [
  "delivery_stops",
  "delivery_normal",
  "delivery_small",
  "collection_stops",
  "collection_normal",
  "collection_small",
  "pickup_stops",
  "pickup_normal",
  "pickup_small",
] as const;

export const EXTRAS = [
  "express",
  "daw",
  "extra_writer",
  "day_allowance",
  "service_d10",
  "surcharge_d12",
  "fuel_surcharge",
  "saturday_surcharge",
] as const;

export const RATES = [
  "stop_rate",
  "hourly_rate",
  "delivery_normal_rate",
  "delivery_small_rate",
  "collection_normal_rate",
  "collection_small_rate",
  "pickup_normal_rate",
  "pickup_small_rate",
] as const;

/** What comes off the driver's pay. */
export const DEDUCTIONS = ["commission", "van_rent", "fuel", "fines", "advance", "other_costs"] as const;

const round2 = (n: number) => Math.round(n * 100) / 100;
const n = (v: number | string | null | undefined) => (v === null || v === undefined || v === "" ? 0 : Number(v) || 0);
const rate = (v: number | string | null | undefined) => (v === null || v === undefined || v === "" ? null : Number(v));

/**
 * Stops × stop rate + packages × their rates + hours × hourly rate + the
 * surcharges. A rate left empty means the driver is not paid that way.
 */
export function payOf(m: PayInput): number {
  const stop = rate(m.stop_rate);
  const stops = stop === null ? 0 : (n(m.delivery_stops) + n(m.collection_stops) + n(m.pickup_stops)) * stop;
  const pkg = (count: number | string, r: number | string | null) => (rate(r) === null ? 0 : n(count) * (rate(r) as number));
  const packages =
    pkg(m.delivery_normal, m.delivery_normal_rate) +
    pkg(m.delivery_small, m.delivery_small_rate) +
    pkg(m.collection_normal, m.collection_normal_rate) +
    pkg(m.collection_small, m.collection_small_rate) +
    pkg(m.pickup_normal, m.pickup_normal_rate) +
    pkg(m.pickup_small, m.pickup_small_rate);
  const hourly = rate(m.hourly_rate);
  const hours = hourly === null ? 0 : n(m.hours) * hourly;
  const extras = EXTRAS.reduce((s, k) => s + n(m[k]), 0);
  return round2(stops + packages + hours + extras);
}

export type PaySums = {
  /** Earned: counts × rates + surcharges. */
  pay: number;
  /** Commission, van rent, fuel, fines, advance and other costs. */
  deductions: number;
  /** Pay minus deductions: what the driver is paid (excl. VAT). */
  toPay: number;
  revenue: number;
  /**
   * Revenue − pay + van rent − lease − insurance, as the old sheet's
   * Winst/Verlies. Fuel and fines are paid on and passed on, so they cancel
   * out; the commission is the agency's.
   */
  margin: number;
};

export function sumsOf(m: PayInput): PaySums {
  const pay = payOf(m);
  const deductions = round2(DEDUCTIONS.reduce((s, k) => s + n(m[k]), 0));
  const revenue = round2(n(m.revenue));
  const margin = round2(revenue - pay + n(m.van_rent) - n(m.lease_cost) - n(m.insurance_cost));
  return { pay, deductions, toPay: round2(pay - deductions), revenue, margin };
}

/** Adds up the sums of several rows (a driver's clients, or the whole month). */
export function addSums(list: PaySums[]): PaySums {
  const t = list.reduce(
    (a, s) => ({
      pay: a.pay + s.pay,
      deductions: a.deductions + s.deductions,
      toPay: a.toPay + s.toPay,
      revenue: a.revenue + s.revenue,
      margin: a.margin + s.margin,
    }),
    { pay: 0, deductions: 0, toPay: 0, revenue: 0, margin: 0 },
  );
  return {
    pay: round2(t.pay),
    deductions: round2(t.deductions),
    toPay: round2(t.toPay),
    revenue: round2(t.revenue),
    margin: round2(t.margin),
  };
}
