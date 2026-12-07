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
import { RATE_COLUMN, type RateKey } from "@/lib/statement-pay";
import { requireUser } from "@/lib/supabase/server";

export type RatesResult = { ok: true } | { ok: false; error: string };

export type PartnerRatesInput = {
  partnerId: string;
  /** The first day of the month the rates apply from: "2026-12-01". */
  validFrom: string;
  /** Null: drivers are not paid that way. */
  rates: Record<RateKey, number | null>;
};

const MONTH = /^\d{4}-(0[1-9]|1[0-2])-01$/;

/** Saves a partner's standard driver rates from a month on; that month's set is replaced when there is one. */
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
    !input.rates ||
    typeof input.rates !== "object" ||
    RATES.some((k) => !okRate(input.rates[k]))
  )
    return { ok: false, error: t.invalid };

  const { error } = await supabase.from("partner_rates").upsert(
    {
      partner_id: input.partnerId,
      valid_from: input.validFrom,
      ...Object.fromEntries(RATES.map((k) => [RATE_COLUMN[k], input.rates[k]])),
    },
    { onConflict: "partner_id,valid_from" },
  );
  if (error) return { ok: false, error: t.couldNotSave(error.message) };

  revalidatePath("/partners");
  revalidatePath("/invoicing");
  return { ok: true };
}
