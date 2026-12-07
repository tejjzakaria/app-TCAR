"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { may } from "@/lib/access";
import { getT } from "@/lib/i18n/server";
import { lineKey, OFF, type Counts, type OffKey, type PayMethod } from "@/lib/statement-pay";
import { requireUser } from "@/lib/supabase/server";
import { partsOf, periodOf, type RouteRow } from "./data";

export type CheckResult = { ok: true } | { ok: false; error: string };

export type CheckInput = {
  statementId: string;
  driverId: string;
  /** Per route: the counts that differ from the statement, by line, or null for none. */
  routes: { routeId: string; entered: Counts | null }[];
  /** Null: work it out. */
  off: Record<OffKey, number | null>;
  clientName: string | null;
  /** The driver's own rates changed here, by line; a null rate: nothing for that line. */
  rates: { line: string; rate: number | null }[];
  /** True: mark checked; false: take the mark off; left out: keep it. */
  checked?: boolean;
  /** Statements from a partner's export: how the driver is paid from this month on, when changed here. */
  method?: PayMethod;
  /** Statements from a partner's export: hours entered instead of the Hours page's (null: the Hours page's). */
  hours?: number | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const okNum = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const okOptional = (v: unknown, min: number, max: number) => v === null || okNum(v, min, max);

/** Saves a driver's check on a statement: entered counts, what comes off, client name, the driver's own rates and the checked mark. */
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
        if (!k || k.length > 200 || !okNum(v, 0, 1_000_000)) return { ok: false, error: t.invalidValues };
      }
    }
  }
  if (!input.off || OFF.some((k) => !okOptional(input.off[k], 0, 100_000))) return { ok: false, error: t.invalidValues };
  if (input.method !== undefined && input.method !== "stop" && input.method !== "hour") return { ok: false, error: t.invalidValues };
  if (input.hours !== undefined && !okOptional(input.hours, 0, 1000)) return { ok: false, error: t.invalidValues };
  const clientName = typeof input.clientName === "string" && input.clientName.trim() ? input.clientName.trim().slice(0, 120) : null;
  if (
    !Array.isArray(input.rates) ||
    input.rates.length > 200 ||
    input.rates.some((r) => !r || typeof r.line !== "string" || !lineKey(r.line) || r.line.length > 200 || !okOptional(r.rate, 0, 1000))
  )
    return { ok: false, error: t.invalidValues };

  // The routes must be this driver's, on this statement.
  // A route is this driver's when they drove it or some of its days; counts are entered only for a whole route.
  const read = (lines: boolean) =>
    supabase
      .from("partner_statements")
      .select(
        `id, partner_id, period_start, period_end, invoice_date, created_at, routes:partner_statement_routes(id, position, code, label, driver_id${lines ? ", lines:partner_statement_lines(position, description, quantity, unit_price, amount, driver_id)" : ""})`,
      )
      .eq("id", statementId)
      .maybeSingle();
  let res = await read(true);
  if (res.error && (res.error.code === "42703" || res.error.code === "PGRST204")) res = await read(false);
  const { data: statement, error: sErr } = res;
  if (sErr) return { ok: false, error: t.couldNotSave(sErr.message) };
  if (!statement) return { ok: false, error: t.notFound };
  const mine = new Map<string, boolean>(); // route → driven whole
  for (const r of (statement.routes ?? []) as unknown as RouteRow[]) {
    const lines = r.lines ?? [];
    const part = partsOf({ ...r, lines }).get(driverId);
    if (part) mine.set(r.id, part.length === lines.length);
  }
  if (!mine.size) return { ok: false, error: t.notOnStatement };
  if (input.routes.some((r) => !mine.has(r.routeId))) return { ok: false, error: t.notOnStatement };

  for (const r of input.routes) {
    if (!mine.get(r.routeId)) continue;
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
    client_name: clientName,
  };
  if (input.hours !== undefined) row.hours = input.hours;
  if (input.checked === true) Object.assign(row, { checked_at: new Date().toISOString(), checked_by: user.id });
  if (input.checked === false) Object.assign(row, { checked_at: null, checked_by: null });
  const { error: dErr } = await supabase.from("partner_statement_drivers").upsert(row, { onConflict: "statement_id,driver_id" });
  if (dErr) return { ok: false, error: t.couldNotSave(dErr.message) };

  if (input.rates.length) {
    // The driver's own rates for this partner's lines, from the statement's month on; earlier months keep theirs.
    if (!statement.partner_id) return { ok: false, error: t.noPartner };
    const { monthStart } = periodOf(statement);
    const { error: rErr } = await supabase.from("statement_rates").upsert(
      input.rates.map((r) => ({
        partner_id: statement.partner_id,
        driver_id: driverId,
        valid_from: monthStart,
        description: lineKey(r.line),
        rate: r.rate,
      })),
      { onConflict: "partner_id,driver_id,valid_from,description" },
    );
    if (rErr) return { ok: false, error: t.couldNotSave(rErr.message) };
  }

  if (input.method !== undefined) {
    // From the statement's month on; earlier months keep how they were paid.
    if (!statement.partner_id) return { ok: false, error: t.noPartner };
    const { monthStart } = periodOf(statement);
    const { error: mErr } = await supabase
      .from("driver_pay_methods")
      .upsert(
        { partner_id: statement.partner_id, driver_id: driverId, valid_from: monthStart, method: input.method },
        { onConflict: "partner_id,driver_id,valid_from" },
      );
    if (mErr) return { ok: false, error: t.couldNotSave(mErr.message) };
  }

  revalidatePath("/invoicing");
  return { ok: true };
}
