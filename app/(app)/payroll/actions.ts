"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { getT } from "@/lib/i18n/server";
import { requireAccess } from "@/lib/supabase/server";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ["Open", "Exported", "Closed"];

export type NewPeriod = {
  employer: unknown;
  adp_client_number: unknown;
  year: unknown;
  period: unknown;
  starts_on: unknown;
  ends_on: unknown;
  status: unknown;
};

/** Adds a payroll period. The database fills in when it was exported. */
export async function addPayrollPeriod(input: NewPeriod): Promise<{ ok: true } | { ok: false; error: string; field?: string }> {
  const [{ supabase, allowed }, t, tt] = await Promise.all([requireAccess("payroll", 2), getT("payroll"), getT("table")]);
  if (!allowed) return { ok: false, error: t.errNoAccess };

  const employer = typeof input.employer === "string" ? input.employer.trim() : "";
  const adp = typeof input.adp_client_number === "string" ? input.adp_client_number.trim() : "";
  const year = Number(input.year);
  const period = Number(input.period);
  const startsOn = typeof input.starts_on === "string" ? input.starts_on : "";
  const endsOn = typeof input.ends_on === "string" ? input.ends_on : "";
  const status = typeof input.status === "string" && STATUSES.includes(input.status) ? input.status : "Open";
  const labels = tt.fields.payroll_periods;

  if (!employer || employer.length > 80) return { ok: false, error: tt.empty(labels.employer), field: "employer" };
  if (adp.length > 40) return { ok: false, error: tt.notAllowedValue(labels.adp_client_number), field: "adp_client_number" };
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return { ok: false, error: tt.notAllowedValue(t.year), field: "year" };
  if (!Number.isInteger(period) || period < 1 || period > 13) return { ok: false, error: tt.notAllowedValue(t.period), field: "period" };
  if (!ISO.test(startsOn) || Number.isNaN(Date.parse(startsOn))) return { ok: false, error: tt.empty(labels.starts_on), field: "starts_on" };
  if (!ISO.test(endsOn) || Number.isNaN(Date.parse(endsOn))) return { ok: false, error: tt.empty(labels.ends_on), field: "ends_on" };
  if (endsOn < startsOn) return { ok: false, error: t.errOrder, field: "ends_on" };

  const { error } = await supabase.from("payroll_periods").insert({
    employer,
    adp_client_number: adp || null,
    year,
    period,
    starts_on: startsOn,
    ends_on: endsOn,
    status,
  });
  if (error) {
    if (error.code === "23505") return { ok: false, error: t.errDuplicate, field: "period" };
    if (error.code === "42501") return { ok: false, error: t.errNoAccess };
    return { ok: false, error: t.errFailed(error.message) };
  }
  revalidatePath("/payroll");
  return { ok: true };
}
