/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Hours and pay methods for drivers paid per hour on a partner's statements.
// Hours come from the Hours page's own sources: a week's timesheet for a
// driver at a depot, or else that driver's worked shifts there (a shift
// without a depot counts where the driver was placed that day, when that is
// one depot only). Only the partner's depots count.

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PayMethod } from "@/lib/statement-pay";

const PAGE = 1000;
/** The database is older than this: a column or table it reads is not there yet. */
const missing = (code: string | undefined) => code === "42703" || code === "42P01" || code === "PGRST204" || code === "PGRST205";
const round2 = (n: number) => Math.round(n * 100) / 100;

/** "2026-11-12" → the Monday of its week. */
function mondayOf(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
const dayIndex = (iso: string) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;

/** Worked hours of a shift: as registered, else end − start − break. */
function shiftHours(s: { hours: unknown; starts_at: string | null; ends_at: string | null; break_minutes: number | null }) {
  if (s.hours !== null && s.hours !== undefined) return Number(s.hours) || 0;
  if (!s.starts_at || !s.ends_at) return 0;
  const mins = (Date.parse(s.ends_at) - Date.parse(s.starts_at)) / 60_000 - (s.break_minutes ?? 0);
  return mins > 0 ? round2(mins / 60) : 0;
}

/**
 * Each driver's hours at the partner's depots on the given days, by day.
 * `days`: the days to count per driver (the days they drove on the statement).
 */
export async function hoursOnDays(
  supabase: SupabaseClient,
  partnerId: string | null,
  days: Map<string, Set<string>>,
): Promise<Map<string, Map<string, number>>> {
  const out = new Map<string, Map<string, number>>();
  const drivers = [...days.keys()].filter((id) => days.get(id)!.size);
  if (!partnerId || !drivers.length) return out;
  const all = [...new Set(drivers.flatMap((id) => [...days.get(id)!]))].sort();
  const from = all[0];
  const to = all[all.length - 1];

  const depotRes = await supabase.from("depots").select("id").eq("partner_id", partnerId);
  if (depotRes.error) throw new Error(depotRes.error.message);
  const depots = new Set(((depotRes.data ?? []) as { id: string }[]).map((d) => d.id));
  if (!depots.size) return out;

  type Sheet = { driver_id: string; depot_id: string; week_start: string; hours: unknown[] | null };
  type Shift = {
    driver_id: string;
    depot_id: string | null;
    work_date: string;
    hours: unknown;
    starts_at: string | null;
    ends_at: string | null;
    break_minutes: number | null;
  };
  type Placement = { driver_id: string; depot_id: string; starts_on: string; ends_on: string | null };
  const sheets: Sheet[] = [];
  const shifts: Shift[] = [];
  const placements: Placement[] = [];
  for (let i = 0; i < drivers.length; i += 200) {
    const ids = drivers.slice(i, i + 200);
    const [sheetRes, placeRes] = await Promise.all([
      supabase
        .from("timesheets")
        .select("driver_id, depot_id, week_start, hours")
        .in("driver_id", ids)
        .in("depot_id", [...depots])
        .gte("week_start", mondayOf(from))
        .lte("week_start", to),
      supabase.from("placements").select("driver_id, depot_id, starts_on, ends_on").in("driver_id", ids).lte("starts_on", to),
    ]);
    if (sheetRes.error) throw new Error(sheetRes.error.message);
    if (placeRes.error && !missing(placeRes.error.code)) throw new Error(placeRes.error.message);
    sheets.push(...((sheetRes.data ?? []) as Sheet[]));
    placements.push(...((placeRes.error ? [] : (placeRes.data ?? [])) as Placement[]));
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await supabase
        .from("shifts")
        .select("driver_id, depot_id, work_date, hours, starts_at, ends_at, break_minutes")
        .in("driver_id", ids)
        .gte("work_date", from)
        .lte("work_date", to)
        .order("id")
        .range(offset, offset + PAGE - 1);
      if (error) throw new Error(error.message);
      shifts.push(...((data ?? []) as Shift[]));
      if (!data || data.length < PAGE) break;
    }
  }

  const add = (driver: string, day: string, h: number) => {
    if (!h || !days.get(driver)?.has(day)) return;
    if (!out.has(driver)) out.set(driver, new Map());
    const m = out.get(driver)!;
    m.set(day, round2((m.get(day) ?? 0) + h));
  };

  // A timesheet covers its driver, depot and week: shifts there that week do not count again.
  const covered = new Set<string>();
  for (const s of sheets) {
    covered.add(`${s.driver_id}|${s.depot_id}|${s.week_start}`);
    for (const day of days.get(s.driver_id) ?? []) {
      if (mondayOf(day) !== s.week_start) continue;
      add(s.driver_id, day, Number(s.hours?.[dayIndex(day)] ?? 0) || 0);
    }
  }
  for (const s of shifts) {
    let depot = s.depot_id;
    if (!depot) {
      const at = new Set(
        placements
          .filter((p) => p.driver_id === s.driver_id && p.starts_on <= s.work_date && (!p.ends_on || p.ends_on >= s.work_date))
          .map((p) => p.depot_id),
      );
      depot = at.size === 1 ? [...at][0] : null;
    }
    if (!depot || !depots.has(depot) || covered.has(`${s.driver_id}|${depot}|${mondayOf(s.work_date)}`)) continue;
    add(s.driver_id, s.work_date, shiftHours(s));
  }
  return out;
}

/** How each driver is paid on the partner's statements on a given day: the latest method from on or before it; per stop without one. */
export async function payMethodsFor(
  supabase: SupabaseClient,
  partnerId: string | null,
  driverIds: string[],
  until: string,
): Promise<{ methods: Map<string, PayMethod>; ready: boolean }> {
  const methods = new Map<string, PayMethod>();
  if (!partnerId || !driverIds.length) return { methods, ready: true };
  const { data, error } = await supabase
    .from("driver_pay_methods")
    .select("driver_id, valid_from, method")
    .eq("partner_id", partnerId)
    .in("driver_id", driverIds)
    .lte("valid_from", until)
    .order("valid_from", { ascending: false });
  if (error) {
    if (missing(error.code)) return { methods, ready: false };
    throw new Error(error.message);
  }
  for (const r of (data ?? []) as { driver_id: string; method: string }[])
    if (!methods.has(r.driver_id)) methods.set(r.driver_id, r.method === "hour" ? "hour" : "stop");
  return { methods, ready: true };
}

/**
 * One driver's hours split over their routes: each day's hours go to the
 * routes they drove that day, evenly when there were several.
 */
export function hoursByRoute(routeDays: { routeId: string; days: string[] }[], byDay: Map<string, number> | undefined) {
  const out: Record<string, number> = Object.fromEntries(routeDays.map((r) => [r.routeId, 0]));
  if (!byDay) return out;
  for (const [day, h] of byDay) {
    const on = routeDays.filter((r) => r.days.includes(day));
    for (const r of on) out[r.routeId] = round2(out[r.routeId] + h / on.length);
  }
  return out;
}
