/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lineKey } from "@/lib/statement-pay";
import { dpdMeasure, tourKey, type DpdDay } from "./dpd";
import { emptyWork, mainDriver, matchName, nameKey, type MatchDriver, type Matching, type Person, type WorkKey } from "./matching";

/**
 * Who drove each route of a newly read statement: from the partner's daily
 * report where it has the route, else the driver planned on it that month,
 * else the route's driver on the partner's previous statement.
 */

export type AssignRoute = { code: string; lines: { description: string }[] };
export type Assigned = { driver_id: string | null; matching: Matching | null };
export type Review = {
  /** Tours in the daily report that the statement does not bill. */
  tours_not_billed: { code: string; days: number; names: string[] }[];
  /** The days the daily report covers. */
  period: { from: string; to: string } | null;
  /** The daily report's file name. */
  daily: string | null;
};

const missing = (code: string | undefined) => code === "42703" || code === "42P01" || code === "PGRST204" || code === "PGRST205";

/** Drivers to match names against, and the names confirmed for this partner before. */
async function matchContext(supabase: SupabaseClient, partnerId: string | null) {
  const [driversRes, aliasRes] = await Promise.all([
    supabase.from("drivers").select("id, full_name, phone, archived_at"),
    partnerId
      ? supabase.from("partner_driver_names").select("name_key, driver_id").eq("partner_id", partnerId)
      : Promise.resolve({ data: [], error: null }),
  ]);
  let rows = driversRes.data as { id: string; full_name: string; phone: string | null; archived_at?: string | null }[] | null;
  if (driversRes.error) {
    // A database without archiving yet.
    const retry = await supabase.from("drivers").select("id, full_name, phone");
    rows = retry.data as typeof rows;
  }
  const drivers: MatchDriver[] = (rows ?? []).map((d) => ({ id: d.id, name: d.full_name, phone: d.phone, archived: !!d.archived_at }));
  const aliases = new Map(
    (aliasRes.error ? [] : ((aliasRes.data ?? []) as { name_key: string; driver_id: string }[])).map((a) => [a.name_key, a.driver_id]),
  );
  return { drivers, aliases };
}

/** The driver with the most planned days on each route in the period (tour codes as keys). */
async function plannedDrivers(supabase: SupabaseClient, partnerId: string, from: string, to: string) {
  const res = await supabase
    .from("plan_shifts")
    .select("driver_id, route, day, depot:depots!inner(partner_id)")
    .eq("depot.partner_id", partnerId)
    .gte("day", from)
    .lte("day", to)
    .neq("status", "cancelled")
    .not("route", "is", null);
  const days = new Map<string, Map<string, number>>();
  for (const s of (res.error ? [] : (res.data ?? [])) as { driver_id: string; route: string | null }[]) {
    if (!s.route) continue;
    const k = tourKey(s.route);
    if (!days.has(k)) days.set(k, new Map());
    const m = days.get(k)!;
    m.set(s.driver_id, (m.get(s.driver_id) ?? 0) + 1);
  }
  const out = new Map<string, string>();
  for (const [k, m] of days) out.set(k, [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  return out;
}

/** Each route's driver on the partner's statement before this period (tour codes as keys). */
async function previousDrivers(supabase: SupabaseClient, partnerId: string, before: string, notId: string) {
  const res = await supabase
    .from("partner_statements")
    .select("id, period_start, routes:partner_statement_routes(code, driver_id)")
    .eq("partner_id", partnerId)
    .neq("id", notId)
    .lt("period_start", before)
    .order("period_start", { ascending: false })
    .limit(1);
  const out = new Map<string, string>();
  const prev = (res.error ? [] : (res.data ?? []))[0] as { routes: { code: string; driver_id: string | null }[] } | undefined;
  for (const r of prev?.routes ?? []) if (r.driver_id) out.set(tourKey(r.code), r.driver_id);
  return out;
}

/** The people on one route in the daily report, each matched to a driver. */
function peopleOf(days: DpdDay[], match: (name: string, phone: string | null) => ReturnType<typeof matchName>): Person[] {
  const byName = new Map<string, Person>();
  for (const d of days.slice().sort((a, b) => a.date.localeCompare(b.date))) {
    const k = nameKey(d.name);
    let p = byName.get(k);
    if (!p) {
      p = { name: d.name, phone: d.phone, driver_id: null, how: "none", days: [], saturdays: 0, work: emptyWork(), candidates: [] };
      byName.set(k, p);
    }
    p.phone ??= d.phone;
    if (!p.days.includes(d.date)) {
      p.days.push(d.date);
      if (new Date(`${d.date}T12:00:00Z`).getUTCDay() === 6) p.saturdays++;
    }
    for (const w of Object.keys(p.work) as WorkKey[]) p.work[w] += d.work[w];
  }
  const people = [...byName.values()];
  for (const p of people) Object.assign(p, match(p.name, p.phone));
  // Most days first.
  return people.sort((a, b) => b.days.length - a.days.length || a.name.localeCompare(b.name));
}

/**
 * Who drove each route (in the routes' order), and what to check: tours the
 * statement does not bill. `daily` is the partner's daily report, if uploaded.
 */
export async function assignDrivers(
  supabase: SupabaseClient,
  statement: { id: string; partnerId: string | null; periodStart: string | null; periodEnd: string | null },
  routes: AssignRoute[],
  daily: { days: DpdDay[]; fileName: string } | null,
): Promise<{ routes: Assigned[]; review: Review }> {
  const { drivers, aliases } = await matchContext(supabase, statement.partnerId);
  // One answer per name, so a name gets the same driver on every route.
  const seen = new Map<string, ReturnType<typeof matchName>>();
  const match = (name: string, phone: string | null) => {
    const k = nameKey(name);
    if (!seen.has(k)) seen.set(k, matchName(name, phone, drivers, aliases));
    return seen.get(k)!;
  };

  const byTour = new Map<string, DpdDay[]>();
  for (const d of daily?.days ?? []) {
    if (!byTour.has(d.tour)) byTour.set(d.tour, []);
    byTour.get(d.tour)!.push(d);
  }

  const dates = (daily?.days ?? []).map((d) => d.date).sort();
  const from = statement.periodStart ?? dates[0] ?? null;
  const to = statement.periodEnd ?? dates[dates.length - 1] ?? null;
  const needFallback = routes.some((r) => !byTour.has(tourKey(r.code)));
  const [planned, previous] =
    needFallback && statement.partnerId
      ? await Promise.all([
          from && to ? plannedDrivers(supabase, statement.partnerId, from, to) : Promise.resolve(new Map<string, string>()),
          from ? previousDrivers(supabase, statement.partnerId, from, statement.id) : Promise.resolve(new Map<string, string>()),
        ])
      : [new Map<string, string>(), new Map<string, string>()];
  const known = new Set(drivers.map((d) => d.id));

  const assigned = routes.map((r): Assigned => {
    const key = tourKey(r.code);
    const days = byTour.get(key);
    if (days?.length) {
      const measures: Record<string, WorkKey> = {};
      for (const l of r.lines) measures[lineKey(l.description)] = dpdMeasure(l.description);
      const matching: Matching = { source: "excel", people: peopleOf(days, match), measures };
      return { driver_id: mainDriver(matching), matching };
    }
    const plan = planned.get(key);
    if (plan && known.has(plan)) return { driver_id: plan, matching: { source: "planning", people: [], measures: {} } };
    const prev = previous.get(key);
    if (prev && known.has(prev)) return { driver_id: prev, matching: { source: "previous", people: [], measures: {} } };
    return { driver_id: null, matching: daily ? { source: null, people: [], measures: {} } : null };
  });

  const billed = new Set(routes.map((r) => tourKey(r.code)));
  const review: Review = {
    tours_not_billed: [...byTour.entries()]
      .filter(([k]) => !billed.has(k))
      .map(([code, days]) => ({ code, days: days.length, names: [...new Set(days.map((d) => d.name))] })),
    period: dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null,
    daily: daily?.fileName ?? null,
  };
  return { routes: assigned, review };
}

/** Saves who drove each route of a new statement, by position; a database without matching yet gets the drivers alone. */
export async function saveAssigned(supabase: SupabaseClient, statementId: string, assigned: Assigned[], review: Review | null) {
  const { data: rows, error } = await supabase.from("partner_statement_routes").select("id, position").eq("statement_id", statementId);
  if (error) throw new Error(error.message);
  const idAt = new Map((rows ?? []).map((r) => [r.position as number, r.id as string]));
  let withMatching = true;
  for (const [i, a] of assigned.entries()) {
    const id = idAt.get(i + 1);
    if (!id || (!a.driver_id && !a.matching)) continue;
    if (withMatching) {
      const res = await supabase.from("partner_statement_routes").update({ driver_id: a.driver_id, matching: a.matching }).eq("id", id);
      if (!res.error) continue;
      if (!missing(res.error.code)) throw new Error(res.error.message);
      withMatching = false;
    }
    const res = await supabase.from("partner_statement_routes").update({ driver_id: a.driver_id }).eq("id", id);
    if (res.error) throw new Error(res.error.message);
  }
  if (review && withMatching) {
    const res = await supabase.from("partner_statements").update({ review }).eq("id", statementId);
    if (res.error && !missing(res.error.code)) throw new Error(res.error.message);
  }
}
