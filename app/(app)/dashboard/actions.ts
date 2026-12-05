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
const MAX_IDS = 200;

/** Records a renewal reminder for the given driver documents (sets renewal_requested_at). */
export async function remindDocuments(ids: string[]): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_IDS || !ids.every((id) => typeof id === "string" && UUID.test(id))) {
    return { ok: false, error: "Invalid documents." };
  }

  const { data, error } = await supabase
    .from("driver_documents")
    .update({ renewal_requested_at: new Date().toISOString() })
    .in("id", ids)
    .select("id");
  if (error) return { ok: false, error: "Could not send the reminder. Try again." };
  if (!data || data.length === 0) return { ok: false, error: "Document not found." };

  revalidatePath("/dashboard");
  revalidatePath("/documents");
  return { ok: true };
}
