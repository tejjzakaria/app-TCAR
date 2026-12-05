/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { todayIso } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";
import type { MonthPoint, ReportsData, Tile } from "./view";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type MonthRow = {
  month: string;
  placed: number | null;
  days_to_place: number | string | null;
  active_drivers: number | null;
};

/** Non-null values of one column as chart points, oldest first. */
function series(rows: MonthRow[], pick: (r: MonthRow) => number | string | null): MonthPoint[] {
  return rows.flatMap((r) => {
    const v = pick(r);
    if (v === null || v === undefined) return [];
    const n = Number(v);
    if (!Number.isFinite(n)) return [];
    return [{ m: MONTHS[+r.month.slice(5, 7) - 1], y: r.month.slice(0, 4), v: n }];
  });
}

/** Everything the Reports page shows, read as the signed-in user. */
export async function loadReports(): Promise<ReportsData> {
  const { supabase } = await requireUser();
  const today = todayIso();

  const [monthsRes, retentionRes, partnersRes] = await Promise.all([
    supabase.from("report_months").select("month, placed, days_to_place, active_drivers").order("month"),
    supabase.from("partner_retention").select("retention_pct, partner:partners(name)"),
    supabase.from("partners").select("name").order("sort").order("name"),
  ]);
  if (monthsRes.error) throw new Error(`Could not load report months: ${monthsRes.error.message}`);
  if (retentionRes.error) throw new Error(`Could not load retention: ${retentionRes.error.message}`);
  if (partnersRes.error) throw new Error(`Could not load partners: ${partnersRes.error.message}`);

  const rows = (monthsRes.data ?? []) as MonthRow[];
  // "This year" is the latest year with report data (falls back to the calendar year).
  const year = rows.length ? rows[rows.length - 1].month.slice(0, 4) : today.slice(0, 4);

  const placed = series(rows, (r) => r.placed);
  const days = series(rows, (r) => r.days_to_place);
  const active = series(rows, (r) => r.active_drivers);

  const retention = (retentionRes.data ?? [])
    .map((r) => {
      const partner = r.partner as unknown as { name: string } | null;
      return { name: partner?.name ?? "—", v: Number(r.retention_pct) };
    })
    .sort((a, b) => b.v - a.v || a.name.localeCompare(b.name));

  const partners = ["All partners", ...(partnersRes.data ?? []).map((p) => p.name as string)];

  // Tiles
  const inYear = <T extends MonthPoint>(xs: T[]) => xs.filter((p) => p.y === year);
  const placedSum = inYear(placed).reduce((t, p) => t + p.v, 0);
  const lastDays = days[days.length - 1];
  const avgRetention = retention.length ? Math.round(retention.reduce((t, r) => t + r.v, 0) / retention.length) : null;
  const activeYear = inYear(active);
  const lastActive = active[active.length - 1];
  const activeGain = activeYear.length ? activeYear[activeYear.length - 1].v - activeYear[0].v : 0;

  const tiles: Tile[] = [
    { value: String(placedSum), label: `Placed in ${year}` },
    lastDays
      ? {
          value: `${lastDays.v} day${lastDays.v === 1 ? "" : "s"}`,
          label: "Application to placement",
          badge: lastDays.m,
        }
      : { value: "—", label: "Application to placement" },
    {
      value: avgRetention === null ? "—" : `${avgRetention}%`,
      label: "Still working after 90 days",
    },
    lastActive
      ? {
          value: String(lastActive.v),
          label: "Active drivers",
          badge: activeYear.length > 1 ? `${activeGain < 0 ? "−" : "+"}${Math.abs(activeGain)}` : undefined,
        }
      : { value: "—", label: "Active drivers" },
  ];

  return { year, placed, days, active, retention, partners, tiles };
}
