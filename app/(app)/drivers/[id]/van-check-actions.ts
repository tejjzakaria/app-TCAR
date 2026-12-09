"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { may } from "@/lib/access";
import { getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { vanCheckRuleJson, type VanCheckRule } from "@/lib/van-check-rule";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type VanRuleResult = { ok: true; at?: string | null } | { ok: false; error: string };

async function updateDriver(driverId: string, row: Record<string, unknown>): Promise<VanRuleResult> {
  const { supabase, user } = await requireUser();
  const t = (await getT("driver")).appPanel.vanRule;
  if (!may(user, "drivers", 2)) return { ok: false, error: t.notAllowed };
  if (!UUID.test(driverId)) return { ok: false, error: t.failed };
  const { data, error } = await supabase.from("drivers").update(row).eq("id", driverId).select("id");
  if (error) return { ok: false, error: `${t.failed} (${error.message})` };
  if (!data?.length) return { ok: false, error: t.notAllowed };
  revalidatePath(`/drivers/${driverId}`);
  return { ok: true };
}

/** A driver's own van photo rule, or null to follow the company's (Settings → Van check). */
export async function setDriverVanRule(driverId: string, rule: VanCheckRule | null): Promise<VanRuleResult> {
  const json = rule === null ? null : vanCheckRuleJson(rule);
  if (rule !== null && !json) return { ok: false, error: (await getT("settings")).vanCheck.invalid };
  return updateDriver(driverId, { van_check_rule: json });
}

/**
 * Ask for the six photos at the driver's next van check, whatever the rule
 * says, or take that back. Done by itself once they finish a check with photos.
 */
export async function askVanPhotos(driverId: string, ask: boolean): Promise<VanRuleResult> {
  const at = ask ? new Date().toISOString() : null;
  const r = await updateDriver(driverId, { van_check_requested_at: at });
  return r.ok ? { ok: true, at } : r;
}
