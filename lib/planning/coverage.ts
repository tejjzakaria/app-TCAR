/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { addDays, dayOfWeek } from "@/lib/dates";
import type { requireUser } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];

/** What one depot needs on one day, and how many drivers are planned. */
export type DayCover = { depotId: string; day: string; needed: number; planned: number };

/** ISO weekday: 1 Monday … 7 Sunday. */
export const isoWeekday = (iso: string) => dayOfWeek(iso) || 7;

/**
 * Needed and planned drivers per depot per day from `from` to `to` (inclusive).
 * Needed is the day's own number when it was changed (roster_days), otherwise
 * the depot's standard week (depot_week). Planned counts shifts that are not
 * cancelled. Only depot-days that need or have someone are returned.
 */
export async function loadCoverage(supabase: Supabase, from: string, to: string): Promise<DayCover[]> {
  const [weekRes, daysRes, shiftsRes] = await Promise.all([
    supabase.from("depot_week").select("depot_id, weekday, needed"),
    supabase.from("roster_days").select("depot_id, day, needed").gte("day", from).lte("day", to),
    supabase.from("plan_shifts").select("depot_id, day").neq("status", "cancelled").gte("day", from).lte("day", to),
  ]);
  for (const r of [weekRes, daysRes, shiftsRes]) if (r.error) throw new Error(r.error.message);

  const standard = new Map<string, number>();
  for (const r of (weekRes.data ?? []) as { depot_id: string; weekday: number; needed: number }[])
    standard.set(`${r.depot_id}|${r.weekday}`, r.needed);
  const changed = new Map<string, number>();
  for (const r of (daysRes.data ?? []) as { depot_id: string; day: string; needed: number }[])
    changed.set(`${r.depot_id}|${r.day}`, r.needed);
  const planned = new Map<string, number>();
  for (const r of (shiftsRes.data ?? []) as { depot_id: string; day: string }[]) {
    const k = `${r.depot_id}|${r.day}`;
    planned.set(k, (planned.get(k) ?? 0) + 1);
  }

  const depots = new Set<string>();
  for (const k of [...standard.keys(), ...changed.keys(), ...planned.keys()]) depots.add(k.split("|")[0]);

  const out: DayCover[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const wd = isoWeekday(day);
    for (const depotId of depots) {
      const k = `${depotId}|${day}`;
      const needed = changed.get(k) ?? standard.get(`${depotId}|${wd}`) ?? 0;
      const p = planned.get(k) ?? 0;
      if (needed > 0 || p > 0) out.push({ depotId, day, needed, planned: p });
    }
  }
  return out;
}
