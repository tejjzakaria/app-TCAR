"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/supabase/server";

/**
 * Changes when a sick driver expects to be back (null: not sure). The date
 * must come after the first sick day; the database checks that too.
 */
export async function setSickBackOn(id: string, backOn: string | null, driverId?: string): Promise<{ ok: boolean }> {
  const { supabase, allowed } = await requireAccess("planning", 2);
  if (!allowed || typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return { ok: false };
  if (backOn !== null && (typeof backOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(backOn))) return { ok: false };
  const { data: row } = await supabase.from("sick_reports").select("starts_on, back").eq("id", id).maybeSingle();
  if (!row || (backOn !== null && backOn <= row.starts_on)) return { ok: false };
  // Keep the label in step: a date means they said when; no date means not sure.
  const back = backOn === null ? "unsure" : row.back === "unsure" ? "days" : row.back;
  const { data, error } = await supabase.from("sick_reports").update({ back_on: backOn, back }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false };
  revalidatePath("/planning");
  revalidatePath("/leave");
  if (typeof driverId === "string" && /^[0-9a-f-]{36}$/i.test(driverId)) revalidatePath(`/drivers/${driverId}`);
  return { ok: true };
}

/** Marks a sick report as handled: the route is covered and the driver was called back if asked. */
export async function markSickHandled(id: string): Promise<{ ok: boolean }> {
  const { supabase, user, allowed } = await requireAccess("planning", 2);
  if (!allowed || typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return { ok: false };
  const { data, error } = await supabase
    .from("sick_reports")
    .update({ handled_at: new Date().toISOString(), handled_by: user.email })
    .eq("id", id)
    .is("handled_at", null)
    .select("id");
  if (error || !data?.length) return { ok: false };
  revalidatePath("/planning");
  revalidatePath("/leave");
  return { ok: true };
}
