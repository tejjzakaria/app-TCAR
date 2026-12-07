"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { may } from "@/lib/access";
import { getT } from "@/lib/i18n/server";
import { lineKey } from "@/lib/statement-pay";
import { requireUser } from "@/lib/supabase/server";

export type RatesResult = { ok: true } | { ok: false; error: string };

export type PartnerRatesInput = {
  partnerId: string;
  /** The first day of the month the rates apply from: "2026-12-01". */
  validFrom: string;
  /** The rates changed, per invoice line by its description. Null: drivers get nothing for that line. */
  rates: { line: string; rate: number | null }[];
};

const MONTH = /^\d{4}-(0[1-9]|1[0-2])-01$/;

/** Saves a partner's standard driver rates for some of its invoice lines from a month on; that month's rate for a line is replaced. */
export async function savePartnerRates(input: PartnerRatesInput): Promise<RatesResult> {
  const t = (await getT("partners")).rates;
  const { supabase, user } = await requireUser();
  if (!may(user, "invoicing", 2)) return { ok: false, error: t.noAccess };

  const okRate = (v: unknown) => v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1000);
  if (
    !input ||
    typeof input.partnerId !== "string" ||
    !input.partnerId ||
    typeof input.validFrom !== "string" ||
    !MONTH.test(input.validFrom) ||
    !Array.isArray(input.rates) ||
    input.rates.length === 0 ||
    input.rates.length > 200 ||
    input.rates.some((r) => !r || typeof r.line !== "string" || !lineKey(r.line) || r.line.length > 200 || !okRate(r.rate))
  )
    return { ok: false, error: t.invalid };

  const { error } = await supabase.from("statement_rates").upsert(
    input.rates.map((r) => ({
      partner_id: input.partnerId,
      driver_id: null,
      valid_from: input.validFrom,
      description: lineKey(r.line),
      rate: r.rate,
    })),
    { onConflict: "partner_id,driver_id,valid_from,description" },
  );
  if (error) return { ok: false, error: t.couldNotSave(error.message) };

  revalidatePath("/partners");
  revalidatePath("/invoicing");
  return { ok: true };
}
