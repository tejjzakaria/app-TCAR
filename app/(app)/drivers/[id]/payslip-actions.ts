"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;

export type PayslipInput = { driverId: string; month: string; net: number | null; paidOn: string | null; path: string };

/**
 * Records a payslip uploaded to the payslips bucket. A second one for the
 * same month replaces the first (its file is removed).
 */
export async function savePayslip(input: PayslipInput): Promise<{ ok: boolean }> {
  const { supabase, allowed } = await requireAccess("payroll", 2);
  if (!allowed || !input) return { ok: false };
  const { driverId, month, net, paidOn, path } = input;
  if (typeof driverId !== "string" || !UUID.test(driverId)) return { ok: false };
  if (typeof month !== "string" || !/^\d{4}-\d{2}$/.test(month)) return { ok: false };
  if (paidOn !== null && (typeof paidOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(paidOn))) return { ok: false };
  if (net !== null && (typeof net !== "number" || !Number.isFinite(net) || net < 0)) return { ok: false };
  if (typeof path !== "string" || !path.startsWith(`${driverId}/${month}-`)) return { ok: false };

  const { data: old } = await supabase.from("payslips").select("file_path").eq("driver_id", driverId).eq("month", `${month}-01`).maybeSingle();
  const { error } = await supabase
    .from("payslips")
    .upsert({ driver_id: driverId, month: `${month}-01`, net_amount: net, paid_on: paidOn, file_path: path }, { onConflict: "driver_id,month" });
  if (error) return { ok: false };
  if (old?.file_path && old.file_path !== path) await supabase.storage.from("payslips").remove([old.file_path]);
  revalidatePath(`/drivers/${driverId}`);
  return { ok: true };
}

/** Changes the net pay and paid date of a payslip, keeping its file. */
export async function updatePayslip(input: { id: string; driverId: string; net: number | null; paidOn: string | null }): Promise<{ ok: boolean }> {
  const { supabase, allowed } = await requireAccess("payroll", 2);
  if (!allowed || !input) return { ok: false };
  const { id, driverId, net, paidOn } = input;
  if (typeof id !== "string" || !UUID.test(id) || typeof driverId !== "string" || !UUID.test(driverId)) return { ok: false };
  if (paidOn !== null && (typeof paidOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(paidOn))) return { ok: false };
  if (net !== null && (typeof net !== "number" || !Number.isFinite(net) || net < 0)) return { ok: false };
  const { data, error } = await supabase.from("payslips").update({ net_amount: net, paid_on: paidOn }).eq("id", id).eq("driver_id", driverId).select("id");
  if (error || !data?.length) return { ok: false };
  revalidatePath(`/drivers/${driverId}`);
  return { ok: true };
}

/** A short-lived link to open a payslip. */
export async function payslipLink(id: string): Promise<{ ok: true; url: string } | { ok: false }> {
  const { supabase, allowed } = await requireAccess("payroll", 1);
  if (!allowed || typeof id !== "string" || !UUID.test(id)) return { ok: false };
  const { data } = await supabase.from("payslips").select("file_path").eq("id", id).maybeSingle();
  if (!data) return { ok: false };
  const { data: signed, error } = await supabase.storage.from("payslips").createSignedUrl(data.file_path, 300);
  return error || !signed ? { ok: false } : { ok: true, url: signed.signedUrl };
}

/** Removes a payslip and its file (Payroll "edit and delete"). */
export async function deletePayslip(id: string, driverId: string): Promise<{ ok: boolean }> {
  const { supabase, allowed } = await requireAccess("payroll", 3);
  if (!allowed || typeof id !== "string" || !UUID.test(id)) return { ok: false };
  const { data, error } = await supabase.from("payslips").delete().eq("id", id).select("file_path");
  if (error || !data?.length) return { ok: false };
  await supabase.storage.from("payslips").remove([data[0].file_path as string]);
  revalidatePath(`/drivers/${driverId}`);
  return { ok: true };
}
