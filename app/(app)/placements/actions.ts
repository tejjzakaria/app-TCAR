"use server";

/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { getT } from "@/lib/i18n/server";
import { requireAccess, requireUser } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CONTRACTS = ["Agency", "Fixed-term"] as const;

export type DepotChoice = { id: string; partnerId: string | null; partner: string; city: string };
export type Result = { ok: true } | { ok: false; error: string };

type Common = {
  depotId: string;
  startsOn: string;
  contractType: (typeof CONTRACTS)[number];
  route: string;
  partnerRef: string;
  note: string;
};
export type ChangeInput = Common & { fromId: string };
export type AddInput = Common & { driverId: string; endsOn: string | null };

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];

/** The depots a driver can be placed at, by partner. */
export async function placementDepots(): Promise<{ ok: true; depots: DepotChoice[] } | { ok: false }> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("depots").select("id, city, sort, partner:partners(id, name, sort)");
  if (error) return { ok: false };
  const rows = (data ?? []) as unknown as {
    id: string;
    city: string;
    sort: number | null;
    partner: { id: string; name: string; sort: number | null } | null;
  }[];
  const depots = rows
    .sort(
      (a, b) =>
        (a.partner?.sort ?? 99) - (b.partner?.sort ?? 99) ||
        (a.partner?.name ?? "").localeCompare(b.partner?.name ?? "") ||
        (a.sort ?? 99) - (b.sort ?? 99) ||
        a.city.localeCompare(b.city),
    )
    .map((d) => ({ id: d.id, partnerId: d.partner?.id ?? null, partner: d.partner?.name ?? "—", city: d.city }));
  return { ok: true, depots };
}

const str = (v: unknown, max: number) => typeof v === "string" && v.trim().length <= max;

/** The shared fields are there and well-formed. */
function validCommon(v: Common | null | undefined): v is Common {
  return (
    !!v &&
    typeof v.depotId === "string" &&
    v.depotId.length > 0 &&
    v.depotId.length <= 80 &&
    typeof v.startsOn === "string" &&
    DAY.test(v.startsOn) &&
    CONTRACTS.includes(v.contractType) &&
    str(v.route, 40) &&
    str(v.partnerRef, 60) &&
    str(v.note, 300)
  );
}

/** Another placement of the driver at this depot that overlaps [from, to]. */
async function overlapAt(supabase: Supabase, driverId: string, depotId: string, from: string, to: string | null, except?: string) {
  let q = supabase
    .from("placements")
    .select("id")
    .eq("driver_id", driverId)
    .eq("depot_id", depotId)
    .or(`ends_on.is.null,ends_on.gte.${from}`);
  if (to) q = q.lte("starts_on", to);
  if (except) q = q.neq("id", except);
  const { data, error } = await q.limit(1);
  if (error) return { error: error.message };
  return { overlap: (data ?? []).length > 0 };
}

function refresh() {
  revalidatePath("/placements");
  revalidatePath("/drivers", "layout");
  revalidatePath("/planning");
  revalidatePath("/partners");
}

/**
 * Moves a driver: the placement ends the day before the new one starts, and
 * the new one is added, in one transaction (change_placement in the
 * database). The old row keeps its depot, so the history stays.
 */
export async function changePlacement(input: ChangeInput): Promise<Result> {
  const t = (await getT("placements")).dialog.errors;
  const { supabase, allowed } = await requireAccess("placements", 2);
  if (!allowed) return { ok: false, error: t.noAccess };
  if (!validCommon(input) || typeof input.fromId !== "string" || !UUID.test(input.fromId)) return { ok: false, error: t.invalid };

  const from = await supabase.from("placements").select("driver_id").eq("id", input.fromId).maybeSingle();
  if (from.error || !from.data) return { ok: false, error: t.notFound };
  const clash = await overlapAt(supabase, from.data.driver_id as string, input.depotId, input.startsOn, null, input.fromId);
  if ("error" in clash) return { ok: false, error: t.couldNotSave(clash.error ?? "") };
  if (clash.overlap) return { ok: false, error: t.overlap };

  const { error } = await supabase.rpc("change_placement", {
    from_placement: input.fromId,
    new_depot: input.depotId,
    new_starts_on: input.startsOn,
    new_contract_type: input.contractType,
    new_route: input.route.trim(),
    new_partner_ref: input.partnerRef.trim(),
    new_note: input.note.trim(),
  });
  if (error) {
    if (error.code === "42501") return { ok: false, error: t.noAccess };
    if (error.hint === "starts_too_early") return { ok: false, error: t.startsTooEarly };
    if (error.hint === "already_ended") return { ok: false, error: t.alreadyEnded };
    if (error.code === "P0002") return { ok: false, error: t.notFound };
    if (error.code === "23503") return { ok: false, error: t.unknownDepot };
    if (error.code === "PGRST202") return { ok: false, error: t.needsUpdate };
    return { ok: false, error: t.couldNotSave(error.message) };
  }
  refresh();
  return { ok: true };
}

/** Adds a placement next to the driver's others (drivers can work for several partners at once). */
export async function addPlacement(input: AddInput): Promise<Result> {
  const t = (await getT("placements")).dialog.errors;
  const { supabase, allowed } = await requireAccess("placements", 2);
  if (!allowed) return { ok: false, error: t.noAccess };
  if (
    !validCommon(input) ||
    typeof input.driverId !== "string" ||
    !UUID.test(input.driverId) ||
    (input.endsOn !== null && (typeof input.endsOn !== "string" || !DAY.test(input.endsOn)))
  )
    return { ok: false, error: t.invalid };
  if (input.endsOn && input.endsOn < input.startsOn) return { ok: false, error: t.endsBeforeStart };

  const clash = await overlapAt(supabase, input.driverId, input.depotId, input.startsOn, input.endsOn);
  if ("error" in clash) return { ok: false, error: t.couldNotSave(clash.error ?? "") };
  if (clash.overlap) return { ok: false, error: t.overlap };

  const note = input.note.trim();
  const { error } = await supabase.from("placements").insert({
    driver_id: input.driverId,
    depot_id: input.depotId,
    contract_type: input.contractType,
    starts_on: input.startsOn,
    ends_on: input.endsOn,
    route: input.route.trim() || null,
    partner_ref: input.partnerRef.trim() || null,
    // Left out when empty, so adding works before the note column exists.
    ...(note ? { note } : {}),
  });
  if (error) {
    if (error.code === "42501") return { ok: false, error: t.noAccess };
    if (error.code === "23503") return { ok: false, error: t.unknownDepot };
    if (error.code === "PGRST204" || error.code === "42703") return { ok: false, error: t.needsUpdate };
    return { ok: false, error: t.couldNotSave(error.message) };
  }
  refresh();
  return { ok: true };
}
