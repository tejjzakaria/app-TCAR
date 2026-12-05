"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { refresh } from "next/cache";
import { decryptPii } from "@/lib/crypto/pii";
import { getT } from "@/lib/i18n/server";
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
  const [{ supabase, allowed }, { actions: t }] = await Promise.all([requireAccess("private", 1), getT("drivers")]);
  if (!allowed) return { ok: false, error: t.notAllowedPrivate };
  if (typeof driverId !== "string" || !UUID.test(driverId)) return { ok: false, error: t.unknownDriver };
  if (!(field in FIELDS)) return { ok: false, error: t.unknownField };

  const column = FIELDS[field];
  const { data, error } = await supabase.from("driver_private").select(column).eq("driver_id", driverId).maybeSingle();
  if (error) return { ok: false, error: t.loadDetailFailed(error.message) };
  const stored = (data as Record<string, string | null> | null)?.[column];
  if (!stored) return { ok: false, error: t.notOnFile };

  const { error: logError } = await supabase.rpc("log_sensitive_view", { driver: driverId, field });
  if (logError) return { ok: false, error: t.logFailed };

  try {
    return { ok: true, value: decryptPii(stored) };
  } catch {
    return { ok: false, error: t.decryptFailed };
  }
}

export type FlagResult = { ok: true } | { ok: false; error: string };

/**
 * Marks a review flag from the spreadsheet import as checked, for people who can edit and delete in Drivers.
 * The flag stays in the database (and the activity log) with who checked it.
 */
export async function resolveFlag(flagId: string): Promise<FlagResult> {
  const [{ supabase, user, allowed }, { actions: t }] = await Promise.all([requireAccess("drivers", 3), getT("drivers")]);
  if (!allowed) return { ok: false, error: t.notAllowedFlags };
  if (typeof flagId !== "string" || !UUID.test(flagId)) return { ok: false, error: t.unknownFlag };

  const { data, error } = await supabase
    .from("driver_flags")
    .update({ resolved_at: new Date().toISOString(), resolved_by: user.name })
    .eq("id", flagId)
    .is("resolved_at", null)
    .select("id");
  if (error) return { ok: false, error: t.saveFailed };
  if (!data || data.length === 0) return { ok: false, error: t.alreadyChecked };
  refresh();
  return { ok: true };
}
