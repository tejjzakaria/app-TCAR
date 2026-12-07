/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { COUNTS, DEDUCTIONS, EXTRAS, RATES } from "@/lib/driver-pay";

export type PayStatus = "Draft" | "Ready" | "Invoiced";
export const ENTITIES = ["Team Cargo B.V.", "Team Cargo Nederland B.V."] as const;

type Count = (typeof COUNTS)[number];
type Extra = (typeof EXTRAS)[number];
type Rate = (typeof RATES)[number];
type Deduction = (typeof DEDUCTIONS)[number];

/** The numbers of one month row the office can change. Rates are null when the driver is not paid that way. */
export type PayNumbers = Record<Count | Extra | Deduction | "hours" | "not_delivered" | "lease_cost" | "insurance_cost", number> &
  Record<Rate | "revenue", number | null>;

/** One driver_months row: a contractor's work for one client in the month. */
export type PayRow = PayNumbers & {
  id: string;
  driverId: string;
  driver: string;
  company: string | null;
  agency: string | null;
  partnerId: string | null;
  partner: string | null;
  client: string | null;
  route: string | null;
  plate: string | null;
  costEntity: string | null;
  status: PayStatus;
  notes: string | null;
  source: string | null;
};

export type DriverPayData =
  | {
      available: true;
      /** "2026-11" */
      month: string;
      months: string[];
      rows: PayRow[];
      partners: { id: string; name: string }[];
      /** Working contractors with no row for the month yet. */
      missing: number;
      canEdit: boolean;
      canDelete: boolean;
    }
  | { available: false; month: string; months: string[] };

/** What the month dialog saves. */
export type PayInput = PayNumbers & {
  partnerId: string | null;
  client: string | null;
  route: string | null;
  notes: string | null;
};

export const NUMBER_FIELDS = [
  ...COUNTS,
  "not_delivered",
  "hours",
  ...EXTRAS,
  ...RATES,
  "revenue",
  ...DEDUCTIONS,
  "lease_cost",
  "insurance_cost",
] as const satisfies readonly (keyof PayNumbers)[];
