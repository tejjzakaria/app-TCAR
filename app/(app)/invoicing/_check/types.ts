/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Counts, Off, OffKey, PayMethod } from "@/lib/statement-pay";

export type CheckRoute = {
  id: string;
  code: string;
  label: string | null;
  /** How many of each line the statement gives (the route import), by description. */
  counts: Counts;
  /** What was entered where it differs; null when nothing was. */
  entered: Counts | null;
  /** Some days of the route were driven by someone else: this driver's days of all. Counts then cannot be changed here. */
  share: { days: number; of: number } | null;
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
  /**
   * Statements read from a partner's export (FedEx): the driver is paid per
   * payable stop or per hour. Null on other statements.
   */
  hourly: {
    /** How the driver is paid on this partner's statements this month (per stop when never set). */
    method: PayMethod;
    /** Hours on the Hours page at the partner's depots on the days they drove. */
    auto: number;
    /** Hours entered on this check instead; null: the Hours page's. */
    saved: number | null;
    /** The Hours page's hours per route (a day with two routes split evenly). */
    byRoute: Record<string, number>;
    /** Days driven, and how many of them have hours on the Hours page. */
    days: number;
    daysWithHours: number;
  } | null;
  /** "5 Dec 2026, 14:20" when checked. */
  checked: string | null;
  /** The database has the columns this view saves to. */
  ready: boolean;
  canEdit: boolean;
};
