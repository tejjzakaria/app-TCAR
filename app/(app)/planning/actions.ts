"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; error: string };

const DEPOT_ID = /^[a-z0-9_-]{1,40}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const validDay = (day: unknown): day is string =>
  typeof day === "string" && ISO_DATE.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`));

/**
 * Sets the filled shifts for one depot on one day. With `filled` omitted the day
 * is marked fully filled (filled = needed); a number restores an earlier value.
 */
async function setFilled(depotId: unknown, day: unknown, filled?: unknown): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const t = await getT("planning");
  if (typeof depotId !== "string" || !DEPOT_ID.test(depotId)) return { ok: false, error: t.errors.unknownDepot };
  if (!validDay(day)) return { ok: false, error: t.errors.invalidDay };

  const { data: row, error: readError } = await supabase
    .from("roster_days")
    .select("needed")
    .eq("depot_id", depotId)
    .eq("day", day)
    .maybeSingle();
  if (readError)
    return {
      ok: false,
      error: t.errors.readRoster(readError.message),
    };
  if (!row) return { ok: false, error: t.errors.gone };
  const needed = (row as { needed: number }).needed;

  let value = needed;
  if (filled !== undefined) {
    if (typeof filled !== "number" || !Number.isInteger(filled) || filled < 0 || filled > needed) {
      return { ok: false, error: t.errors.invalidFilled };
    }
    value = filled;
  }

  const { data, error } = await supabase
    .from("roster_days")
    .update({ filled: value })
    .eq("depot_id", depotId)
    .eq("day", day)
    .select("depot_id");
  if (error) return { ok: false, error: t.errors.saveRoster(error.message) };
  if (!data?.length) return { ok: false, error: t.errors.gone };

  revalidatePath("/planning");
  revalidatePath("/partners");
  return { ok: true };
}

/** "Assign from pool": every shift for the depot on that day is filled. */
export async function markShiftFilled(depotId: string, day: string): Promise<ActionResult> {
  return setFilled(depotId, day);
}

/** "Undo": puts the filled count back to what it was. */
export async function restoreShiftFilled(depotId: string, day: string, filled: number): Promise<ActionResult> {
  return setFilled(depotId, day, filled);
}
