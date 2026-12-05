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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IDS = 500;

/** Asks drivers for a renewed, new or missing document: sets renewal_requested_at to now. */
export async function requestRenewal(ids: string[]): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const t = (await getT("documents")).errors;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_IDS || !ids.every((id) => typeof id === "string" && UUID.test(id))) {
    return { ok: false, error: t.invalid };
  }

  const { data, error } = await supabase
    .from("driver_documents")
    .update({ renewal_requested_at: new Date().toISOString() })
    .in("id", ids)
    .select("id");
  if (error) return { ok: false, error: t.sendFailed };
  if (!data || data.length === 0) return { ok: false, error: t.notFound };

  revalidatePath("/documents");
  revalidatePath("/dashboard");
  return { ok: true };
}
