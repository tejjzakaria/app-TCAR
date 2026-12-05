/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { ExpiringData } from "./expiring";

/** The periods the dashboard switches between. */
export type RangeKey = "30d" | "90d" | "12m";

/** One column of a time chart: a day, a week or a month. */
export type Bucket = {
  /** "Thu 3 Dec", "16 – 22 Nov", "November 2026" */
  label: string;
  /** Axis label: "3", "16 Nov", "Nov" */
  short: string;
  /** The bucket runs on past today or past the last import, so it is not complete yet. */
  partial?: boolean;
};

export type Unit = "eur" | "num" | "hours";

export type Kpi = {
  key: string;
  label: string;
  value: number;
  /** The same figure for the previous period; null when there is nothing to compare with. */
  prev: number | null;
  unit: Unit;
  /** One value per bucket, for the sparkline. */
  spark: number[];
  href: string;
  /** Small print under the value. */
  note?: string;
  /** No data at all in this period: show a dash, not a zero. */
  empty?: boolean;
};

/** A series over the period's buckets, with the previous period's buckets beside it. */
export type Series = { cur: number[]; prev: number[]; total: number; prevTotal: number };

export type PartnerShare = {
  id: string;
  name: string;
  /** Categorical slot (0-5), fixed by the partner's place in the partner list, never by rank. */
  slot: number;
  amount: number;
  prev: number;
  stops: number;
};

export type RouteRow = { route: string; partnerId: string; partner: string; amount: number; days: number; stops: number };

export type Insight = {
  tone: "up" | "down" | "warn" | "crit" | "info";
  /** Plain words; parts wrapped in **double stars** are shown in bold. */
  text: string;
  href?: string;
};

export type RangeStats = {
  key: RangeKey;
  /** "Last 90 days" */
  label: string;
  /** "the 90 days before" */
  compare: string;
  /** "7 Sep – 5 Dec 2026" */
  span: string;
  buckets: Bucket[];
  kpis: Kpi[];
  work?: {
    revenue: Series;
    stops: Series;
    partners: PartnerShare[];
    routes: RouteRow[];
  };
  hours?: {
    hours: Series;
    /** Monday first: average hours on that weekday, and how many of those days were in the period. */
    weekday: { day: string; avg: number; total: number }[];
    approvedShare: number | null;
    drivers: number;
  };
  flow?: {
    starts: number[];
    leavers: number[];
    startsTotal: number;
    leaversTotal: number;
    prevStarts: number;
    prevLeavers: number;
    placements: number;
    prevPlacements: number;
  };
  charges?: {
    kinds: { kind: string; amount: number; count: number }[];
    recorded: number;
    prevRecorded: number;
    collected: number;
    prevCollected: number;
  };
  bank?: {
    inflow: number[];
    outflow: number[];
    in: number;
    out: number;
    prevIn: number;
    prevOut: number;
  };
  insights: Insight[];
};

export type Count = { key: string; count: number };

/** Figures that describe today rather than a period. */
export type Snapshot = {
  workforce?: {
    /** Planning status of drivers in employment (Working, Starting, Available, On leave). */
    status: Count[];
    employment: Count[];
    licences: Count[];
    employed: number;
  };
  documents?: { valid: number; soon: number; expired: number; missing: number };
  fleet?: {
    active: number;
    byClass: Count[];
    byOwnership: Count[];
    assigned: number;
    apkExpired: number;
    apkSoon: number;
  };
  openCharges?: { amount: number; drivers: number };
  /** Last day with data, per source: "2 Dec 2026". */
  freshness: { work?: string; hours?: string; bank?: string };
};

export type DashboardData = {
  eyebrow: string;
  heading: string;
  ranges: Record<RangeKey, RangeStats>;
  snapshot: Snapshot;
  /** null when the person may not see documents. */
  expiring: ExpiringData | null;
};
