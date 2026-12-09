/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { may, readAccess } from "@/lib/access";
import { initials } from "@/lib/dates";
import { getFormat, getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import { readVanCheckRules } from "@/lib/van-check-rule";
import { NOTIFS, type NotifKey, type PaymentTerm } from "./config";
import type { Company, Member, SettingsData } from "./view";

type MemberRow = {
  id: string;
  full_name: string;
  email: string;
  full_access: boolean;
  access: unknown;
  planning_depots: string[] | null;
  mfa_reset_requested_at: string | null;
  active: boolean;
  mfa: boolean;
  last_active_at: string | null;
};

type CompanyRow = {
  name: string;
  kvk: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  vat: string | null;
  payment_term_days: number;
  whatsapp: string | null;
  hours_deadline_day: number;
  hours_deadline_time: string;
  sick_report_before: string;
  swap_notice_hours: number;
  doc_review_days: number;
};

/** Everything the Settings page shows, read as the signed-in user. */
export async function loadSettings(): Promise<SettingsData> {
  const { supabase, user } = await requireUser();
  const now = new Date();
  const [t, tc, f] = await Promise.all([getT("settings"), getT("common"), getFormat()]);

  const [membersRes, companyRes, prefsRes, mfaRes, depotsRes, ruleRes, feeRes] = await Promise.all([
    supabase
      .from("team_members")
      .select("id, full_name, email, full_access, access, planning_depots, mfa_reset_requested_at, active, mfa, last_active_at")
      .order("sort")
      .order("full_name"),
    supabase.from("company_settings").select("name, kvk, address, email, phone, vat, payment_term_days, whatsapp, hours_deadline_day, hours_deadline_time, sick_report_before, swap_notice_hours, doc_review_days").eq("id", 1).maybeSingle(),
    supabase.from("notification_prefs").select("key, enabled").eq("user_id", user.id),
    // Live from Supabase Auth: who has an authenticator app set up.
    supabase.rpc("team_mfa_status"),
    // For the depots someone may plan.
    supabase.from("depots").select("id, city, sort, partner:partners(name, sort)"),
    // On its own: before migration 20261209160000 the column is not there, and the rest still loads.
    supabase.from("company_settings").select("van_check_rules").eq("id", 1).maybeSingle(),
    // On its own too: the fine fee comes with migration 20261209140000.
    supabase.from("company_settings").select("fine_admin_fee").eq("id", 1).maybeSingle(),
  ]);
  if (membersRes.error) throw new Error(t.errors.loadMembers(membersRes.error.message));
  if (companyRes.error) throw new Error(t.errors.loadCompany(companyRes.error.message));
  if (prefsRes.error) throw new Error(t.errors.loadNotifs(prefsRes.error.message));
  if (mfaRes.error) throw new Error(t.errors.loadMfa(mfaRes.error.message));
  if (depotsRes.error) throw new Error(t.errors.loadMembers(depotsRes.error.message));
  const enrolled = new Set(((mfaRes.data ?? []) as { email: string; enrolled: boolean }[]).filter((r) => r.enrolled).map((r) => r.email));

  const members: Member[] = ((membersRes.data ?? []) as MemberRow[]).map((m) => ({
    id: m.id,
    ini: initials(m.full_name) || m.full_name.slice(0, 2).toUpperCase(),
    name: m.full_name,
    email: m.email,
    fullAccess: m.full_access,
    access: readAccess(m.access),
    planningDepots: m.full_access ? null : m.planning_depots,
    me: m.email.toLowerCase() === user.email.toLowerCase(),
    last: m.last_active_at ? f.ago(m.last_active_at, now) : tc.never,
    mfa: enrolled.has(m.email.toLowerCase()),
    resetAsked: Boolean(m.mfa_reset_requested_at),
    active: m.active,
    raw: pickRaw(m, ["full_name", "active"]),
  }));

  const c = companyRes.data as CompanyRow | null;
  const company: Company = {
    name: c?.name ?? "",
    kvk: c?.kvk ?? "",
    address: c?.address ?? "",
    email: c?.email ?? "",
    phone: c?.phone ?? "",
    vat: c?.vat ?? "",
    paymentTermDays: (c?.payment_term_days === 30 ? 30 : 14) as PaymentTerm,
    whatsapp: c?.whatsapp ?? "",
    hoursDay: String(c?.hours_deadline_day ?? 2),
    hoursTime: (c?.hours_deadline_time ?? "12:00").slice(0, 5),
    sickBefore: (c?.sick_report_before ?? "06:00").slice(0, 5),
    swapHours: String(c?.swap_notice_hours ?? 48),
    reviewDays: String(c?.doc_review_days ?? 1),
  };

  const stored = new Map((prefsRes.data ?? []).map((p) => [p.key as string, Boolean(p.enabled)]));
  const notifs = Object.fromEntries(NOTIFS.map((n) => [n.key, stored.get(n.key) ?? n.def])) as Record<NotifKey, boolean>;

  type DepotRow = { id: string; city: string; sort: number; partner: { name: string; sort: number } | null };
  const depots = ((depotsRes.data ?? []) as unknown as DepotRow[])
    .sort((a, b) => (a.partner?.sort ?? 0) - (b.partner?.sort ?? 0) || a.sort - b.sort)
    .map((d) => {
      const partner = d.partner?.name ?? "";
      // "FedEx Schiphol"; a depot named after its partner keeps its own name.
      const label = !partner || d.city.toLowerCase().startsWith(partner.toLowerCase()) ? d.city : `${partner} ${d.city}`;
      return { id: d.id, label };
    });

  // Null: the database does not have the rules per step yet (Settings says so).
  const vanCheckRules = ruleRes.error ? null : (readVanCheckRules((ruleRes.data as { van_check_rules: unknown } | null)?.van_check_rules) ?? null);

  const feeRow = feeRes.error ? null : (feeRes.data as { fine_admin_fee: number | string } | null);
  const fineAdminFee = feeRow ? Number(feeRow.fine_admin_fee) : null;
  return { members, company, notifs, depots, vanCheckRules, fineAdminFee, canManageTeam: user.fullAccess, canEditCompany: may(user, "company", 2) };
}
