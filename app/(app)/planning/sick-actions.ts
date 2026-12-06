"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/supabase/server";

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
  return { ok: true };
}
