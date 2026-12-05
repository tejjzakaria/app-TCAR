"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IDS = 500;

const MAX_SHIFTS = 10_000;
/** Ids per update request, to keep the request URL short. */
const CHUNK = 200;

const validIds = (ids: unknown, max: number): ids is string[] =>
  Array.isArray(ids) && ids.length <= max && ids.every((id) => typeof id === "string" && UUID.test(id));

/**
 * Approves hours (or undoes an approval); covers Approve, Undo and Approve all
 * shown. A row on the Hours page is either a weekly timesheet or a week of
 * imported shifts, so both kinds of ids can come in.
 */
export async function setHoursApproved(timesheetIds: string[], shiftIds: string[], approved: boolean): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (typeof approved !== "boolean") return { ok: false, error: "Invalid approval state." };
  if (!validIds(timesheetIds, MAX_IDS) || !validIds(shiftIds, MAX_SHIFTS) || timesheetIds.length + shiftIds.length === 0) {
    return { ok: false, error: "Invalid selection." };
  }

  const sheets = [...new Set(timesheetIds)];
  if (sheets.length > 0) {
    const { data, error } = await supabase
      .from("timesheets")
      .update({ approved, approved_at: approved ? new Date().toISOString() : null })
      .in("id", sheets)
      .select("id");
    if (error) return { ok: false, error: `Could not save the approval: ${error.message}` };
    if ((data?.length ?? 0) !== sheets.length) return { ok: false, error: "Some timesheets could not be found." };
  }

  const shifts = [...new Set(shiftIds)];
  for (let i = 0; i < shifts.length; i += CHUNK) {
    const part = shifts.slice(i, i + CHUNK);
    const { data, error } = await supabase.from("shifts").update({ approved }).in("id", part).select("id");
    if (error) return { ok: false, error: `Could not save the approval: ${error.message}` };
    // Row Level Security hides the rows from roles that may not change shifts.
    if ((data?.length ?? 0) !== part.length) return { ok: false, error: "You are not allowed to approve imported shifts." };
  }

  revalidatePath("/hours");
  return { ok: true };
}
