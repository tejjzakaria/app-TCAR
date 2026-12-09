"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { requireAccess } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A short-lived link to the FedEx timecard a driver sent with a planned shift.
 * Row Level Security on shift_clocks and on the "timecards" bucket lets only
 * people who may see Planning read it.
 */
export async function timecardLink(planShiftId: string): Promise<{ ok: true; url: string } | { ok: false }> {
  const { supabase, allowed } = await requireAccess("planning", 1);
  if (!allowed || typeof planShiftId !== "string" || !UUID.test(planShiftId)) return { ok: false };
  const { data } = await supabase.from("shift_clocks").select("timecard_path").eq("plan_shift_id", planShiftId).maybeSingle();
  const path = (data as { timecard_path: string | null } | null)?.timecard_path;
  if (!path) return { ok: false };
  const { data: signed, error } = await supabase.storage.from("timecards").createSignedUrl(path, 300);
  return error || !signed ? { ok: false } : { ok: true, url: signed.signedUrl };
}
