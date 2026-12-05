"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { refresh } from "next/cache";
import { decryptPii } from "@/lib/crypto/pii";
import { requireAccess } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELDS = { bsn: "bsn_enc", iban: "iban_enc", id_number: "id_number_enc" } as const;
export type PrivateField = keyof typeof FIELDS;

export type RevealResult = { ok: true; value: string } | { ok: false; error: string };

/**
 * Shows one encrypted detail (BSN, IBAN or ID number) in full, for HR, Finance
 * allowed to see private details. Every reveal is written to the audit log before the value is
 * decrypted; the database refuses both steps for anyone else.
 */
export async function revealPrivateField(driverId: string, field: PrivateField): Promise<RevealResult> {
  const { supabase, allowed } = await requireAccess("private", 1);
  if (!allowed) return { ok: false, error: "You are not allowed to see private details." };
  if (typeof driverId !== "string" || !UUID.test(driverId)) return { ok: false, error: "Unknown driver." };
  if (!(field in FIELDS)) return { ok: false, error: "Unknown field." };

  const column = FIELDS[field];
  const { data, error } = await supabase.from("driver_private").select(column).eq("driver_id", driverId).maybeSingle();
  if (error) return { ok: false, error: `Could not load the detail: ${error.message}` };
  const stored = (data as Record<string, string | null> | null)?.[column];
  if (!stored) return { ok: false, error: "Not on file." };

  const { error: logError } = await supabase.rpc("log_sensitive_view", { driver: driverId, field });
  if (logError) return { ok: false, error: "Could not record the view, so the detail stays hidden." };

  try {
    return { ok: true, value: decryptPii(stored) };
  } catch {
    return { ok: false, error: "This detail could not be decrypted. Check PII_ENCRYPTION_KEY." };
  }
}

export type FlagResult = { ok: true } | { ok: false; error: string };

/**
 * Marks a review flag from the spreadsheet import as checked, for people who can edit and delete in Drivers.
 * The flag stays in the database (and the activity log) with who checked it.
 */
export async function resolveFlag(flagId: string): Promise<FlagResult> {
  const { supabase, user, allowed } = await requireAccess("drivers", 3);
  if (!allowed) return { ok: false, error: "You are not allowed to mark flags as checked." };
  if (typeof flagId !== "string" || !UUID.test(flagId)) return { ok: false, error: "Unknown flag." };

  const { data, error } = await supabase
    .from("driver_flags")
    .update({ resolved_at: new Date().toISOString(), resolved_by: user.name })
    .eq("id", flagId)
    .is("resolved_at", null)
    .select("id");
  if (error) return { ok: false, error: "Could not save. Try again." };
  if (!data || data.length === 0) return { ok: false, error: "Already checked, or not found." };
  refresh();
  return { ok: true };
}
