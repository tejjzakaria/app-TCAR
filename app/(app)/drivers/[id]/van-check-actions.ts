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
import { VAN_CHECK_ITEMS, vanCheckRulesJson, type VanCheckItem, type VanCheckOverrides } from "@/lib/van-check-rule";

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

/**
 * A driver's own rules for some steps of the van check; the other steps
 * follow the company's (Settings → Van check). Null or empty: all the company's.
 */
export async function setDriverVanRules(driverId: string, rules: VanCheckOverrides | null): Promise<VanRuleResult> {
  const some = rules && Object.keys(rules).length > 0;
  const json = some ? vanCheckRulesJson(rules, false) : null;
  if (some && !json) return { ok: false, error: (await getT("settings")).vanCheck.invalid };
  return updateDriver(driverId, { van_check_rules: json });
}

/**
 * Ask for these steps at the driver's next van check, whatever the rules say
 * (all of them when every step is picked), or take that back (null). Done by
 * itself per step once they finish a check with it.
 */
export async function askVanCheck(driverId: string, items: VanCheckItem[] | null): Promise<VanRuleResult> {
  const picked = items ? VAN_CHECK_ITEMS.filter((i) => items.includes(i)) : [];
  if (items && !picked.length) return { ok: false, error: (await getT("driver")).appPanel.vanRule.pickOne };
  const at = items ? new Date().toISOString() : null;
  const r = await updateDriver(driverId, {
    van_check_requested_at: at,
    van_check_asked: !items || picked.length === VAN_CHECK_ITEMS.length ? null : picked,
  });
  return r.ok ? { ok: true, at } : r;
}
