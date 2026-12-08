"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { FunctionsHttpError } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { decryptPii, encryptPii, last4 } from "@/lib/crypto/pii";
import { LOGIN_ASKS } from "@/lib/documents";
import { getT } from "@/lib/i18n/server";
import { requireAccess } from "@/lib/supabase/server";
import { isIban } from "@/lib/validate";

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

export type IbanResult = { ok: true; last4: string } | { ok: false; error: string };

/**
 * Sets or replaces a driver's bank account (IBAN), for people allowed to edit
 * private details. Stored encrypted, with the last four characters for display.
 */
export async function changeIban(driverId: string, iban: string): Promise<IbanResult> {
  const [{ supabase, allowed }, { private: t }] = await Promise.all([requireAccess("private", 2), getT("driver")]);
  if (!allowed) return { ok: false, error: t.ibanNotAllowed };
  if (typeof driverId !== "string" || !UUID.test(driverId)) return { ok: false, error: t.ibanFailed };
  const value = typeof iban === "string" ? iban.replace(/[\s.-]/g, "").toUpperCase() : "";
  if (!isIban(value)) return { ok: false, error: t.ibanBad };

  const { error } = await supabase
    .from("driver_private")
    .upsert(
      { driver_id: driverId, iban_enc: encryptPii(value), iban_last4: last4(value), updated_at: new Date().toISOString() },
      { onConflict: "driver_id" },
    );
  if (error) return { ok: false, error: error.code === "42501" ? t.ibanNotAllowed : t.ibanFailed };
  refresh();
  return { ok: true, last4: last4(value) };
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

export type AppAccessResult = { ok: true; url: string | null } | { ok: false; error: string };

/** What a login can ask for before the app opens. */
const ASKABLE = new Set<string>(LOGIN_ASKS);

/** This site's driver app address, for the office to pass on with the login. */
async function driverAppUrl(): Promise<string | null> {
  const h = await headers();
  const origin = h.get("origin");
  if (origin && /^https?:\/\/[^/]+$/.test(origin)) return `${origin}/driver`;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return null;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}/driver`;
}

/**
 * Gives a driver access to the driver app with an email and a password the
 * office sets (or changes them), or takes the access away. The invite-driver
 * Edge Function does the work: the key that makes sign-in accounts stays
 * inside Supabase, and it checks the caller again.
 */
export async function driverAppAccess(
  driverId: string,
  action: "save" | "revoke",
  login?: { email: string; password: string },
  /**
   * For "save": the documents to send before the app opens. `keepLogin` saves
   * only these. `files`, when given: the documents the driver may send from
   * files (the rest only with the app's camera).
   */
  docs?: { types: string[]; keepLogin?: boolean; files?: string[] },
): Promise<AppAccessResult> {
  const [{ supabase, allowed }, { app: t }] = await Promise.all([requireAccess("drivers", 2), getT("driver")]);
  if (!allowed) return { ok: false, error: t.errors.denied };
  if (typeof driverId !== "string" || !UUID.test(driverId) || (action !== "save" && action !== "revoke"))
    return { ok: false, error: t.errors.unknown };
  const email = typeof login?.email === "string" ? login.email.trim().toLowerCase() : "";
  const password = typeof login?.password === "string" ? login.password : "";
  const docTypes = Array.isArray(docs?.types) ? docs.types.filter((d): d is string => typeof d === "string" && ASKABLE.has(d)) : null;
  const files = Array.isArray(docs?.files)
    ? docs.files.filter((d): d is string => typeof d === "string" && ASKABLE.has(d) && d !== "Private email")
    : null;
  /** The documents and where their photos may come from (the latter only when it changed). */
  const saveAsks = async (types: string[]) => {
    const { error } = await supabase.rpc("driver_login_docs", { driver: driverId, docs: types });
    if (error || files === null) return error;
    return (await supabase.rpc("driver_login_photo_files", { driver: driverId, docs: files })).error;
  };
  if (action === "save" && docs?.keepLogin === true && docTypes) {
    const error = await saveAsks(docTypes);
    if (error) return { ok: false, error: error.code === "42501" ? t.errors.denied : t.errors.unknown };
    refresh();
    return { ok: true, url: null };
  }
  if (action === "save") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: t.errors.email };
    if (password && (password.length < 8 || password.length > 72)) return { ok: false, error: t.errors.weak };
  }

  const { error } = await supabase.functions.invoke("invite-driver", {
    body: action === "save" ? { driverId, action, email, password } : { driverId, action },
  });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response;
      const body = (await res.json().catch(() => null)) as { error?: unknown; code?: unknown } | null;
      // The function answers in English; show its common answers in the page's language.
      if (body?.code === "denied" || res.status === 403) return { ok: false, error: t.errors.denied };
      if (body?.code === "email") return { ok: false, error: t.errors.email };
      if (body?.code === "password") return { ok: false, error: t.errors.password };
      if (body?.code === "weak") return { ok: false, error: t.errors.weak };
      if (body?.code === "staff") return { ok: false, error: t.errors.staff };
      if (body?.code === "inactive") return { ok: false, error: t.errors.inactive };
      if (body?.code === "taken") return { ok: false, error: t.errors.taken };
      if (body?.code === "setup") return { ok: false, error: t.errors.notDeployed };
      if (res.status === 401) return { ok: false, error: t.errors.session };
      if (res.status === 404 && body?.code !== "unknown") return { ok: false, error: t.errors.notDeployed };
      if (typeof body?.error === "string") return { ok: false, error: body.error };
    }
    return { ok: false, error: t.errors.unreachable };
  }
  // The login exists now: set the documents it asks for.
  if (action === "save" && docTypes) {
    const docErr = await saveAsks(docTypes);
    if (docErr) return { ok: false, error: docErr.code === "42501" ? t.errors.denied : t.errors.unknown };
  }
  refresh();
  return { ok: true, url: await driverAppUrl() };
}

const DEPOT_ID = /^[a-z0-9_-]{1,40}$/;

/**
 * Makes a driver a team leader (voorman) of these depots, changes the depots,
 * or ends the role with an empty list. The database checks Drivers "edit"
 * again (driver_role_set).
 */
export async function setDriverVoorman(driverId: string, depots: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const [{ supabase, allowed }, { voorman: t }] = await Promise.all([requireAccess("drivers", 2), getT("driver")]);
  if (!allowed) return { ok: false, error: t.errors.denied };
  if (typeof driverId !== "string" || !UUID.test(driverId) || !Array.isArray(depots) || depots.length > 50)
    return { ok: false, error: t.errors.unknown };
  const clean = [...new Set(depots)].filter((d): d is string => typeof d === "string" && DEPOT_ID.test(d));
  if (clean.length !== depots.length) return { ok: false, error: t.errors.unknown };
  const { error } = await supabase.rpc("driver_role_set", { driver: driverId, depots: clean });
  if (error) {
    if (error.code === "42501") return { ok: false, error: t.errors.denied };
    if (error.code === "P0002") return { ok: false, error: t.errors.unknown };
    // PGRST202: the function is not on this database yet.
    if (error.code === "PGRST202") return { ok: false, error: t.errors.notReady };
    return { ok: false, error: t.errors.failed(error.message) };
  }
  refresh();
  return { ok: true };
}
