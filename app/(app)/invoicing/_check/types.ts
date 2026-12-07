/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Counts, Off, OffKey } from "@/lib/statement-pay";

export type CheckRoute = {
  id: string;
  code: string;
  label: string | null;
  /** How many of each line the statement gives (the route import), by description. */
  counts: Counts;
  /** What was entered where it differs; null when nothing was. */
  entered: Counts | null;
};

/**
 * Where a line's rate comes from: the driver's own rate for this partner's
 * line, the driver's general rates (per stop, per package), or the partner's
 * standard rate.
 */
export type RateSource = "own" | "general" | "standard";
export type LineRate = { rate: number | null; source: RateSource | null };

/** One driver's work and pay on one partner statement. */
export type DriverCheckData = {
  statement: {
    id: string;
    partner: string;
    partnerId: string | null;
    number: string | null;
    period: string;
    /** "November 2026" */
    month: string;
    /** First day of the statement's month: rates entered here apply from then on. */
    monthStart: string;
  };
  driver: {
    id: string;
    name: string;
    /** Employee drivers are paid through payroll. */
    employee: boolean;
    company: string | null;
  };
  prev: { id: string; name: string } | null;
  next: { id: string; name: string } | null;
  /** Place among the statement's drivers, e.g. 3 of 9. */
  place: { n: number; of: number };
  routes: CheckRoute[];
  /** The lines on the driver's routes, by description as the invoice words them, in its order. */
  lines: string[];
  /** The partner's price per unit of each line on this statement, where it gives one. */
  prices: Record<string, number | null>;
  /** The driver's rate for each line. */
  rates: Record<string, LineRate>;
  /** Saved amounts; null means "work it out" (see auto). */
  saved: Record<OffKey, number | null> & { clientName: string | null };
  /** What the portal works out when nothing was saved. */
  auto: Off & { van: string | null; fillUps: number; charges: number };
  /** Client names used on this partner's invoices before. */
  clientOptions: string[];
  /** "5 Dec 2026, 14:20" when checked. */
  checked: string | null;
  /** The database has the columns this view saves to. */
  ready: boolean;
  canEdit: boolean;
};
