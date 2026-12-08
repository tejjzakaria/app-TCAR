/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import type { Messages } from "@/lib/i18n/messages";
import type { requireUser } from "@/lib/supabase/server";
import { normPlate, type Candidate, type FineMatch } from "@/lib/upload-documents";

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];
type Why = Messages<"upload">["server"]["fineReasons"];

/** What each record that puts a driver in the van is worth. The van check is the van they actually drove. */
const WEIGHT = { check: 60, plan: 45, assignment: 40, fuel: 20, month: 15, onShift: 15 } as const;

/** "07:30:00" → minutes after midnight. */
const minutes = (t: string | null | undefined) => {
  const m = t ? /^(\d{1,2}):(\d{2})/.exec(t) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** Minutes after midnight in Amsterdam of a timestamp. */
const amsMinutes = (ts: string | null) => {
  if (!ts) return null;
  const s = new Date(ts).toLocaleTimeString("en-GB", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit", hour12: false });
  return minutes(s);
};
const within = (at: number | null, from: number | null, to: number | null) =>
  at !== null && from !== null && at >= from - 30 && (to === null || at <= to + 30);

/**
 * Finds the van in Fleet by its plate, then who had it on `day`: the driver
 * app's van check, the plan, the van history (vehicle_assignments), fill-ups
 * with that van and the month's statement. A record whose hours cover the
 * fine's time counts extra. Reads only what the signed-in user may see.
 */
export async function matchFine(supabase: Supabase, plate: string, day: string | null, time: string | null, why: Why): Promise<FineMatch> {
  const p = normPlate(plate);
  const none: FineMatch = { vehicle: null, candidates: [], confidence: "none" };
  if (p.length < 4) return none;
  const { data: v } = await supabase.from("vehicles").select("id, plate, make, model").eq("plate", p).maybeSingle();
  const van = v as { id: string; plate: string; make: string | null; model: string | null } | null;
  if (!van) return none;
  const vehicle = { id: van.id, plate: van.plate, label: [van.make, van.model].filter(Boolean).join(" ") };
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ...none, vehicle };

  const at = minutes(time);
  const [checks, plans, periods, fills, months] = await Promise.all([
    supabase.from("van_checks").select("driver_id, started_at, completed_at").eq("vehicle_id", van.id).eq("day", day),
    supabase
      .from("plan_shifts")
      .select("driver_id, route, starts_at, ends_at, status")
      .eq("vehicle_id", van.id)
      .eq("day", day)
      .neq("status", "cancelled"),
    supabase
      .from("vehicle_assignments")
      .select("driver_id, route, starts_on, ends_on")
      .eq("vehicle_id", van.id)
      .lte("starts_on", day)
      .or(`ends_on.is.null,ends_on.gte.${day}`),
    supabase.from("fuel_transactions").select("driver_id, occurred_at").eq("vehicle_id", van.id).eq("occurred_on", day),
    supabase
      .from("driver_months")
      .select("driver_id")
      .eq("vehicle_id", van.id)
      .eq("month", `${day.slice(0, 7)}-01`),
  ]);

  const score = new Map<string, { score: number; reasons: string[]; onShift: boolean }>();
  const add = (id: string | null, points: number, reason: string, onShift = false) => {
    if (!id) return;
    const s = score.get(id) ?? { score: 0, reasons: [], onShift: false };
    if (s.reasons.includes(reason)) return;
    s.score += points;
    s.reasons.push(reason);
    if (onShift && !s.onShift) {
      s.onShift = true;
      s.score += WEIGHT.onShift;
    }
    score.set(id, s);
  };

  type Check = { driver_id: string; started_at: string | null; completed_at: string | null };
  for (const c of (checks.data ?? []) as Check[]) {
    add(c.driver_id, WEIGHT.check, why.vanCheck, within(at, amsMinutes(c.started_at), null));
  }
  type Plan = { driver_id: string; route: string | null; starts_at: string | null; ends_at: string | null; status: string };
  for (const s of (plans.data ?? []) as Plan[]) {
    const points = WEIGHT.plan + (s.status === "confirmed" ? 5 : 0);
    add(s.driver_id, points, s.route ? why.plannedRoute(s.route) : why.planned, within(at, minutes(s.starts_at), minutes(s.ends_at)));
  }
  type Period = { driver_id: string | null; route: string | null; starts_on: string; ends_on: string | null };
  for (const a of (periods.data ?? []) as Period[]) add(a.driver_id, WEIGHT.assignment, why.assigned);
  type Fill = { driver_id: string | null; occurred_at: string | null };
  for (const f of (fills.data ?? []) as Fill[]) add(f.driver_id, WEIGHT.fuel, why.filledUp);
  for (const m of (months.data ?? []) as { driver_id: string }[]) add(m.driver_id, WEIGHT.month, why.thatMonth);
  for (const [, s] of score) if (s.onShift && at !== null) s.reasons.push(why.onShiftAt(time!.slice(0, 5)));

  if (score.size === 0) return { ...none, vehicle };
  const { data: people } = await supabase
    .from("drivers")
    .select("id, full_name")
    .in("id", [...score.keys()]);
  const names = new Map(((people ?? []) as { id: string; full_name: string }[]).map((d) => [d.id, d.full_name]));
  const candidates: Candidate[] = [...score]
    .filter(([id]) => names.has(id))
    .map(([id, s]) => ({ id, name: names.get(id)!, score: s.score, reasons: s.reasons }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  const [best, second] = candidates;
  const confidence: FineMatch["confidence"] = !best
    ? "none"
    : best.score >= WEIGHT.assignment && (!second || best.score - second.score >= 25)
      ? "high"
      : best.score >= WEIGHT.fuel
        ? "medium"
        : "none";
  return { vehicle, candidates, confidence };
}
