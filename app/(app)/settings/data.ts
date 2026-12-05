/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { may, readAccess } from "@/lib/access";
import { initials, timeAgo } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import { NOTIFS, type NotifKey, type PaymentTerm } from "./config";
import type { Company, Member, SettingsData } from "./view";

type MemberRow = {
  id: string;
  full_name: string;
  email: string;
  full_access: boolean;
  access: unknown;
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
};

/** Everything the Settings page shows, read as the signed-in user. */
export async function loadSettings(): Promise<SettingsData> {
  const { supabase, user } = await requireUser();
  const now = new Date();

  const [membersRes, companyRes, prefsRes, mfaRes] = await Promise.all([
    supabase
      .from("team_members")
      .select("id, full_name, email, full_access, access, active, mfa, last_active_at")
      .order("sort")
      .order("full_name"),
    supabase.from("company_settings").select("name, kvk, address, email, phone, vat, payment_term_days").eq("id", 1).maybeSingle(),
    supabase.from("notification_prefs").select("key, enabled").eq("user_id", user.id),
    // Live from Supabase Auth: who has an authenticator app set up.
    supabase.rpc("team_mfa_status"),
  ]);
  if (membersRes.error) throw new Error(`Could not load team members: ${membersRes.error.message}`);
  if (companyRes.error) throw new Error(`Could not load company details: ${companyRes.error.message}`);
  if (prefsRes.error) throw new Error(`Could not load notification settings: ${prefsRes.error.message}`);
  if (mfaRes.error) throw new Error(`Could not load two-step sign-in status: ${mfaRes.error.message}`);
  const enrolled = new Set(((mfaRes.data ?? []) as { email: string; enrolled: boolean }[]).filter((r) => r.enrolled).map((r) => r.email));

  const members: Member[] = ((membersRes.data ?? []) as MemberRow[]).map((m) => ({
    id: m.id,
    ini: initials(m.full_name) || m.full_name.slice(0, 2).toUpperCase(),
    name: m.full_name,
    email: m.email,
    fullAccess: m.full_access,
    access: readAccess(m.access),
    me: m.email.toLowerCase() === user.email.toLowerCase(),
    last: m.last_active_at ? timeAgo(m.last_active_at, now) : "Never",
    mfa: enrolled.has(m.email.toLowerCase()),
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
  };

  const stored = new Map((prefsRes.data ?? []).map((p) => [p.key as string, Boolean(p.enabled)]));
  const notifs = Object.fromEntries(NOTIFS.map((n) => [n.key, stored.get(n.key) ?? n.def])) as Record<NotifKey, boolean>;

  return { members, company, notifs, canManageTeam: user.fullAccess, canEditCompany: may(user, "company", 2) };
}
