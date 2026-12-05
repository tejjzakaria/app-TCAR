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

/** Asks drivers for a renewed, new or missing document: sets renewal_requested_at to now. */
export async function requestRenewal(ids: string[]): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_IDS || !ids.every((id) => typeof id === "string" && UUID.test(id))) {
    return { ok: false, error: "Invalid documents." };
  }

  const { data, error } = await supabase
    .from("driver_documents")
    .update({ renewal_requested_at: new Date().toISOString() })
    .in("id", ids)
    .select("id");
  if (error) return { ok: false, error: "Could not send the request. Try again." };
  if (!data || data.length === 0) return { ok: false, error: "Document not found." };

  revalidatePath("/documents");
  revalidatePath("/dashboard");
  return { ok: true };
}
