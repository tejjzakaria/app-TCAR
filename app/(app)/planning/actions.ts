"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { FunctionsHttpError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { may, mayPlan, planningLimit } from "@/lib/access";
import { addDays, mondayOf } from "@/lib/dates";
import type { Permissions } from "@/lib/access";
import type { Messages } from "@/lib/i18n/messages";
import { getT } from "@/lib/i18n/server";
import { isoWeekday } from "@/lib/planning/coverage";
import { requireUser } from "@/lib/supabase/server";
import { joinRoutes, splitRoutes, workedHours } from "./plan";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEPOT_ID = /^[a-z0-9_-]{1,40}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const isDay = (v: unknown): v is string => typeof v === "string" && ISO_DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const isMonday = (v: unknown): v is string => isDay(v) && mondayOf(v) === v;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const isDepot = (v: unknown): v is string => typeof v === "string" && DEPOT_ID.test(v);
/** "08:30", or null for empty. Undefined when invalid. */
const time = (v: unknown): string | null | undefined =>
  v === null || v === "" ? null : typeof v === "string" && TIME.test(v) ? v : undefined;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) || null : null);

function refresh() {
  revalidatePath("/planning");
  revalidatePath("/partners");
  // The bell's open-shift notifications.
  revalidatePath("/", "layout");
}

/** Signed in with Planning "edit", or the error to show. */
async function editor() {
  const { supabase, user } = await requireUser();
  const t = await getT("planning");
  return { supabase, user, t, denied: may(user, "planning", 2) ? null : t.errors.notAllowed };
}

// ── Shifts ────────────────────────────────────────────────────────────────

export type ShiftInput = {
  day: string;
  depotId: string;
  driverId: string;
  route: string | null;
  vehicleId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  note?: string | null;
};

function cleanShift(input: ShiftInput, t: Messages<"planning">, user: Permissions) {
  if (!isDay(input?.day)) return { error: t.errors.invalidDay };
  if (!isDepot(input.depotId)) return { error: t.errors.unknownDepot };
  if (!mayPlan(user, input.depotId, 2)) return { error: t.errors.depotNotAllowed };
  if (!isId(input.driverId)) return { error: t.errors.unknownDriver };
  if (input.vehicleId !== null && !isId(input.vehicleId)) return { error: t.errors.unknownVehicle };
  const startsAt = time(input.startsAt);
  const endsAt = time(input.endsAt);
  if (startsAt === undefined || endsAt === undefined) return { error: t.errors.invalidTime };
  // Several routes are separated by commas: "45, 46".
  const route = typeof input.route === "string" ? joinRoutes(splitRoutes(input.route)) : null;
  if (route && route.length > 60) return { error: t.errors.routeTooLong };
  return {
    row: {
      day: input.day,
      depot_id: input.depotId,
      driver_id: input.driverId,
      route,
      vehicle_id: input.vehicleId,
      starts_at: startsAt,
      ends_at: endsAt,
      note: text(input.note, 500),
    },
  };
}

function shiftError(e: { code?: string; message: string }, t: Messages<"planning">) {
  if (e.code === "23505") return t.errors.alreadyThere;
  if (e.code === "23503") return t.errors.gone;
  // Row Level Security: a depot this person does not plan.
  if (e.code === "42501") return t.errors.depotNotAllowed;
  return t.errors.save(e.message);
}

/** Plans a driver at a depot on a day. */
export async function addShift(input: ShiftInput): Promise<ActionResult<{ id: string }>> {
  const { supabase, user, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  const c = cleanShift(input, t, user);
  if (!c.row) return { ok: false, error: c.error };
  const { data, error } = await supabase.from("plan_shifts").insert(c.row).select("id").single();
  if (error) return { ok: false, error: shiftError(error, t) };
  refresh();
  return { ok: true, id: (data as { id: string }).id };
}

/** Changes a planned shift: another day, depot, route, van, times or note. */
export async function updateShift(id: string, input: ShiftInput): Promise<ActionResult> {
  const { supabase, user, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  if (!isId(id)) return { ok: false, error: t.errors.gone };
  const c = cleanShift(input, t, user);
  if (!c.row) return { ok: false, error: c.error };
  // A confirmed or no-show shift is settled: change it under Confirm hours.
  const { data, error } = await supabase.from("plan_shifts").update(c.row).eq("id", id).eq("status", "planned").select("id");
  if (error) return { ok: false, error: shiftError(error, t) };
  if (!data?.length) return { ok: false, error: t.errors.settled };
  refresh();
  return { ok: true };
}

/**
 * Takes a driver off a day. Before the week is published the shift is deleted;
 * after, it is cancelled so the driver's link shows the change.
 */
export async function removeShift(id: string): Promise<ActionResult> {
  const { supabase, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  if (!isId(id)) return { ok: false, error: t.errors.gone };
  const { data: row, error: readError } = await supabase.from("plan_shifts").select("day, status").eq("id", id).maybeSingle();
  if (readError) return { ok: false, error: t.errors.save(readError.message) };
  if (!row || (row as { status: string }).status === "cancelled") return { ok: false, error: t.errors.gone };
  if ((row as { status: string }).status !== "planned") return { ok: false, error: t.errors.settled };
  const { data: week } = await supabase
    .from("plan_weeks")
    .select("published_at")
    .eq("week_start", mondayOf((row as { day: string }).day))
    .maybeSingle();
  const published = Boolean((week as { published_at: string | null } | null)?.published_at);
  const { error } = published
    ? await supabase.from("plan_shifts").update({ status: "cancelled" }).eq("id", id)
    : await supabase.from("plan_shifts").delete().eq("id", id);
  if (error) return { ok: false, error: t.errors.save(error.message) };
  refresh();
  return { ok: true };
}

// ── Worked hours ──────────────────────────────────────────────────────────

export type Outcome = "worked" | "no_show" | "planned";
export type SettleItem = { id: string; outcome: Outcome; startsAt?: string | null; endsAt?: string | null; breakMinutes?: number };

const MAX_SETTLE = 500;

/**
 * Confirms planned shifts after the day: worked (with the real start, end and
 * break; the hours go to the Hours page), a no-show, or back to planned. All or
 * nothing, in one database call.
 */
export async function settleShifts(items: SettleItem[]): Promise<ActionResult<{ count: number }>> {
  const { supabase, user } = await requireUser();
  const t = await getT("planning");
  if (!may(user, "planning", 2) || !may(user, "hours", 2)) return { ok: false, error: t.confirm.notAllowed };
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_SETTLE) return { ok: false, error: t.confirm.nothing };
  const clean: SettleItem[] = [];
  for (const it of items) {
    if (!isId(it?.id)) return { ok: false, error: t.errors.gone };
    if (it.outcome === "worked") {
      const startsAt = time(it.startsAt);
      const endsAt = time(it.endsAt);
      const breakMinutes = Number(it.breakMinutes ?? 0);
      if (!startsAt || !endsAt) return { ok: false, error: t.confirm.needTimes };
      if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 600) return { ok: false, error: t.confirm.badBreak };
      if (workedHours(startsAt, endsAt, breakMinutes) <= 0) return { ok: false, error: t.confirm.badHours };
      clean.push({ id: it.id, outcome: "worked", startsAt, endsAt, breakMinutes });
    } else if (it.outcome === "no_show" || it.outcome === "planned") {
      clean.push({ id: it.id, outcome: it.outcome });
    } else return { ok: false, error: t.confirm.nothing };
  }

  const { data, error } = await supabase.rpc("settle_plan_shifts", { items: clean });
  if (error) {
    if (error.code === "42501") return { ok: false, error: t.confirm.notAllowed };
    if (error.code === "P0002") return { ok: false, error: t.errors.gone };
    if (error.code === "P0001" && error.message === "approved") return { ok: false, error: t.confirm.approvedError };
    if (error.code === "22023" && error.message === "future") return { ok: false, error: t.confirm.future };
    if (error.code === "22023") return { ok: false, error: t.confirm.badHours };
    return { ok: false, error: t.errors.save(error.message) };
  }
  refresh();
  revalidatePath("/hours");
  return { ok: true, count: Number(data) || 0 };
}

export type CopyDayResult = { added: number; alreadyPlanned: number; unavailable: number; replaced: number };

/** What a copy takes along; everything but `replace` is on unless switched off. */
export type CopyOptions = {
  /** Drivers needed, times and note. */
  days?: boolean;
  /** The drivers planned. */
  drivers?: boolean;
  /** Each driver's van (their van on the new day, else the copied one). */
  vans?: boolean;
  /** Each driver's route. */
  routes?: boolean;
  /** First take off the drivers already planned at those depots that day (not ones already worked or clocked in). */
  replace?: boolean;
};

/**
 * Copies a day of one or more depots to other days: drivers needed, times and
 * note, and the drivers planned with their route, van and times. Drivers
 * already planned that day (anywhere), on leave or who said no are left out.
 * A driver takes the van they have on the new day, else the copied one, unless
 * someone else drives it then. Past days can be copied to as well. `options`
 * leaves parts out, or replaces the drivers planned there first.
 */
export async function copyDay(
  from: string,
  to: string[],
  depotIds: string[],
  options: CopyOptions = {},
): Promise<ActionResult<CopyDayResult>> {
  const { supabase, user, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  const withDays = options.days !== false;
  const withDrivers = options.drivers !== false;
  const withVans = options.vans !== false;
  const withRoutes = options.routes !== false;
  const replace = withDrivers && options.replace === true;
  if (!withDays && !withDrivers) return { ok: false, error: t.copy.pickWhat };
  if (!isDay(from)) return { ok: false, error: t.errors.invalidDay };
  if (!Array.isArray(depotIds) || depotIds.length === 0 || depotIds.length > 200 || !depotIds.every(isDepot))
    return { ok: false, error: t.errors.unknownDepot };
  if (!depotIds.every((d) => mayPlan(user, d, 2))) return { ok: false, error: t.errors.depotNotAllowed };
  const targets = [...new Set(Array.isArray(to) ? to : [])];
  if (targets.length === 0 || targets.length > 31 || !targets.every((d) => isDay(d) && d !== from))
    return { ok: false, error: t.errors.invalidDay };
  const first = targets.reduce((a, b) => (a < b ? a : b));
  const last = targets.reduce((a, b) => (a > b ? a : b));
  const limit = planningLimit(user);
  const mondays = [...new Set(targets.map(mondayOf))];

  const [standardRes, sourceDayRes, sourceRes, targetRes, availRes, vansRes, leaveRes, ...elsewhere] = await Promise.all([
    supabase.from("depot_week").select("depot_id, needed, starts_at, ends_at").in("depot_id", depotIds).eq("weekday", isoWeekday(from)),
    supabase.from("roster_days").select("depot_id, needed, starts_at, ends_at, note").in("depot_id", depotIds).eq("day", from),
    supabase
      .from("plan_shifts")
      .select("depot_id, driver_id, route, vehicle_id, starts_at, ends_at, note")
      .in("depot_id", depotIds)
      .eq("day", from)
      .neq("status", "cancelled")
      .order("created_at"),
    supabase
      .from("plan_shifts")
      .select("id, day, depot_id, driver_id, vehicle_id, status, clock:shift_clocks(clock_in_at)")
      .in("day", targets)
      .neq("status", "cancelled"),
    supabase.from("driver_availability").select("driver_id, day").in("day", targets).eq("available", false),
    supabase
      .from("vehicle_assignments")
      .select("vehicle_id, driver_id, starts_on, ends_on")
      .not("driver_id", "is", null)
      .lte("starts_on", last)
      .or(`ends_on.is.null,ends_on.gte.${first}`)
      .order("starts_on"),
    supabase.from("drivers").select("id").eq("status", "On leave"),
    // Drivers planned at depots this person cannot see count as busy.
    ...(limit ? mondays.map((m) => supabase.rpc("planning_busy_elsewhere", { week_start: m })) : []),
  ]);
  for (const r of [standardRes, sourceDayRes, sourceRes, targetRes, availRes, vansRes, leaveRes, ...elsewhere])
    if (r.error) return { ok: false, error: t.errors.save(r.error.message) };

  type Times = { depot_id: string; needed: number; starts_at: string | null; ends_at: string | null; note?: string | null };
  const standard = new Map(((standardRes.data ?? []) as Times[]).map((r) => [r.depot_id, r]));
  const changed = new Map(((sourceDayRes.data ?? []) as Times[]).map((r) => [r.depot_id, r]));
  type TargetRow = {
    id: string;
    day: string;
    depot_id: string;
    driver_id: string;
    vehicle_id: string | null;
    status: string;
    clock: unknown[] | Record<string, unknown> | null;
  };
  const copiedTo = new Set(depotIds);
  const clocked = (r: TargetRow) => (Array.isArray(r.clock) ? r.clock.length > 0 : r.clock !== null);
  // Replacing: the drivers planned at these depots on those days go, unless already worked or clocked in.
  const replacing = replace
    ? ((targetRes.data ?? []) as TargetRow[]).filter((r) => copiedTo.has(r.depot_id) && r.status === "planned" && !clocked(r))
    : [];
  const gone = new Set(replacing.map((r) => r.id));
  const busyDrivers = new Set<string>();
  const busyVans = new Set<string>();
  for (const s of (targetRes.data ?? []) as TargetRow[]) {
    if (gone.has(s.id)) continue;
    busyDrivers.add(`${s.driver_id}|${s.day}`);
    if (s.vehicle_id) busyVans.add(`${s.vehicle_id}|${s.day}`);
  }
  for (const r of elsewhere)
    for (const s of (r.data ?? []) as { driver_id: string; day: string }[]) busyDrivers.add(`${s.driver_id}|${s.day}`);
  const saidNo = new Set(((availRes.data ?? []) as { driver_id: string; day: string }[]).map((a) => `${a.driver_id}|${a.day}`));
  const onLeave = new Set(((leaveRes.data ?? []) as { id: string }[]).map((d) => d.id));
  const vans = (vansRes.data ?? []) as { vehicle_id: string; driver_id: string; starts_on: string; ends_on: string | null }[];
  const vanOn = (driverId: string, day: string) =>
    vans.filter((a) => a.driver_id === driverId && a.starts_on <= day && (!a.ends_on || a.ends_on >= day)).at(-1)?.vehicle_id;

  const days: Record<string, unknown>[] = [];
  const rows: Record<string, unknown>[] = [];
  const result: CopyDayResult = { added: 0, alreadyPlanned: 0, unavailable: 0, replaced: replacing.length };
  const source = (sourceRes.data ?? []) as {
    depot_id: string;
    driver_id: string;
    route: string | null;
    vehicle_id: string | null;
    starts_at: string | null;
    ends_at: string | null;
    note: string | null;
  }[];
  for (const day of targets) {
    for (const depotId of depotIds) {
      const times = changed.get(depotId) ?? standard.get(depotId);
      days.push({
        depot_id: depotId,
        day,
        needed: times?.needed ?? 0,
        starts_at: times?.starts_at ?? null,
        ends_at: times?.ends_at ?? null,
        note: changed.get(depotId)?.note ?? null,
      });
    }
    for (const s of withDrivers ? source : []) {
      const key = `${s.driver_id}|${day}`;
      if (busyDrivers.has(key)) {
        result.alreadyPlanned++;
        continue;
      }
      if (onLeave.has(s.driver_id) || saidNo.has(key)) {
        result.unavailable++;
        continue;
      }
      const wanted = withVans ? (vanOn(s.driver_id, day) ?? s.vehicle_id) : null;
      const vehicleId = wanted && !busyVans.has(`${wanted}|${day}`) ? wanted : null;
      rows.push({ ...s, day, vehicle_id: vehicleId, route: withRoutes ? s.route : null });
      if (vehicleId) busyVans.add(`${vehicleId}|${day}`);
      result.added++;
    }
  }

  if (replacing.length) {
    // As removing one by one: cancelled in a published week (drivers saw it), else deleted.
    const weeks = [...new Set(replacing.map((r) => mondayOf(r.day)))];
    const { data: pub, error: pubError } = await supabase.from("plan_weeks").select("week_start, published_at").in("week_start", weeks);
    if (pubError) return { ok: false, error: t.errors.save(pubError.message) };
    const published = new Set(
      ((pub ?? []) as { week_start: string; published_at: string | null }[]).filter((w) => w.published_at).map((w) => w.week_start),
    );
    const cancel = replacing.filter((r) => published.has(mondayOf(r.day))).map((r) => r.id);
    const drop = replacing.filter((r) => !published.has(mondayOf(r.day))).map((r) => r.id);
    if (cancel.length) {
      const { error } = await supabase.from("plan_shifts").update({ status: "cancelled" }).in("id", cancel).eq("status", "planned");
      if (error) return { ok: false, error: t.errors.save(error.message) };
    }
    if (drop.length) {
      const { error } = await supabase.from("plan_shifts").delete().in("id", drop).eq("status", "planned");
      if (error) return { ok: false, error: t.errors.save(error.message) };
    }
  }
  if (withDays) {
    const { error: dayError } = await supabase.from("roster_days").upsert(days, { onConflict: "depot_id,day" });
    if (dayError) return { ok: false, error: t.errors.save(dayError.message) };
  }
  if (rows.length) {
    const { error } = await supabase.from("plan_shifts").insert(rows);
    if (error) return { ok: false, error: shiftError(error, t) };
  }
  refresh();
  return { ok: true, ...result };
}

// ── Days and the standard week ────────────────────────────────────────────

/** Changes one day of a depot: drivers needed, times and a note. */
export async function setDay(
  depotId: string,
  day: string,
  input: { needed: number; startsAt: string | null; endsAt: string | null; note: string | null },
): Promise<ActionResult> {
  const { supabase, user, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  if (!isDepot(depotId)) return { ok: false, error: t.errors.unknownDepot };
  if (!mayPlan(user, depotId, 2)) return { ok: false, error: t.errors.depotNotAllowed };
  if (!isDay(day)) return { ok: false, error: t.errors.invalidDay };
  if (!Number.isInteger(input?.needed) || input.needed < 0 || input.needed > 500) return { ok: false, error: t.errors.invalidNeeded };
  const startsAt = time(input.startsAt);
  const endsAt = time(input.endsAt);
  if (startsAt === undefined || endsAt === undefined) return { ok: false, error: t.errors.invalidTime };
  const { error } = await supabase
    .from("roster_days")
    .upsert(
      { depot_id: depotId, day, needed: input.needed, starts_at: startsAt, ends_at: endsAt, note: text(input.note, 500) },
      { onConflict: "depot_id,day" },
    );
  if (error) return { ok: false, error: t.errors.save(error.message) };
  refresh();
  return { ok: true };
}

/** Puts a day back to the depot's standard week. */
export async function resetDay(depotId: string, day: string): Promise<ActionResult> {
  const { supabase, user, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  if (!isDepot(depotId)) return { ok: false, error: t.errors.unknownDepot };
  if (!mayPlan(user, depotId, 2)) return { ok: false, error: t.errors.depotNotAllowed };
  if (!isDay(day)) return { ok: false, error: t.errors.invalidDay };
  const { error } = await supabase.from("roster_days").delete().eq("depot_id", depotId).eq("day", day);
  if (error) return { ok: false, error: t.errors.save(error.message) };
  refresh();
  return { ok: true };
}

export type StandardRow = { depotId: string; weekday: number; needed: number; startsAt: string | null; endsAt: string | null };

/** Saves the standard week of one or more depots. */
export async function saveStandardWeek(rows: StandardRow[]): Promise<ActionResult> {
  const { supabase, user, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 7 * 200) return { ok: false, error: t.errors.invalidNeeded };
  const clean = [];
  for (const r of rows) {
    if (!isDepot(r?.depotId)) return { ok: false, error: t.errors.unknownDepot };
    if (!mayPlan(user, r.depotId, 2)) return { ok: false, error: t.errors.depotNotAllowed };
    if (!Number.isInteger(r.weekday) || r.weekday < 1 || r.weekday > 7) return { ok: false, error: t.errors.invalidDay };
    if (!Number.isInteger(r.needed) || r.needed < 0 || r.needed > 500) return { ok: false, error: t.errors.invalidNeeded };
    const startsAt = time(r.startsAt);
    const endsAt = time(r.endsAt);
    if (startsAt === undefined || endsAt === undefined) return { ok: false, error: t.errors.invalidTime };
    clean.push({ depot_id: r.depotId, weekday: r.weekday, needed: r.needed, starts_at: startsAt, ends_at: endsAt });
  }
  const { error } = await supabase.from("depot_week").upsert(clean, { onConflict: "depot_id,weekday" });
  if (error) return { ok: false, error: t.errors.save(error.message) };
  refresh();
  return { ok: true };
}

// ── Publishing ────────────────────────────────────────────────────────────

/** Shows the week on the drivers' links (again, with the latest changes). */
export async function publishWeek(monday: string): Promise<ActionResult> {
  const { supabase, user, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  if (planningLimit(user)) return { ok: false, error: t.errors.publishNotAllowed };
  if (!isMonday(monday)) return { ok: false, error: t.errors.invalidDay };
  const { error } = await supabase
    .from("plan_weeks")
    .upsert({ week_start: monday, published_at: new Date().toISOString(), published_by: user.name }, { onConflict: "week_start" });
  if (error) return { ok: false, error: t.errors.save(error.message) };
  refresh();
  return { ok: true };
}

// ── Availability ──────────────────────────────────────────────────────────

/** The office enters a driver's answer for a day (true/false), or clears it (null). */
export async function setAvailability(driverId: string, day: string, available: boolean | null): Promise<ActionResult> {
  const { supabase, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  if (!isId(driverId)) return { ok: false, error: t.errors.unknownDriver };
  if (!isDay(day)) return { ok: false, error: t.errors.invalidDay };
  if (available !== null && typeof available !== "boolean") return { ok: false, error: t.errors.invalidDay };
  const { error } =
    available === null
      ? await supabase.from("driver_availability").delete().eq("driver_id", driverId).eq("day", day)
      : await supabase
          .from("driver_availability")
          .upsert({ driver_id: driverId, day, available, source: "Office" }, { onConflict: "driver_id,day" });
  if (error) return { ok: false, error: t.errors.save(error.message) };
  refresh();
  return { ok: true };
}

/**
 * Makes this week's availability links for the given drivers (those without
 * one). Returns how many were made.
 */
export async function createLinks(monday: string, driverIds: string[]): Promise<ActionResult<{ made: number }>> {
  const { supabase, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  if (!isMonday(monday)) return { ok: false, error: t.errors.invalidDay };
  if (!Array.isArray(driverIds) || driverIds.length > 2000 || !driverIds.every(isId)) return { ok: false, error: t.errors.unknownDriver };
  if (driverIds.length === 0) return { ok: true, made: 0 };
  const { data, error } = await supabase
    .from("availability_links")
    .upsert(
      driverIds.map((id) => ({ driver_id: id, week_start: monday })),
      { onConflict: "driver_id,week_start", ignoreDuplicates: true },
    )
    .select("id");
  if (error) return { ok: false, error: t.errors.save(error.message) };
  refresh();
  return { ok: true, made: data?.length ?? 0 };
}

/** Replaces a driver's link for the week: the old one stops working. */
export async function renewLink(driverId: string, monday: string): Promise<ActionResult<{ token: string }>> {
  const { supabase, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  if (!isId(driverId)) return { ok: false, error: t.errors.unknownDriver };
  if (!isMonday(monday)) return { ok: false, error: t.errors.invalidDay };
  const del = await supabase.from("availability_links").delete().eq("driver_id", driverId).eq("week_start", monday);
  if (del.error) return { ok: false, error: t.errors.save(del.error.message) };
  const { data, error } = await supabase
    .from("availability_links")
    .insert({ driver_id: driverId, week_start: monday })
    .select("token")
    .single();
  if (error) return { ok: false, error: t.errors.save(error.message) };
  refresh();
  return { ok: true, token: (data as { token: string }).token };
}

// ── SMS ───────────────────────────────────────────────────────────────────

export type TextKind = "ask" | "schedule";
export type TextCount = { count: number; noPhone: number; configured: boolean };
export type TextResult = { sent: number; failed: number; noPhone: number };

/**
 * Texts drivers their link through the send-links Edge Function (Twilio):
 * "ask" for availability, "schedule" once the week is published. Without
 * driver ids it texts everyone the kind is for. dryRun only counts.
 */
export async function textDrivers(
  monday: string,
  kind: TextKind,
  driverIds: string[] | null,
  dryRun: boolean,
): Promise<ActionResult<{ result: TextCount | TextResult }>> {
  const { supabase, user, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  if (!isMonday(monday) || (kind !== "ask" && kind !== "schedule")) return { ok: false, error: t.errors.invalidDay };
  if (driverIds !== null && (!Array.isArray(driverIds) || driverIds.length > 400 || !driverIds.every(isId)))
    return { ok: false, error: t.errors.unknownDriver };

  // Someone who plans some depots only asks their own drivers: those placed there
  // this week and not texted yet. (The schedule already only reaches shifts they can see.)
  const limit = planningLimit(user);
  if (limit && kind === "ask" && driverIds === null) {
    const sunday = addDays(monday, 6);
    const [placedRes, sentRes] = await Promise.all([
      supabase
        .from("placements")
        .select("driver_id")
        .in("depot_id", limit)
        .lte("starts_on", sunday)
        .or(`ends_on.is.null,ends_on.gte.${monday}`),
      supabase.from("availability_links").select("driver_id").eq("week_start", monday).not("sent_at", "is", null),
    ]);
    if (placedRes.error || sentRes.error) return { ok: false, error: t.unreachable };
    const sent = new Set(((sentRes.data ?? []) as { driver_id: string }[]).map((r) => r.driver_id));
    driverIds = [...new Set(((placedRes.data ?? []) as { driver_id: string }[]).map((r) => r.driver_id))]
      .filter((id) => !sent.has(id))
      .slice(0, 400);
  }

  const { data, error } = await supabase.functions.invoke("send-links", {
    body: { weekStart: monday, kind, driverIds: driverIds ?? undefined, dryRun },
  });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response;
      const body = (await res.json().catch(() => null)) as { error?: unknown; code?: unknown } | null;
      if (body?.code === "setup") return { ok: false, error: t.sms.notSetUp };
      if (body?.code === "unpublished") return { ok: false, error: t.sms.unpublished };
      if (body?.code === "denied" || res.status === 403) return { ok: false, error: t.errors.notAllowed };
      if (res.status === 401) return { ok: false, error: t.sms.session };
      if (res.status === 404) return { ok: false, error: t.sms.notDeployed };
      if (typeof body?.error === "string") return { ok: false, error: body.error };
    }
    return { ok: false, error: t.unreachable };
  }
  const d = data as { count?: number; noPhone?: number; configured?: boolean; sent?: number; failed?: unknown[] };
  if (dryRun) return { ok: true, result: { count: d.count ?? 0, noPhone: d.noPhone ?? 0, configured: Boolean(d.configured) } };
  refresh();
  return { ok: true, result: { sent: d.sent ?? 0, failed: Array.isArray(d.failed) ? d.failed.length : 0, noPhone: d.noPhone ?? 0 } };
}
