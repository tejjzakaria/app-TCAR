"use server";

/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { addDays, todayIso } from "@/lib/dates";
import { RdwFormatError, readRdwExport, toUpdate } from "@/lib/fleet/rdw";
import { getFormat, getT } from "@/lib/i18n/server";
import { requireAccess } from "@/lib/supabase/server";
import { PHOTO_KINDS } from "@/lib/van-check";

export type CheckPhoto = { kind: string; url: string | null; takenAt: string | null };

/**
 * Short-lived links to a van check's photos, for the Fleet page. Row Level
 * Security decides: only people with Fleet access can read the check and open
 * its files.
 */
export async function vanCheckPhotos(checkId: string): Promise<{ ok: true; photos: CheckPhoto[] } | { ok: false }> {
  const { supabase, allowed } = await requireAccess("fleet", 1);
  if (!allowed || typeof checkId !== "string" || !/^[0-9a-f-]{36}$/i.test(checkId)) return { ok: false };

  const { data, error } = await supabase.from("van_checks").select("photos").eq("id", checkId).maybeSingle();
  if (error || !data) return { ok: false };
  const photos = (data.photos ?? {}) as Record<string, { path: string; taken_at: string }>;
  const paths = PHOTO_KINDS.map((k) => photos[k]?.path).filter((p): p is string => Boolean(p));
  const signed = paths.length ? await supabase.storage.from("van-checks").createSignedUrls(paths, 600) : { data: [], error: null };
  if (signed.error) return { ok: false };
  const urlOf = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));

  return {
    ok: true,
    photos: PHOTO_KINDS.map((k) => ({
      kind: k,
      url: photos[k] ? (urlOf.get(photos[k].path) ?? null) : null,
      takenAt: photos[k]?.taken_at ?? null,
    })),
  };
}

/**
 * Marks a van check's damage or wrong-van report as handled (or not, to undo).
 * Fleet "Edit" only; the database lets them change just these two columns.
 */
export async function markVanCheckHandled(checkId: string, handled = true): Promise<{ ok: boolean }> {
  const { supabase, user, allowed } = await requireAccess("fleet", 2);
  if (!allowed || typeof checkId !== "string" || !/^[0-9a-f-]{36}$/i.test(checkId)) return { ok: false };
  const { data, error } = await supabase
    .from("van_checks")
    .update(handled ? { handled_at: new Date().toISOString(), handled_by: user.email } : { handled_at: null, handled_by: null })
    .eq("id", checkId)
    .select("id");
  if (error || !data?.length) return { ok: false };
  revalidatePath("/fleet");
  return { ok: true };
}

/** Short-lived links to an incident's photos (a team leader's report), for the Fleet page. */
export async function incidentPhotos(incidentId: string): Promise<{ ok: true; urls: string[] } | { ok: false }> {
  const { supabase, allowed } = await requireAccess("fleet", 1);
  if (!allowed || typeof incidentId !== "string" || !/^[0-9a-f-]{36}$/i.test(incidentId)) return { ok: false };
  const { data, error } = await supabase.from("incidents").select("photos").eq("id", incidentId).maybeSingle();
  if (error || !data) return { ok: false };
  const paths = (data.photos ?? []) as string[];
  if (paths.length === 0) return { ok: true, urls: [] };
  const signed = await supabase.storage.from("incidents").createSignedUrls(paths, 600);
  if (signed.error) return { ok: false };
  return { ok: true, urls: (signed.data ?? []).map((x) => x.signedUrl).filter((u): u is string => Boolean(u)) };
}

/** Marks an incident handled (or open again, to undo). Fleet "Edit" only; the database lets them change just these columns. */
export async function markIncidentHandled(incidentId: string, handled = true): Promise<{ ok: boolean }> {
  const { supabase, user, allowed } = await requireAccess("fleet", 2);
  if (!allowed || typeof incidentId !== "string" || !/^[0-9a-f-]{36}$/i.test(incidentId)) return { ok: false };
  const { data, error } = await supabase
    .from("incidents")
    .update(handled ? { status: "handled", handled_at: new Date().toISOString(), handled_by: user.email } : { status: "open", handled_at: null, handled_by: null })
    .eq("id", incidentId)
    .select("id");
  if (error || !data?.length) return { ok: false };
  revalidatePath("/fleet");
  return { ok: true };
}

const UUID = /^[0-9a-f-]{36}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])-01$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** A month of fill-ups on one fuel card, and who they are charged to now. */
export type CardMonth = { month: string; count: number; total: number; drivers: string[]; unlinked: number };

/** The last twelve months of fill-ups on a fuel card, newest first, for the Assign driver dialog. */
export async function fuelCardMonths(cardId: string): Promise<{ ok: true; months: CardMonth[] } | { ok: false }> {
  const { supabase, allowed } = await requireAccess("fleet", 1);
  if (!allowed || typeof cardId !== "string" || !UUID.test(cardId)) return { ok: false };
  const today = todayIso();
  const since = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 12, 1)).toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from("fuel_transactions")
    .select("occurred_on, amount_excl, driver:drivers(full_name)")
    .eq("card_id", cardId)
    .gte("occurred_on", since);
  if (error) return { ok: false };
  type Row = { occurred_on: string; amount_excl: number | string; driver: { full_name: string } | { full_name: string }[] | null };
  const by = new Map<string, { count: number; total: number; drivers: Set<string>; unlinked: number }>();
  for (const r of (data ?? []) as Row[]) {
    const month = `${r.occurred_on.slice(0, 7)}-01`;
    const m = by.get(month) ?? { count: 0, total: 0, drivers: new Set<string>(), unlinked: 0 };
    const driver = Array.isArray(r.driver) ? r.driver[0] : r.driver;
    m.count++;
    m.total += Number(r.amount_excl);
    if (driver) m.drivers.add(driver.full_name);
    else m.unlinked++;
    by.set(month, m);
  }
  return {
    ok: true,
    months: [...by]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([month, m]) => ({
        month,
        count: m.count,
        total: Math.round(m.total * 100) / 100,
        drivers: [...m.drivers].sort(),
        unlinked: m.unlinked,
      })),
  };
}

export type AssignCardInput = {
  cardId: string;
  /** Null takes the card off whoever has it. */
  driverId: string | null;
  /** The first day of a month: the card's fill-ups from then on are charged to the new driver too. Null leaves them. */
  movesFrom: string | null;
};

/**
 * Gives a fuel card to a driver (or to no one). Fill-ups from movesFrom on go
 * with it, so the fuel comes off the new driver's pay. Fleet "Edit" only.
 */
export async function assignFuelCard(input: AssignCardInput): Promise<{ ok: true; moved: number } | { ok: false; error: string }> {
  const t = (await getT("fleet")).cards.assign;
  const { supabase, allowed } = await requireAccess("fleet", 2);
  if (!allowed) return { ok: false, error: t.noAccess };
  if (
    !input ||
    typeof input.cardId !== "string" ||
    !UUID.test(input.cardId) ||
    (input.driverId !== null && (typeof input.driverId !== "string" || !UUID.test(input.driverId))) ||
    (input.movesFrom !== null && (typeof input.movesFrom !== "string" || !MONTH.test(input.movesFrom)))
  )
    return { ok: false, error: t.invalid };

  if (input.driverId) {
    const { data, error } = await supabase.from("drivers").select("id").eq("id", input.driverId).maybeSingle();
    if (error || !data) return { ok: false, error: t.noDriver };
  }
  const card = await supabase.from("fuel_cards").update({ driver_id: input.driverId }).eq("id", input.cardId).select("id");
  if (card.error || !card.data?.length) return { ok: false, error: t.couldNotSave };

  let moved = 0;
  if (input.movesFrom) {
    const fills = await supabase
      .from("fuel_transactions")
      .update({ driver_id: input.driverId })
      .eq("card_id", input.cardId)
      .gte("occurred_on", input.movesFrom)
      .select("id");
    if (fills.error) return { ok: false, error: t.couldNotMove };
    moved = fills.data?.length ?? 0;
  }

  revalidatePath("/fleet");
  revalidatePath("/drivers", "layout");
  revalidatePath("/invoicing");
  return { ok: true, moved };
}

/** A period of a van or card that is in the way of a new one: who had it, from when until when. */
type Period = { id: string; starts_on: string; ends_on: string | null; driver_id: string | null };
const overlaps = (p: Period, from: string, until: string | null) => (!p.ends_on || p.ends_on >= from) && (!until || p.starts_on <= until);

/** "with Jan de Vries from 3 Mar 2026 to 1 Jun 2026" for an overlap message. */
async function describe(supabase: Awaited<ReturnType<typeof requireAccess>>["supabase"], p: Period) {
  const f = await getFormat();
  const { data } = p.driver_id ? await supabase.from("drivers").select("full_name").eq("id", p.driver_id).maybeSingle() : { data: null };
  return { who: (data?.full_name as string | undefined) ?? null, from: f.date(p.starts_on), until: p.ends_on ? f.date(p.ends_on) : null };
}

export type GiveVanInput = {
  driverId: string;
  vehicleId: string;
  /** The first day the driver has the van. */
  startsOn: string;
  /**
   * Null: the driver has the van from startsOn on, and whoever had it (and the
   * driver's other van) stops the day before. A day: an earlier period, typed in
   * from old records; nothing else changes, and it may not overlap another period.
   */
  endsOn?: string | null;
  route: string | null;
};

/**
 * Gives a van to a driver from a day on, or records a period they had it (the
 * driver profile's Give a van and Add earlier van). Fleet "Edit" only.
 */
export async function giveVan(input: GiveVanInput): Promise<{ ok: true; ended: number } | { ok: false; error: string }> {
  const t = (await getT("driver")).manage.van;
  const { supabase, allowed } = await requireAccess("fleet", 2);
  if (!allowed) return { ok: false, error: t.noAccess };
  const route = typeof input?.route === "string" ? input.route.trim().slice(0, 40) || null : null;
  const endsOn = input?.endsOn ?? null;
  if (
    !input ||
    typeof input.driverId !== "string" ||
    !UUID.test(input.driverId) ||
    typeof input.vehicleId !== "string" ||
    !UUID.test(input.vehicleId) ||
    typeof input.startsOn !== "string" ||
    !DAY.test(input.startsOn) ||
    (endsOn !== null && (typeof endsOn !== "string" || !DAY.test(endsOn)))
  )
    return { ok: false, error: t.invalid };
  if (endsOn && endsOn < input.startsOn) return { ok: false, error: t.endsBeforeStart };

  const [driverRes, vehicleRes, placementRes] = await Promise.all([
    supabase.from("drivers").select("id").eq("id", input.driverId).maybeSingle(),
    supabase.from("vehicles").select("*").eq("id", input.vehicleId).maybeSingle<Record<string, unknown>>(),
    supabase
      .from("placements")
      .select("depot_id")
      .eq("driver_id", input.driverId)
      .lte("starts_on", input.startsOn)
      .or(`ends_on.is.null,ends_on.gte.${input.startsOn}`)
      .order("starts_on", { ascending: false })
      .limit(1),
  ]);
  if (driverRes.error || !driverRes.data || vehicleRes.error || !vehicleRes.data) return { ok: false, error: t.gone };
  // An earlier period of an archived van is still history worth having.
  if (vehicleRes.data.archived_at && !endsOn) return { ok: false, error: t.archived };

  // Periods of the van or of the driver.
  const { data: rows, error: rowsError } = await supabase
    .from("vehicle_assignments")
    .select("id, starts_on, ends_on, driver_id, vehicle_id")
    .or(`vehicle_id.eq.${input.vehicleId},driver_id.eq.${input.driverId}`);
  if (rowsError) return { ok: false, error: t.couldNotSave };
  const periods = (rows ?? []) as (Period & { vehicle_id: string })[];

  let ended = 0;
  if (endsOn) {
    const clash = periods.find((p) => overlaps(p, input.startsOn, endsOn));
    if (clash) {
      const d = await describe(supabase, clash);
      return {
        ok: false,
        error: clash.vehicle_id === input.vehicleId ? t.vanTaken(d.who, d.from, d.until) : t.driverHadVan(d.from, d.until),
      };
    }
  } else {
    // Only open periods that started before are ended; a recorded period on or after the first day is in the way.
    if (periods.some((p) => !p.ends_on && p.vehicle_id === input.vehicleId && p.driver_id === input.driverId))
      return { ok: false, error: t.alreadyHas };
    const clash = periods.find((p) => p.starts_on > input.startsOn || (p.ends_on && p.ends_on >= input.startsOn));
    if (clash) {
      const d = await describe(supabase, clash);
      return {
        ok: false,
        error: clash.vehicle_id === input.vehicleId ? t.vanTaken(d.who, d.from, d.until) : t.driverHadVan(d.from, d.until),
      };
    }
    const dayBefore = addDays(input.startsOn, -1);
    for (const p of periods.filter((p) => !p.ends_on)) {
      const { error } = await supabase
        .from("vehicle_assignments")
        .update({ ends_on: p.starts_on > dayBefore ? p.starts_on : dayBefore })
        .eq("id", p.id);
      if (error) return { ok: false, error: t.couldNotSave };
      ended++;
    }
  }

  const { error } = await supabase.from("vehicle_assignments").insert({
    vehicle_id: input.vehicleId,
    driver_id: input.driverId,
    depot_id: (placementRes.data?.[0] as { depot_id: string | null } | undefined)?.depot_id ?? null,
    route,
    starts_on: input.startsOn,
    ends_on: endsOn,
  });
  if (error) return { ok: false, error: t.couldNotSave };

  revalidatePath("/fleet");
  revalidatePath("/drivers", "layout");
  revalidatePath("/planning");
  return { ok: true, ended };
}

export type GiveFuelCardInput = {
  driverId: string;
  cardId: string;
  startsOn: string;
  /** As GiveVanInput.endsOn: null = has it from now on; a day = an earlier period. */
  endsOn: string | null;
  /** Charge the card's fill-ups in the period to this driver. */
  moveFillUps: boolean;
};

/**
 * Gives a fuel card to a driver from a day on, or records a period they had it,
 * in the card's history (fuel_card_assignments). Fill-ups in the period can go
 * with it, so they come off this driver's pay. Fleet "Edit" only.
 */
export async function giveFuelCard(input: GiveFuelCardInput): Promise<{ ok: true; moved: number } | { ok: false; error: string }> {
  const t = (await getT("driver")).manage.card;
  const { supabase, allowed } = await requireAccess("fleet", 2);
  if (!allowed) return { ok: false, error: t.noAccess };
  const endsOn = input?.endsOn ?? null;
  if (
    !input ||
    typeof input.driverId !== "string" ||
    !UUID.test(input.driverId) ||
    typeof input.cardId !== "string" ||
    !UUID.test(input.cardId) ||
    typeof input.startsOn !== "string" ||
    !DAY.test(input.startsOn) ||
    (endsOn !== null && (typeof endsOn !== "string" || !DAY.test(endsOn)))
  )
    return { ok: false, error: t.invalid };
  if (endsOn && endsOn < input.startsOn) return { ok: false, error: t.endsBeforeStart };

  const [driverRes, cardRes, rowsRes] = await Promise.all([
    supabase.from("drivers").select("id").eq("id", input.driverId).maybeSingle(),
    supabase.from("fuel_cards").select("id").eq("id", input.cardId).maybeSingle(),
    supabase.from("fuel_card_assignments").select("id, starts_on, ends_on, driver_id").eq("card_id", input.cardId),
  ]);
  if (rowsRes.error && /fuel_card_assignments/.test(rowsRes.error.message)) return { ok: false, error: t.notReady };
  if (driverRes.error || !driverRes.data || cardRes.error || !cardRes.data || rowsRes.error) return { ok: false, error: t.gone };
  const periods = (rowsRes.data ?? []) as Period[];

  if (endsOn) {
    const clash = periods.find((p) => overlaps(p, input.startsOn, endsOn));
    if (clash) {
      const d = await describe(supabase, clash);
      return { ok: false, error: t.cardTaken(d.who, d.from, d.until) };
    }
    const { error } = await supabase
      .from("fuel_card_assignments")
      .insert({ card_id: input.cardId, driver_id: input.driverId, starts_on: input.startsOn, ends_on: endsOn });
    if (error) return { ok: false, error: t.couldNotSave };
  } else {
    const open = periods.find((p) => !p.ends_on);
    if (open && open.driver_id === input.driverId) return { ok: false, error: t.alreadyHas };
    // Only the open period (if it started before) is ended; a recorded period on or after the first day is in the way.
    const clash = periods.find((p) => p.starts_on > input.startsOn || (p.ends_on && p.ends_on >= input.startsOn));
    if (clash) {
      const d = await describe(supabase, clash);
      return { ok: false, error: t.cardTaken(d.who, d.from, d.until) };
    }
    if (open) {
      const dayBefore = addDays(input.startsOn, -1);
      const { error } = await supabase
        .from("fuel_card_assignments")
        .update({ ends_on: open.starts_on > dayBefore ? open.starts_on : dayBefore })
        .eq("id", open.id);
      if (error) return { ok: false, error: t.couldNotSave };
    }
    const added = await supabase
      .from("fuel_card_assignments")
      .insert({ card_id: input.cardId, driver_id: input.driverId, starts_on: input.startsOn });
    if (added.error) return { ok: false, error: t.couldNotSave };
    // The card's current holder; the history trigger sees the open period is already there.
    const card = await supabase.from("fuel_cards").update({ driver_id: input.driverId }).eq("id", input.cardId);
    if (card.error) return { ok: false, error: t.couldNotSave };
  }

  let moved = 0;
  if (input.moveFillUps) {
    let q = supabase
      .from("fuel_transactions")
      .update({ driver_id: input.driverId })
      .eq("card_id", input.cardId)
      .gte("occurred_on", input.startsOn);
    if (endsOn) q = q.lte("occurred_on", endsOn);
    const fills = await q.select("id");
    if (fills.error) return { ok: false, error: t.couldNotMove };
    moved = fills.data?.length ?? 0;
  }

  revalidatePath("/fleet");
  revalidatePath("/drivers", "layout");
  revalidatePath("/invoicing");
  return { ok: true, moved };
}

/** What an RDW import did, by plate as written in the file. */
export type RdwImportResult =
  { ok: true; updated: number; added: string[]; noData: string[]; skipped: string[] } | { ok: false; error: string };

/** Largest RDW file taken: about 15 000 plates. */
const RDW_MAX = 20 * 1024 * 1024;

/**
 * Sets RDW details (make, model, APK, fuel, size, payload…) on the vehicles
 * whose plates are in an RDW export, matched by plate. Plates not in the
 * fleet are added as new vehicles; those the RDW knew nothing about are
 * left out and reported. Fleet "Edit" only.
 */
export async function importRdw(file: string): Promise<RdwImportResult> {
  const t = (await getT("fleet")).rdw;
  const { supabase, allowed } = await requireAccess("fleet", 2);
  if (!allowed) return { ok: false, error: t.noAccess };
  if (typeof file !== "string" || file.length > RDW_MAX) return { ok: false, error: t.notRdw };

  let records;
  try {
    records = readRdwExport(JSON.parse(file));
  } catch (e) {
    if (e instanceof SyntaxError || e instanceof RdwFormatError) return { ok: false, error: t.notRdw };
    throw e;
  }

  const { data, error } = await supabase.rpc("import_rdw", { rows: records.map(toUpdate) });
  if (error) return { ok: false, error: error.code === "42883" || error.code === "PGRST202" ? t.notReady : t.couldNotSave };
  const res = (data ?? {}) as { updated?: string[]; added?: string[] };
  const updated = new Set(res.updated ?? []);
  const added = new Set(res.added ?? []);

  revalidatePath("/fleet");
  return {
    ok: true,
    updated: records.filter((r) => r.data && updated.has(r.plate)).length,
    added: records.filter((r) => added.has(r.plate)).map((r) => r.label),
    noData: records.filter((r) => !r.data && updated.has(r.plate)).map((r) => r.label),
    skipped: records.filter((r) => !updated.has(r.plate) && !added.has(r.plate)).map((r) => r.label),
  };
}

/**
 * The windshield QR codes' contents for these vans (vehicles.qr_code), for
 * the sticker PDF. Fleet "view" may print them. "missing" while the database
 * has no codes yet (migration 20261209030000 not applied).
 */
export async function vanQrCodes(
  ids: string[],
): Promise<{ ok: true; codes: Record<string, string> } | { ok: false; reason: "denied" | "missing" | "failed" }> {
  const { supabase, allowed } = await requireAccess("fleet", 1);
  if (!allowed || !Array.isArray(ids) || ids.length > 2000 || !ids.every((id) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id))) {
    return { ok: false, reason: "denied" };
  }
  const codes: Record<string, string> = {};
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase
      .from("vehicles")
      .select("id, qr_code")
      .in("id", ids.slice(i, i + 150));
    if (error) return { ok: false, reason: /qr_code/.test(error.message) ? "missing" : "failed" };
    for (const v of (data ?? []) as { id: string; qr_code: string }[]) codes[v.id] = v.qr_code;
  }
  return { ok: true, codes };
}
