"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { requireAccess } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A short-lived link to open the PDF (or photo) kept with a fine. */
export async function fineFileLink(chargeId: string): Promise<{ ok: true; url: string } | { ok: false }> {
  const { supabase, allowed } = await requireAccess("deductions", 1);
  if (!allowed || typeof chargeId !== "string" || !UUID.test(chargeId)) return { ok: false };
  const { data } = await supabase.from("driver_charges").select("file_path").eq("id", chargeId).maybeSingle();
  const path = (data as { file_path: string | null } | null)?.file_path;
  if (!path) return { ok: false };
  const { data: signed, error } = await supabase.storage.from("driver-documents").createSignedUrl(path, 300);
  return error || !signed ? { ok: false } : { ok: true, url: signed.signedUrl };
}
