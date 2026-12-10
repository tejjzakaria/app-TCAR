"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { FunctionsHttpError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { may, mayPlan, planningLimit } from "@/lib/access";
import { addDays, mondayOf, todayIso } from "@/lib/dates";
import type { Permissions } from "@/lib/access";
import type { Messages } from "@/lib/i18n/messages";
import { getT } from "@/lib/i18n/server";
import { isoWeekday } from "@/lib/planning/coverage";
import { requireUser } from "@/lib/supabase/server";
import { joinRoutes, MAX_COPY_BLOCK, MAX_COPY_DAYS, MAX_COPY_WEEKS, splitRoutes, workedHours } from "./plan";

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
 * after, it is cancelled: drivers and team leaders no longer see it, and the
 * driver gets no message (migration 20261209200000). Not once the driver has
 * clocked in: the hours are corrected in Confirm hours (the database refuses too).
 */
export async function removeShift(id: string): Promise<ActionResult> {
  const { supabase, t, denied } = await editor();
  if (denied) return { ok: false, error: denied };
  if (!isId(id)) return { ok: false, error: t.errors.gone };
  const { data: row, error: readError } = await supabase
    .from("plan_shifts")
    .select("day, status, clock:shift_clocks(clock_in_at)")
    .eq("id", id)
    .maybeSingle();
  if (readError) return { ok: false, error: t.errors.save(readError.message) };
  if (!row || (row as { status: string }).status === "cancelled") return { ok: false, error: t.errors.gone };
  if ((row as { status: string }).status !== "planned") return { ok: false, error: t.errors.settled };
  const clock = (row as { clock: unknown }).clock;
  if (Array.isArray(clock) ? clock.length > 0 : clock != null) return { ok: false, error: t.errors.clocked };
  const { data: week } = await supabase
    .from("plan_weeks")
    .select("published_at")
    .eq("week_start", mondayOf((row as { day: string }).day))
    .maybeSingle();
  const published = Boolean((week as { published_at: string | null } | null)?.published_at);
  const { error } = published
    ? await supabase.from("plan_shifts").update({ status: "cancelled" }).eq("id", id)
    : await supabase.from("plan_shifts").delete().eq("id", id);
  if (error?.details === "clocked") return { ok: false, error: t.errors.clocked };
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

export type CopyDayResult = {
  added: number;
  /** Not copied: the driver already has this very shift that day (same depot, route and times). */
  duplicate: number;
  /** Copied as another shift of the day: the driver was already planned that day. */
  extra: number;
  /** Of those, the times overlap the driver's other shift (or are not known). */
  overlap: number;
  /** Not copied: on leave, off sick or said no. */
  unavailable: number;
  replaced: number;
  /** Copied without their van: someone else drives it that day. */
  noVan: number;
};

/** What a copy does to one week it goes to. */
export type CopyWeekCount = CopyDayResult & {
  monday: string;
  /** Drivers see a published week on their links and in the app. */
  published: boolean;
  /** Days of this week copied to. */
  days: number;
};

/** One week copied from: drivers needed and drivers planned at the depots copied. */
export type CopySourceCount = { monday: string; needed: number; planned: number };

export type CopyPlanResult = CopyDayResult & { weeks: CopyWeekCount[]; sources: CopySourceCount[] };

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

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];
/** One day copied onto another. Each target day has one source day. */
type CopyPair = { from: string; to: string };

const INSERT_CHUNK = 500;

/** "08:30:00" → "08:30"; null when empty or not a time. */
const hhmm = (v: string | null) => (v && /^([01]\d|2[0-3]):[0-5]\d/.test(v) ? v.slice(0, 5) : null);
const minutesOf = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));

/**
 * The copy behind Copy a day and Copy weeks: each pair copies a day of the
 * depots onto another day. Drivers needed, times and note go along, and the
 * drivers planned with their route, van and times (a driver with several
 * shifts on the copied day gets them all). Left out: drivers on leave (marked
 * so, or an approved leave request), off sick or who said no, as the team
 * leader's voorman_shift_save keeps; and a shift the driver already has that
 * day (same depot, route and times), so copying twice adds nothing. A driver
 * already planned that day otherwise gets the copied shift as another one:
 * counted as `extra`, and as `overlap` when the times overlap (unknown times
 * count as overlapping, as on the board). A driver takes the van they have on
 * the new day, else the copied one, unless someone else drives it then.
 * `replace` first takes off the drivers planned at those depots (not worked or
 * clocked in): cancelled in a published week, deleted in a draft one.
 * `dryRun` only counts.
 */
async function copyPlan(
  supabase: Supabase,
  t: Messages<"planning">,
  limit: string[] | null,
  pairs: CopyPair[],
  depotIds: string[],
  options: CopyOptions,
  dryRun: boolean,
): Promise<ActionResult<CopyPlanResult>> {
  const withDays = options.days !== false;
  const withDrivers = options.drivers !== false;
  const withVans = options.vans !== false;
  const withRoutes = options.routes !== false;
  const replace = withDrivers && options.replace === true;
  const targets = pairs.map((p) => p.to);
  const sources = [...new Set(pairs.map((p) => p.from))];
  const first = targets.reduce((a, b) => (a < b ? a : b));
  const last = targets.reduce((a, b) => (a > b ? a : b));
  const mondays = [...new Set(targets.map(mondayOf))].sort();
  const today = todayIso();

  const [standardRes, sourceDayRes, targetDayRes, sourceRes, targetRes, availRes, vansRes, leaveRes, requestRes, sickRes, weeksRes, ...elsewhere] =
    await Promise.all([
      // Every depot's standard week: the times of shifts already planned elsewhere too.
      supabase.from("depot_week").select("depot_id, weekday, needed, starts_at, ends_at"),
      supabase.from("roster_days").select("depot_id, day, needed, starts_at, ends_at, note").in("depot_id", depotIds).in("day", sources),
      supabase.from("roster_days").select("depot_id, day, needed, starts_at, ends_at").in("day", targets),
      supabase
        .from("plan_shifts")
        .select("day, depot_id, driver_id, route, vehicle_id, starts_at, ends_at, note")
        .in("depot_id", depotIds)
        .in("day", sources)
        .neq("status", "cancelled")
        .order("created_at"),
      supabase
        .from("plan_shifts")
        .select("id, day, depot_id, driver_id, route, vehicle_id, starts_at, ends_at, status, clock:shift_clocks(clock_in_at)")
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
      supabase
        .from("leave_requests")
        .select("driver_id, starts_on, ends_on")
        .eq("status", "approved")
        .lte("starts_on", last)
        .gte("ends_on", first),
      supabase.from("sick_reports").select("driver_id, starts_on, back_on").is("withdrawn_at", null).lte("starts_on", last),
      supabase.from("plan_weeks").select("week_start, published_at").in("week_start", mondays),
      // Drivers planned at depots this person cannot see: another shift that day, times unknown.
      ...(limit ? mondays.map((m) => supabase.rpc("planning_busy_elsewhere", { week_start: m })) : []),
    ]);
  for (const r of [standardRes, sourceDayRes, targetDayRes, sourceRes, targetRes, availRes, vansRes, leaveRes, requestRes, sickRes, weeksRes, ...elsewhere])
    if (r.error) return { ok: false, error: t.errors.save(r.error.message) };

  type Times = { depot_id: string; needed: number; starts_at: string | null; ends_at: string | null; note?: string | null };
  const standard = new Map(((standardRes.data ?? []) as (Times & { weekday: number })[]).map((r) => [`${r.depot_id}|${r.weekday}`, r]));
  const changed = new Map(((sourceDayRes.data ?? []) as (Times & { day: string })[]).map((r) => [`${r.depot_id}|${r.day}`, r]));
  const timesOf = (depotId: string, day: string) => changed.get(`${depotId}|${day}`) ?? standard.get(`${depotId}|${isoWeekday(day)}`);
  const targetChanged = new Map(((targetDayRes.data ?? []) as (Times & { day: string })[]).map((r) => [`${r.depot_id}|${r.day}`, r]));
  const fromOf = new Map(pairs.map((p) => [p.to, p.from]));
  const copiedTo = new Set(depotIds);
  /** A depot's times on a day copied to, as they will be after the copy. */
  const dayTimes = (depotId: string, day: string) =>
    withDays && copiedTo.has(depotId)
      ? timesOf(depotId, fromOf.get(day)!)
      : (targetChanged.get(`${depotId}|${day}`) ?? standard.get(`${depotId}|${isoWeekday(day)}`));
  /** A shift's planned times (its own, else the depot's that day) in minutes; null when not known. As on the board. */
  const spanOf = (depotId: string, day: string, start: string | null, end: string | null) => {
    const times = dayTimes(depotId, day);
    const a = hhmm(start) ?? hhmm(times?.starts_at ?? null);
    const b = hhmm(end) ?? hhmm(times?.ends_at ?? null);
    if (!a || !b) return null;
    const from = minutesOf(a);
    const to = minutesOf(b);
    // An end at or before the start is the next morning.
    return { from, to: to <= from ? to + 24 * 60 : to };
  };
  type TargetRow = {
    id: string;
    day: string;
    depot_id: string;
    driver_id: string;
    route: string | null;
    vehicle_id: string | null;
    starts_at: string | null;
    ends_at: string | null;
    status: string;
    clock: unknown[] | Record<string, unknown> | null;
  };
  const clocked = (r: TargetRow) => (Array.isArray(r.clock) ? r.clock.length > 0 : r.clock !== null);
  // Replacing: the drivers planned at these depots on those days go, unless already worked or clocked in.
  const replacing = replace
    ? ((targetRes.data ?? []) as TargetRow[]).filter((r) => copiedTo.has(r.depot_id) && r.status === "planned" && !clocked(r))
    : [];
  const gone = new Set(replacing.map((r) => r.id));
  // Each driver's shifts on the new days before this copy ("driver|day"). Shifts
  // this copy adds do not count: a driver's second shift of the copied day goes along too.
  const before = new Map<string, TargetRow[]>();
  // Who drives each van on a day ("van|day" → driver): a driver's own other shift may share it.
  const busyVans = new Map<string, string>();
  for (const s of (targetRes.data ?? []) as TargetRow[]) {
    if (gone.has(s.id)) continue;
    const key = `${s.driver_id}|${s.day}`;
    before.set(key, [...(before.get(key) ?? []), s]);
    if (s.vehicle_id) busyVans.set(`${s.vehicle_id}|${s.day}`, s.driver_id);
  }
  const hidden = new Set<string>();
  for (const r of elsewhere) for (const s of (r.data ?? []) as { driver_id: string; day: string }[]) hidden.add(`${s.driver_id}|${s.day}`);
  const saidNo = new Set(((availRes.data ?? []) as { driver_id: string; day: string }[]).map((a) => `${a.driver_id}|${a.day}`));
  const onLeave = new Set(((leaveRes.data ?? []) as { id: string }[]).map((d) => d.id));
  const requests = (requestRes.data ?? []) as { driver_id: string; starts_on: string; ends_on: string }[];
  // An open sick report counts until tomorrow (as driver_busy_reason): the driver may be back by then.
  const sick = ((sickRes.data ?? []) as { driver_id: string; starts_on: string; back_on: string | null }[]).map((s) => ({
    driver_id: s.driver_id,
    from: s.starts_on,
    until: s.back_on ?? [addDays(s.starts_on, 1), addDays(today, 1)].reduce((a, b) => (a > b ? a : b)),
  }));
  const away = (driverId: string, day: string) =>
    onLeave.has(driverId) ||
    saidNo.has(`${driverId}|${day}`) ||
    requests.some((r) => r.driver_id === driverId && r.starts_on <= day && r.ends_on >= day) ||
    sick.some((s) => s.driver_id === driverId && s.from <= day && day < s.until);
  const published = new Set(
    ((weeksRes.data ?? []) as { week_start: string; published_at: string | null }[]).filter((w) => w.published_at).map((w) => w.week_start),
  );
  const vans = (vansRes.data ?? []) as { vehicle_id: string; driver_id: string; starts_on: string; ends_on: string | null }[];
  const vanOn = (driverId: string, day: string) =>
    vans.filter((a) => a.driver_id === driverId && a.starts_on <= day && (!a.ends_on || a.ends_on >= day)).at(-1)?.vehicle_id;

  type SourceRow = {
    day: string;
    depot_id: string;
    driver_id: string;
    route: string | null;
    vehicle_id: string | null;
    starts_at: string | null;
    ends_at: string | null;
    note: string | null;
  };
  const sourceOn = new Map<string, SourceRow[]>();
  for (const s of (sourceRes.data ?? []) as SourceRow[]) sourceOn.set(s.day, [...(sourceOn.get(s.day) ?? []), s]);

  const zero = (): CopyDayResult => ({ added: 0, duplicate: 0, extra: 0, overlap: 0, unavailable: 0, replaced: 0, noVan: 0 });
  const perWeek = new Map(mondays.map((m) => [m, { ...zero(), monday: m, published: published.has(m), days: 0 }]));
  for (const r of replacing) perWeek.get(mondayOf(r.day))!.replaced++;
  const days: Record<string, unknown>[] = [];
  const rows: Record<string, unknown>[] = [];
  for (const { from, to: day } of pairs) {
    const week = perWeek.get(mondayOf(day))!;
    week.days++;
    for (const depotId of depotIds) {
      const times = timesOf(depotId, from);
      days.push({
        depot_id: depotId,
        day,
        needed: times?.needed ?? 0,
        starts_at: times?.starts_at ?? null,
        ends_at: times?.ends_at ?? null,
        note: changed.get(`${depotId}|${from}`)?.note ?? null,
      });
    }
    for (const s of withDrivers ? (sourceOn.get(from) ?? []) : []) {
      const key = `${s.driver_id}|${day}`;
      if (away(s.driver_id, day)) {
        week.unavailable++;
        continue;
      }
      const route = withRoutes ? s.route : null;
      const mine = before.get(key) ?? [];
      const same = (x: TargetRow) =>
        x.depot_id === s.depot_id && x.route === route && hhmm(x.starts_at) === hhmm(s.starts_at) && hhmm(x.ends_at) === hhmm(s.ends_at);
      if (mine.some(same)) {
        week.duplicate++;
        continue;
      }
      if (mine.length > 0 || hidden.has(key)) {
        week.extra++;
        const me = spanOf(s.depot_id, day, s.starts_at, s.ends_at);
        const clash = (x: TargetRow) => {
          const other = spanOf(x.depot_id, day, x.starts_at, x.ends_at);
          return !me || !other || (me.from < other.to && other.from < me.to);
        };
        if (hidden.has(key) || mine.some(clash)) week.overlap++;
      }
      const wanted = withVans ? (vanOn(s.driver_id, day) ?? s.vehicle_id) : null;
      const vanDriver = wanted ? busyVans.get(`${wanted}|${day}`) : undefined;
      const vehicleId = wanted && (vanDriver === undefined || vanDriver === s.driver_id) ? wanted : null;
      if (wanted && !vehicleId) week.noVan++;
      rows.push({
        day,
        depot_id: s.depot_id,
        driver_id: s.driver_id,
        route,
        vehicle_id: vehicleId,
        starts_at: s.starts_at,
        ends_at: s.ends_at,
        note: s.note,
      });
      if (vehicleId) busyVans.set(`${vehicleId}|${day}`, s.driver_id);
      week.added++;
    }
  }

  const weeks = [...perWeek.values()];
  const total = zero();
  for (const w of weeks) for (const k of Object.keys(total) as (keyof CopyDayResult)[]) total[k] += w[k];
  const bySource = new Map<string, CopySourceCount>();
  for (const day of sources) {
    const m = mondayOf(day);
    const c = bySource.get(m) ?? { monday: m, needed: 0, planned: 0 };
    for (const depotId of depotIds) c.needed += timesOf(depotId, day)?.needed ?? 0;
    c.planned += sourceOn.get(day)?.length ?? 0;
    bySource.set(m, c);
  }
  const result: CopyPlanResult = { ...total, weeks, sources: [...bySource.values()].sort((a, b) => a.monday.localeCompare(b.monday)) };
  if (dryRun) return { ok: true, ...result };

  if (replacing.length) {
    // As removing one by one: cancelled in a published week (drivers saw it), else deleted.
    const cancel = replacing.filter((r) => published.has(mondayOf(r.day))).map((r) => r.id);
    const drop = replacing.filter((r) => !published.has(mondayOf(r.day))).map((r) => r.id);
    for (let i = 0; i < cancel.length; i += INSERT_CHUNK) {
      const ids = cancel.slice(i, i + INSERT_CHUNK);
      const { error } = await supabase.from("plan_shifts").update({ status: "cancelled" }).in("id", ids).eq("status", "planned");
      if (error) return { ok: false, error: t.errors.save(error.message) };
    }
    for (let i = 0; i < drop.length; i += INSERT_CHUNK) {
      const ids = drop.slice(i, i + INSERT_CHUNK);
      const { error } = await supabase.from("plan_shifts").delete().in("id", ids).eq("status", "planned");
      if (error) return { ok: false, error: t.errors.save(error.message) };
    }
  }
  if (withDays) {
    for (let i = 0; i < days.length; i += INSERT_CHUNK) {
      const { error } = await supabase.from("roster_days").upsert(days.slice(i, i + INSERT_CHUNK), { onConflict: "depot_id,day" });
      if (error) return { ok: false, error: t.errors.save(error.message) };
    }
  }
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    const { error } = await supabase.from("plan_shifts").insert(rows.slice(i, i + INSERT_CHUNK));
    if (error) return { ok: false, error: shiftError(error, t) };
  }
  refresh();
  return { ok: true, ...result };
}

/** The depots of a copy, each one this person plans, or the error to show. */
function copyDepots(depotIds: unknown, user: Permissions, t: Messages<"planning">) {
  if (!Array.isArray(depotIds) || depotIds.length === 0 || depotIds.length > 200 || !depotIds.every(isDepot))
    return { error: t.errors.unknownDepot };
  if (!depotIds.every((d) => mayPlan(user, d, 2))) return { error: t.errors.depotNotAllowed };
  return { ids: depotIds as string[] };
}

async function dayCopy(from: string, to: string[], depotIds: string[], options: CopyOptions, dryRun: boolean) {
  const { supabase, user, t, denied } = await editor();
  if (denied) return { ok: false as const, error: denied };
  if (options?.days === false && options?.drivers === false) return { ok: false as const, error: t.copy.pickWhat };
  if (!isDay(from)) return { ok: false as const, error: t.errors.invalidDay };
  const depots = copyDepots(depotIds, user, t);
  if (!depots.ids) return { ok: false as const, error: depots.error };
  const targets = [...new Set(Array.isArray(to) ? to : [])];
  if (targets.length > MAX_COPY_DAYS) return { ok: false as const, error: t.copy.tooMany(MAX_COPY_DAYS) };
  if (targets.length === 0 || !targets.every((d) => isDay(d) && d !== from)) return { ok: false as const, error: t.copy.pick };
  const pairs = targets.sort().map((day) => ({ from, to: day }));
  return copyPlan(supabase, t, planningLimit(user), pairs, depots.ids, options ?? {}, dryRun);
}

/** What copying a day would do, week by week, without saving anything. */
export async function previewCopyDay(
  from: string,
  to: string[],
  depotIds: string[],
  options: CopyOptions = {},
): Promise<ActionResult<CopyPlanResult>> {
  return dayCopy(from, to, depotIds, options, true);
}

/**
 * Copies a day of one or more depots to other days (past days too), up to
 * MAX_COPY_DAYS of them; see copyPlan for what goes along and who is left out.
 */
export async function copyDay(
  from: string,
  to: string[],
  depotIds: string[],
  options: CopyOptions = {},
): Promise<ActionResult<CopyPlanResult>> {
  return dayCopy(from, to, depotIds, options, false);
}

/**
 * A week copy: `span` weeks from the Monday `from` (the block), pasted
 * `repeats` times one after another from the Monday `to`. The weeks copied
 * to may not overlap the block.
 */
export type CopyWeeksInput = { from: string; span: number; to: string; repeats: number };

function weekPairs(input: CopyWeeksInput, t: Messages<"planning">): { pairs: CopyPair[] } | { error: string } {
  const { from, span, to, repeats } = input ?? {};
  if (!isMonday(from) || !isMonday(to)) return { error: t.errors.invalidDay };
  if (!Number.isInteger(span) || span < 1 || span > MAX_COPY_BLOCK) return { error: t.copy.badBlock(MAX_COPY_BLOCK) };
  if (!Number.isInteger(repeats) || repeats < 1 || span * repeats > MAX_COPY_WEEKS) return { error: t.copy.tooManyWeeks(MAX_COPY_WEEKS) };
  const blockEnd = addDays(from, 7 * span);
  const targetEnd = addDays(to, 7 * span * repeats);
  if (to < blockEnd && from < targetEnd) return { error: t.copy.overlap };
  const pairs: CopyPair[] = [];
  for (let r = 0; r < repeats; r++)
    for (let d = 0; d < 7 * span; d++) pairs.push({ from: addDays(from, d), to: addDays(to, 7 * span * r + d) });
  return { pairs };
}

async function weeksCopy(input: CopyWeeksInput, depotIds: string[], options: CopyOptions, dryRun: boolean) {
  const { supabase, user, t, denied } = await editor();
  if (denied) return { ok: false as const, error: denied };
  if (options?.days === false && options?.drivers === false) return { ok: false as const, error: t.copy.pickWhat };
  const depots = copyDepots(depotIds, user, t);
  if (!depots.ids) return { ok: false as const, error: depots.error };
  const w = weekPairs(input, t);
  if ("error" in w) return { ok: false as const, error: w.error };
  return copyPlan(supabase, t, planningLimit(user), w.pairs, depots.ids, options ?? {}, dryRun);
}

/** What a week copy would do, week by week, without saving anything. */
export async function previewCopyWeeks(
  input: CopyWeeksInput,
  depotIds: string[],
  options: CopyOptions = {},
): Promise<ActionResult<CopyPlanResult>> {
  return weeksCopy(input, depotIds, options, true);
}

/** Copies a week, or a block of up to four weeks, onto the weeks after `to`. */
export async function copyWeeks(input: CopyWeeksInput, depotIds: string[], options: CopyOptions = {}): Promise<ActionResult<CopyPlanResult>> {
  return weeksCopy(input, depotIds, options, false);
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
