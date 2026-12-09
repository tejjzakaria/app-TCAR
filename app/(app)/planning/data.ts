/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { cookies } from "next/headers";
import { may, planningLimit } from "@/lib/access";
import { addDays, mondayOf, todayIso } from "@/lib/dates";
import { getFormat, getT } from "@/lib/i18n/server";
import { isoWeekday } from "@/lib/planning/coverage";
import { requireUser } from "@/lib/supabase/server";
import type { PlanDay, PlanDepot, PlanDriver, PlanShift, PlanVehicle, PlanningData } from "./types";
import { ALL_DEPOTS, DEPOT_COOKIE } from "./plan";
import { isoWeek, weekRangeLabel } from "./week";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Documents a driver needs to drive; an expired one is a warning on the board. */
export const DRIVING_DOCS = ["Driving licence", "ID card", "Residence permit"];

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : null);
/** "08:30" in Dutch time, from a timestamp. */
/** The driver app's clock for a planned shift (one row at most). */
function clockOf(c: ClockRow | ClockRow[] | null): PlanShift["clock"] {
  const row = Array.isArray(c) ? c[0] : c;
  if (!row) return null;
  return {
    startsAt: localTime(row.clock_in_at),
    endsAt: row.clock_out_at ? localTime(row.clock_out_at) : null,
    breakMinutes: row.clock_out_at ? row.break_minutes : null,
    auto: row.auto_out === true,
    timecard: row.timecard_due ? { at: row.timecard_at ?? null } : null,
    breaks: row.breaks
      ? [...row.breaks]
          .sort((a, b) => a.started_at.localeCompare(b.started_at))
          .map((b) => ({
            start: localTime(b.started_at),
            end: b.ended_at ? localTime(b.ended_at) : null,
            // A running break counts until the clock-out (or now).
            minutes: Math.max(
              0,
              Math.round(
                (new Date(b.ended_at ?? row.clock_out_at ?? new Date().toISOString()).getTime() - new Date(b.started_at).getTime()) / 60000,
              ),
            ),
          }))
      : null,
  };
}

const localTime = (ts: string) =>
  new Date(ts).toLocaleTimeString("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit", hour12: false });

type WorkedRow = {
  starts_at: string | null;
  ends_at: string | null;
  break_minutes: number;
  hours: number | string | null;
  approved: boolean;
} | null;

type DepotRow = { id: string; city: string; partner_id: string; partner: { name: string; sort: number } | null; sort: number };
/**
 * Reads with the archive column, or without it while the database has none yet
 * (migration 20261208190000 not applied).
 */
async function withoutArchive<R extends { error: { message: string } | null }>(read: (cols: string) => PromiseLike<R>): Promise<R> {
  const res = await read(", archived_at");
  return res.error && /archived/.test(res.error.message) ? read("") : res;
}

/**
 * Reads the clocks with the automatic clock-out mark and the FedEx timecard,
 * or without them while the database has none yet (migrations 20261209110000
 * and 20261209150000 not applied).
 */
async function withoutAutoOut<R extends { error: { message: string } | null }>(read: (cols: string) => PromiseLike<R>): Promise<R> {
  // The breaks since migration 20261209170000.
  const full = await read(", auto_out, timecard_due, timecard_at, breaks:shift_breaks(started_at, ended_at)");
  if (!full.error || !/shift_breaks/.test(full.error.message)) return full;
  const res = await read(", auto_out, timecard_due, timecard_at");
  if (!res.error || !/auto_out|timecard/.test(res.error.message)) return res;
  const older = await read(", auto_out");
  return older.error && /auto_out/.test(older.error.message) ? read("") : older;
}

type ShiftRow = {
  id: string;
  day: string;
  depot_id: string;
  driver_id: string;
  route: string | null;
  vehicle_id: string | null;
  starts_at: string | null;
  ends_at: string | null;
  note: string | null;
  status: PlanShift["status"] | "cancelled";
  updated_at: string;
  /** Hidden by Row Level Security from people who may not see Hours. */
  worked: WorkedRow;
  clock: ClockRow | ClockRow[] | null;
  /** Hidden by Row Level Security from people without Planning or Fleet. */
  van_check: VanCheckRow | VanCheckRow[] | null;
};

type VanCheckRow = { completed_at: string | null; damage: boolean | null; matched: boolean };

function vanCheckOf(c: VanCheckRow | VanCheckRow[] | null): PlanShift["vanCheck"] {
  const row = Array.isArray(c) ? c[0] : c;
  return row ? { done: row.completed_at !== null, damage: row.damage, matched: row.matched } : null;
}

/** auto_out since migration 20261209110000; the timecard since 20261209150000; the breaks since 20261209170000. */
type ClockRow = {
  clock_in_at: string;
  clock_out_at: string | null;
  break_minutes: number | null;
  auto_out?: boolean;
  timecard_due?: boolean;
  timecard_at?: string | null;
  breaks?: { started_at: string; ended_at: string | null }[];
};

/**
 * Everything the Planning board shows for one week (Monday to Sunday).
 * `requestedDepot` is the depot picked in the switcher (`?depot=`), else the
 * one picked last time (a cookie), else the first depot.
 */
export async function loadPlanning(requestedWeek: string | null, requestedDepot: string | null): Promise<PlanningData> {
  const { supabase, user } = await requireUser();
  const limit = planningLimit(user);
  const [t, f] = await Promise.all([getT("planning"), getFormat()]);
  const today = todayIso();
  const monday = mondayOf(requestedWeek && ISO_DATE.test(requestedWeek) ? requestedWeek : today);
  const sunday = addDays(monday, 6);
  const fail = (what: string, e: { message: string } | null) => {
    if (e) throw new Error(t.errors.load(what, e.message));
  };

  const [
    depotsRes,
    standardRes,
    daysRes,
    shiftsRes,
    placementsRes,
    driversRes,
    vansRes,
    vehiclesRes,
    docsRes,
    availRes,
    linksRes,
    weekRes,
    elsewhereRes,
    jar,
  ] = await Promise.all([
    supabase.from("depots").select("id, city, partner_id, sort, partner:partners(name, sort)"),
    supabase.from("depot_week").select("depot_id, weekday, needed, starts_at, ends_at"),
    supabase.from("roster_days").select("depot_id, day, needed, starts_at, ends_at, note").gte("day", monday).lte("day", sunday),
    withoutAutoOut((cols) =>
      supabase
        .from("plan_shifts")
        .select(
          `id, day, depot_id, driver_id, route, vehicle_id, starts_at, ends_at, note, status, updated_at, worked:shifts(starts_at, ends_at, break_minutes, hours, approved), clock:shift_clocks(clock_in_at, clock_out_at, break_minutes${cols}), van_check:van_checks(completed_at, damage, matched)`,
        )
        .gte("day", monday)
        .lte("day", sunday),
    ),
    supabase
      .from("placements")
      .select("driver_id, depot_id, route, starts_on")
      .lte("starts_on", sunday)
      .or(`ends_on.is.null,ends_on.gte.${monday}`)
      .order("starts_on"),
    withoutArchive((cols) => supabase.from("drivers").select(`id, full_name, phone, status${cols}`).order("full_name").limit(5000)),
    supabase
      .from("vehicle_assignments")
      .select("vehicle_id, driver_id, starts_on, ends_on")
      .not("driver_id", "is", null)
      .lte("starts_on", sunday)
      .or(`ends_on.is.null,ends_on.gte.${monday}`)
      .order("starts_on"),
    withoutArchive((cols) =>
      supabase
        .from("vehicles")
        .select(`id, plate, make, model, vehicle_class, apk_expires_on${cols}`)
        .eq("status", "Active")
        .order("plate"),
    ),
    supabase
      .from("driver_documents")
      .select("driver_id, doc_type, expires_on")
      .in("doc_type", DRIVING_DOCS)
      .not("expires_on", "is", null)
      .lte("expires_on", sunday),
    supabase.from("driver_availability").select("driver_id, day, available, source").gte("day", monday).lte("day", sunday),
    // Only people who may edit Planning can read the links (Row Level Security).
    supabase.from("availability_links").select("driver_id, token, answered_at, sent_at, note").eq("week_start", monday),
    supabase.from("plan_weeks").select("published_at, published_by").eq("week_start", monday).maybeSingle(),
    // Drivers already planned at depots this person may not see (driver and day only).
    limit ? supabase.rpc("planning_busy_elsewhere", { week_start: monday }) : Promise.resolve({ data: [], error: null }),
    cookies(),
  ]);
  fail("depots", depotsRes.error);
  fail("standard week", standardRes.error);
  fail("days", daysRes.error);
  fail("shifts", shiftsRes.error);
  fail("placements", placementsRes.error);
  fail("drivers", driversRes.error);
  fail("van assignments", vansRes.error);
  fail("vehicles", vehiclesRes.error);
  fail("documents", docsRes.error);
  fail("availability", availRes.error);
  fail("links", linksRes.error);
  fail("week", weekRes.error);
  fail("other depots", elsewhereRes.error);

  // ── Depots and their week ──
  // Someone who plans some depots only sees those (the database hides the rest of their plan).
  const depotRows = ((depotsRes.data ?? []) as unknown as DepotRow[])
    .filter((d) => !limit || limit.includes(d.id))
    .sort((a, b) => (a.partner?.sort ?? 0) - (b.partner?.sort ?? 0) || a.sort - b.sort);
  const visible = new Set(depotRows.map((d) => d.id));
  const standard = new Map<string, { needed: number; starts_at: string | null; ends_at: string | null }>();
  for (const r of (standardRes.data ?? []) as {
    depot_id: string;
    weekday: number;
    needed: number;
    starts_at: string | null;
    ends_at: string | null;
  }[])
    standard.set(`${r.depot_id}|${r.weekday}`, r);
  const depots: PlanDepot[] = depotRows.map((d) => ({
    id: d.id,
    partnerId: d.partner_id,
    partner: d.partner?.name ?? d.city,
    city: d.city,
    standard: Array.from({ length: 7 }, (_, i) => {
      const s = standard.get(`${d.id}|${i + 1}`);
      return { needed: s?.needed ?? 0, startsAt: hhmm(s?.starts_at ?? null), endsAt: hhmm(s?.ends_at ?? null) };
    }),
  }));

  const dates = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const changed = new Map<string, { needed: number; starts_at: string | null; ends_at: string | null; note: string | null }>();
  for (const r of (daysRes.data ?? []) as {
    depot_id: string;
    day: string;
    needed: number;
    starts_at: string | null;
    ends_at: string | null;
    note: string | null;
  }[])
    changed.set(`${r.depot_id}|${r.day}`, r);
  const days: PlanDay[] = [];
  for (const d of depots)
    for (const day of dates) {
      const c = changed.get(`${d.id}|${day}`);
      const s = d.standard[isoWeekday(day) - 1];
      days.push({
        depotId: d.id,
        day,
        needed: c ? c.needed : s.needed,
        startsAt: hhmm(c?.starts_at ?? null) ?? s.startsAt,
        endsAt: hhmm(c?.ends_at ?? null) ?? s.endsAt,
        note: c?.note ?? null,
        changed: Boolean(c),
      });
    }

  // ── Shifts ──
  const week = weekRes.data as { published_at: string | null; published_by: string | null } | null;
  const publishedAt = week?.published_at ?? null;
  const shiftRows = (shiftsRes.data ?? []) as unknown as ShiftRow[];
  const since = (r: ShiftRow) => Boolean(publishedAt && r.updated_at > publishedAt);
  const shifts: PlanShift[] = shiftRows
    .filter((r) => r.status !== "cancelled")
    .map((r) => ({
      id: r.id,
      day: r.day,
      depotId: r.depot_id,
      driverId: r.driver_id,
      route: r.route,
      vehicleId: r.vehicle_id,
      startsAt: hhmm(r.starts_at),
      endsAt: hhmm(r.ends_at),
      note: r.note,
      status: r.status as PlanShift["status"],
      changedSincePublish: since(r),
      worked:
        r.status === "confirmed" && r.worked?.starts_at && r.worked.ends_at
          ? {
              startsAt: localTime(r.worked.starts_at),
              endsAt: localTime(r.worked.ends_at),
              breakMinutes: r.worked.break_minutes,
              hours: Number(r.worked.hours) || 0,
              approved: r.worked.approved,
            }
          : null,
      clock: clockOf(r.clock),
      vanCheck: vanCheckOf(r.van_check),
    }));

  // ── Drivers ──
  const placements = new Map<string, { depotId: string; route: string | null }[]>();
  for (const p of (placementsRes.data ?? []) as { driver_id: string; depot_id: string; route: string | null }[]) {
    if (!visible.has(p.depot_id)) continue;
    const list = placements.get(p.driver_id) ?? [];
    if (!list.some((x) => x.depotId === p.depot_id)) list.push({ depotId: p.depot_id, route: p.route });
    placements.set(p.driver_id, list);
  }
  // Every van a driver had this week, so each day gets the van they had then.
  const vansOf = new Map<string, PlanDriver["vans"]>();
  for (const a of (vansRes.data ?? []) as { vehicle_id: string; driver_id: string; starts_on: string; ends_on: string | null }[]) {
    const list = vansOf.get(a.driver_id) ?? [];
    list.push({ vehicleId: a.vehicle_id, from: a.starts_on, to: a.ends_on });
    vansOf.set(a.driver_id, list);
  }
  const docs = new Map<string, { type: string; expiresOn: string }[]>();
  for (const d of (docsRes.data ?? []) as { driver_id: string; doc_type: string; expires_on: string }[]) {
    const list = docs.get(d.driver_id) ?? [];
    list.push({ type: d.doc_type, expiresOn: d.expires_on });
    docs.set(d.driver_id, list);
  }
  const avail = new Map<string, { a: Record<string, boolean>; s: Record<string, "Driver" | "Office"> }>();
  for (const r of (availRes.data ?? []) as { driver_id: string; day: string; available: boolean; source: "Driver" | "Office" }[]) {
    const v = avail.get(r.driver_id) ?? { a: {}, s: {} };
    v.a[r.day] = r.available;
    v.s[r.day] = r.source;
    avail.set(r.driver_id, v);
  }
  const links = new Map<string, PlanDriver["link"]>();
  for (const l of (linksRes.data ?? []) as {
    driver_id: string;
    token: string;
    answered_at: string | null;
    sent_at: string | null;
    note: string | null;
  }[])
    links.set(l.driver_id, { token: l.token, answeredAt: l.answered_at, sentAt: l.sent_at, note: l.note });

  // Archived drivers and vans are left out, unless this week's plan already has them.
  const plannedDrivers = new Set(shiftRows.map((s) => s.driver_id));
  const plannedVans = new Set(shiftRows.map((s) => s.vehicle_id));
  const drivers: PlanDriver[] = (
    (driversRes.data ?? []) as unknown as {
      id: string;
      full_name: string;
      phone: string | null;
      status: string;
      archived_at?: string | null;
    }[]
  )
    .filter((d) => !d.archived_at || plannedDrivers.has(d.id))
    .map((d) => ({
      id: d.id,
      name: d.full_name,
      phone: d.phone,
      status: d.status,
      placements: placements.get(d.id) ?? [],
      usualVehicleId: vansOf.get(d.id)?.at(-1)?.vehicleId ?? null,
      vans: vansOf.get(d.id) ?? [],
      documents: docs.get(d.id) ?? [],
      availability: avail.get(d.id)?.a ?? {},
      availabilitySource: avail.get(d.id)?.s ?? {},
      link: links.get(d.id) ?? null,
    }));

  const vehicles: PlanVehicle[] = (
    (vehiclesRes.data ?? []) as unknown as {
      id: string;
      plate: string;
      make: string | null;
      model: string | null;
      vehicle_class: string | null;
      apk_expires_on: string | null;
      archived_at?: string | null;
    }[]
  )
    .filter((v) => !v.archived_at || plannedVans.has(v.id))
    .map((v) => ({
      id: v.id,
      plate: v.plate,
      label: [v.make, v.model].filter(Boolean).join(" "),
      vehicleClass: v.vehicle_class,
      apkExpiresOn: v.apk_expires_on,
    }));

  // The depot shown: asked for, else last picked, else the first one. "all" shows every depot.
  const wanted = requestedDepot ?? jar.get(DEPOT_COOKIE)?.value ?? null;
  const depot = depots.length <= 1 ? ALL_DEPOTS : wanted === ALL_DEPOTS || (wanted && visible.has(wanted)) ? wanted : depots[0].id;

  return {
    depot,
    week: {
      monday,
      label: t.weekLabel(isoWeek(monday)),
      range: weekRangeLabel(monday, f),
      days: dates.map((iso) => ({ iso, short: f.weekday(iso), n: +iso.slice(8, 10) })),
      today,
      publishedAt,
      publishedBy: week?.published_by ?? null,
      changesSincePublish: publishedAt ? shiftRows.filter(since).length : 0,
    },
    depots,
    days,
    shifts,
    drivers,
    vehicles,
    elsewhere: ((elsewhereRes.data ?? []) as { driver_id: string; day: string }[]).map((r) => ({ driverId: r.driver_id, day: r.day })),
    limited: Boolean(limit),
    canEdit: may(user, "planning", 2),
    canConfirm: may(user, "planning", 2) && may(user, "hours", 2),
    // Publishing shows every depot's plan to the drivers.
    canPublish: may(user, "planning", 2) && !limit,
  };
}
