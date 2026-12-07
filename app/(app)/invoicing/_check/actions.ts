"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { may } from "@/lib/access";
import { RATES } from "@/lib/driver-pay";
import { getT } from "@/lib/i18n/server";
import { OFF, RATE_COLUMN, WORK, type OffKey, type RateKey, type Work } from "@/lib/statement-pay";
import { requireUser } from "@/lib/supabase/server";
import { periodOf } from "./data";

export type CheckResult = { ok: true } | { ok: false; error: string };

export type CheckInput = {
  statementId: string;
  driverId: string;
  /** Per route: the counts that differ from the statement, or null for none. */
  routes: { routeId: string; entered: Partial<Work> | null }[];
  /** Null: work it out. */
  off: Record<OffKey, number | null>;
  surcharges: number | null;
  clientName: string | null;
  /** Null: leave the driver's rates as they are. */
  rates: Record<RateKey, number | null> | null;
  /** True: mark checked; false: take the mark off; left out: keep it. */
  checked?: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const okNum = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const okOptional = (v: unknown, min: number, max: number) => v === null || okNum(v, min, max);

/** Saves a driver's check on a statement: entered counts, what comes off, surcharges, client name, rates and the checked mark. */
export async function saveDriverCheck(input: CheckInput): Promise<CheckResult> {
  const { supabase, user } = await requireUser();
  const t = (await getT("invoicing")).check.actions;
  if (!may(user, "invoicing", 2)) return { ok: false, error: t.notAllowed };

  const { statementId, driverId } = input ?? ({} as CheckInput);
  if (typeof statementId !== "string" || !UUID.test(statementId) || typeof driverId !== "string" || !UUID.test(driverId))
    return { ok: false, error: t.invalid };
  if (!Array.isArray(input.routes) || input.routes.length > 500) return { ok: false, error: t.invalid };
  for (const r of input.routes) {
    if (!r || typeof r.routeId !== "string" || !UUID.test(r.routeId)) return { ok: false, error: t.invalid };
    if (r.entered !== null) {
      if (typeof r.entered !== "object") return { ok: false, error: t.invalid };
      for (const [k, v] of Object.entries(r.entered)) {
        if (!(WORK as readonly string[]).includes(k) || !okNum(v, 0, 1_000_000)) return { ok: false, error: t.invalidValues };
      }
    }
  }
  if (!input.off || OFF.some((k) => !okOptional(input.off[k], 0, 100_000))) return { ok: false, error: t.invalidValues };
  if (!okOptional(input.surcharges, -100_000, 100_000)) return { ok: false, error: t.invalidValues };
  const clientName = typeof input.clientName === "string" && input.clientName.trim() ? input.clientName.trim().slice(0, 120) : null;
  if (input.rates !== null && (typeof input.rates !== "object" || RATES.some((k) => !okOptional(input.rates![k], 0, 1000))))
    return { ok: false, error: t.invalidValues };

  // The routes must be this driver's, on this statement.
  const { data: statement, error: sErr } = await supabase
    .from("partner_statements")
    .select("id, period_start, period_end, invoice_date, created_at, routes:partner_statement_routes(id, driver_id)")
    .eq("id", statementId)
    .maybeSingle();
  if (sErr) return { ok: false, error: t.couldNotSave(sErr.message) };
  if (!statement) return { ok: false, error: t.notFound };
  const mine = new Set(
    ((statement.routes ?? []) as { id: string; driver_id: string | null }[]).filter((r) => r.driver_id === driverId).map((r) => r.id),
  );
  if (!mine.size) return { ok: false, error: t.notOnStatement };
  if (input.routes.some((r) => !mine.has(r.routeId))) return { ok: false, error: t.notOnStatement };

  for (const r of input.routes) {
    const { error } = await supabase
      .from("partner_statement_routes")
      .update({ entered: r.entered })
      .eq("id", r.routeId)
      .eq("statement_id", statementId);
    if (error) return { ok: false, error: t.couldNotSave(error.message) };
  }

  const row: Record<string, unknown> = {
    statement_id: statementId,
    driver_id: driverId,
    ...Object.fromEntries(OFF.map((k) => [k, input.off[k]])),
    surcharges: input.surcharges,
    client_name: clientName,
  };
  if (input.checked === true) Object.assign(row, { checked_at: new Date().toISOString(), checked_by: user.id });
  if (input.checked === false) Object.assign(row, { checked_at: null, checked_by: null });
  const { error: dErr } = await supabase.from("partner_statement_drivers").upsert(row, { onConflict: "statement_id,driver_id" });
  if (dErr) return { ok: false, error: t.couldNotSave(dErr.message) };

  if (input.rates) {
    // Rates changed here apply from the statement's month on; earlier months keep theirs.
    const { monthStart, end } = periodOf(statement);
    const { data: used } = await supabase
      .from("driver_rates")
      .select("valid_from")
      .eq("driver_id", driverId)
      .lte("valid_from", end)
      .order("valid_from", { ascending: false })
      .limit(1)
      .maybeSingle();
    const from = used && (used.valid_from as string) >= monthStart ? (used.valid_from as string) : monthStart;
    const { error: rErr } = await supabase
      .from("driver_rates")
      .upsert(
        { driver_id: driverId, valid_from: from, ...Object.fromEntries(RATES.map((k) => [RATE_COLUMN[k], input.rates![k]])) },
        { onConflict: "driver_id,valid_from" },
      );
    if (rErr) return { ok: false, error: t.couldNotSave(rErr.message) };
  }

  revalidatePath("/invoicing");
  return { ok: true };
}
