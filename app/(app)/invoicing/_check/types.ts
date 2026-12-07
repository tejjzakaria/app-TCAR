/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Labels, Off, OffKey, Rates, Work } from "@/lib/statement-pay";

export type CheckLine = { description: string; quantity: number | null; unitPrice: number | null; amount: number };

export type CheckRoute = {
  id: string;
  code: string;
  label: string | null;
  /** The work as the statement gives it (the route import). */
  statement: Work;
  /** What was entered where it differs; null when nothing was. */
  entered: Partial<Work> | null;
  /** Saturday and D12 surcharges on the statement for this route. */
  surcharges: number;
  /** Lines that are neither work nor a driver's surcharge. */
  other: CheckLine[];
};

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
  rates: Rates;
  /** The date the rates apply from; null when there are none. */
  ratesFrom: string | null;
  /** The driver's own rates, the partner's standard rates, or none. */
  ratesSource: "driver" | "partner" | null;
  /** The work and rates in the statement's own words, where it has them. */
  labels: Labels;
  /** Saved amounts; null means "work it out" (see auto). */
  saved: Record<OffKey, number | null> & { surcharges: number | null; clientName: string | null };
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
