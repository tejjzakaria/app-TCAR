"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { COUNTS, DEDUCTIONS, EXTRAS, RATES } from "@/lib/driver-pay";
import { getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import type { PayInput, PayStatus } from "./types";

export type PayResult = { ok: true } | { ok: false; error: string };
export type FillResult = { ok: true; written: number } | { ok: false; error: string };
export type CountResult = { ok: true; count: number } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const PARTNER = /^[a-z0-9-]{1,40}$/;

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const cents = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** The checked columns to write, or null when a value is out of range. */
function columnsOf(input: PayInput): Record<string, number | string | null> | null {
  const out: Record<string, number | string | null> = {};
  for (const k of [...COUNTS, "not_delivered"] as const) {
    const v = input[k];
    if (!isNum(v) || !Number.isInteger(v) || v < 0 || v > 1_000_000) return null;
    out[k] = v;
  }
  if (!isNum(input.hours) || input.hours < 0 || input.hours > 1000 || !cents(input.hours)) return null;
  out.hours = input.hours;
  for (const k of EXTRAS) {
    const v = input[k];
    if (!isNum(v) || Math.abs(v) > 100_000 || !cents(v)) return null;
    out[k] = v;
  }
  for (const k of RATES) {
    const v = input[k];
    if (v !== null && (!isNum(v) || v < 0 || v > 10_000 || Math.abs(v * 1000 - Math.round(v * 1000)) > 1e-6)) return null;
    out[k] = v;
  }
  if (input.revenue !== null && (!isNum(input.revenue) || Math.abs(input.revenue) > 10_000_000 || !cents(input.revenue))) return null;
  out.revenue = input.revenue;
  for (const k of [...DEDUCTIONS, "lease_cost", "insurance_cost"] as const) {
    const v = input[k];
    if (!isNum(v) || v < 0 || v > 100_000 || !cents(v)) return null;
    out[k] = v;
  }
  if (input.partnerId !== null && (typeof input.partnerId !== "string" || !PARTNER.test(input.partnerId))) return null;
  out.partner_id = input.partnerId;
  out.client = text(input.client, 120);
  out.route = text(input.route, 200);
  out.notes = text(input.notes, 2000);
  return out;
}

/**
 * Adds a Draft row for every contractor with no row in the month yet, from
 * partner work, rates, vans, fuel and fines (public.driver_month_fill). With a
 * driver: works their Draft rows out again.
 */
export async function fillMonth(month: string, driverId: string | null = null): Promise<FillResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).pay.actions;
  if (typeof month !== "string" || !MONTH.test(month)) return { ok: false, error: t.invalidMonth };
  if (driverId !== null && (typeof driverId !== "string" || !UUID.test(driverId))) return { ok: false, error: t.invalidRow };
  const { data, error } = await supabase.rpc("driver_month_fill", { month: `${month}-01`, driver: driverId ?? undefined });
  if (error) {
    if (error.code === "42501") return { ok: false, error: t.notAllowed };
    if (error.code === "55000") return { ok: false, error: t.notDraft };
    return { ok: false, error: t.couldNotFill(error.message) };
  }
  revalidatePath("/invoicing");
  return { ok: true, written: Number(data ?? 0) };
}

/** Saves the counts, rates and amounts of one row that is not invoiced yet. */
export async function savePayRow(id: string, input: PayInput): Promise<PayResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).pay.actions;
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: t.invalidRow };
  const cols = input && typeof input === "object" ? columnsOf(input) : null;
  if (!cols) return { ok: false, error: t.invalidValues };
  const { data, error } = await supabase.from("driver_months").update(cols).eq("id", id).neq("status", "Invoiced").select("id");
  if (error) return { ok: false, error: t.couldNotSave(error.message) };
  if (!data?.length) return { ok: false, error: t.notSaved };
  revalidatePath("/invoicing");
  return { ok: true };
}

/** The statuses a row may move to, and from which. Invoiced rows are locked until they are reopened (back to Ready). */
const FROM: Record<PayStatus, PayStatus[]> = {
  Draft: ["Ready"],
  Ready: ["Draft", "Invoiced"],
  Invoiced: ["Ready"],
};

const idList = (ids: unknown): ids is string[] =>
  Array.isArray(ids) && ids.length > 0 && ids.length <= 500 && ids.every((x) => typeof x === "string" && UUID.test(x));

/**
 * Moves rows to another status: Draft ⇄ Ready ⇄ Invoiced. Rows that cannot
 * make that move are left as they are. Returns how many moved.
 */
export async function setPayStatus(ids: string[], status: PayStatus): Promise<CountResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).pay.actions;
  if (!idList(ids)) return { ok: false, error: t.invalidRow };
  if (!(status in FROM)) return { ok: false, error: t.invalidValues };
  const { data, error } = await supabase.from("driver_months").update({ status }).in("id", ids).in("status", FROM[status]).select("id");
  if (error) return { ok: false, error: t.couldNotSave(error.message) };
  if (!data?.length) return { ok: false, error: t.notSaved };
  revalidatePath("/invoicing");
  return { ok: true, count: data.length };
}

/** Works out the month again for several drivers, one at a time; a driver with a Ready or Invoiced row is skipped. */
export async function refillDrivers(
  month: string,
  driverIds: string[],
): Promise<{ ok: true; done: number; skipped: number } | { ok: false; error: string }> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).pay.actions;
  if (typeof month !== "string" || !MONTH.test(month)) return { ok: false, error: t.invalidMonth };
  if (!idList(driverIds) || driverIds.length > 200) return { ok: false, error: t.invalidRow };
  let done = 0;
  let skipped = 0;
  for (const driver of new Set(driverIds)) {
    const { error } = await supabase.rpc("driver_month_fill", { month: `${month}-01`, driver });
    if (!error) done++;
    else if (error.code === "55000") skipped++;
    else if (error.code === "42501") return { ok: false, error: t.notAllowed };
    else return { ok: false, error: t.couldNotFill(error.message) };
  }
  revalidatePath("/invoicing");
  return { ok: true, done, skipped };
}

/** Removes Draft rows (for example a client the driver did not work for). Returns how many went. */
export async function deletePayRows(ids: string[]): Promise<CountResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).pay.actions;
  if (!idList(ids)) return { ok: false, error: t.invalidRow };
  const { data, error } = await supabase.from("driver_months").delete().in("id", ids).eq("status", "Draft").select("id");
  if (error) return { ok: false, error: t.couldNotSave(error.message) };
  if (!data?.length) return { ok: false, error: t.notDeleted };
  revalidatePath("/invoicing");
  return { ok: true, count: data.length };
}
