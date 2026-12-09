"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { FunctionsHttpError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { cleanAccess, cleanDepots, may } from "@/lib/access";
import { getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { teamGuard } from "@/lib/tables/server";
import { vanCheckRulesJson, type VanCheckRules } from "@/lib/van-check-rule";
import { NOTIFS, PAYMENT_TERMS } from "./config";
import type { Company } from "./view";

export type Result = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PATH = "/settings";

/**
 * Set what a team member may see and do (full access only). Nobody changes
 * their own access, and one active member with full access always stays.
 */
export async function setMemberAccess(
  id: string,
  input: { fullAccess: unknown; access: unknown; planningDepots?: unknown },
): Promise<Result> {
  const { supabase, user } = await requireUser();
  const t = (await getT("settings")).errors;
  if (!user.fullAccess) return { ok: false, error: t.onlyFullChange };
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: t.unknownMember };
  if (typeof input?.fullAccess !== "boolean") return { ok: false, error: t.invalidValue };
  const access = cleanAccess(input.access);
  if (!access) return { ok: false, error: t.badPermissions };
  const planningDepots = depotsFor(input.fullAccess, access, input.planningDepots);
  if (planningDepots === undefined) return { ok: false, error: t.badPermissions };

  const stop = await teamGuard(supabase, user, [id], { fullAccess: input.fullAccess, access: true });
  if (stop) return { ok: false, error: stop };

  const { data, error } = await supabase
    .from("team_members")
    .update({ full_access: input.fullAccess, access, planning_depots: planningDepots })
    .eq("id", id)
    .select("id");
  if (error) return { ok: false, error: error.code === "P0001" ? error.message : t.saveAccess(error.message) };
  if (!data?.length) return { ok: false, error: t.memberGone };

  revalidatePath("/", "layout");
  return { ok: true };
}

/** The depots to store: null (every depot) unless they plan with a depot limit. Undefined when invalid. */
function depotsFor(fullAccess: boolean, access: ReturnType<typeof cleanAccess>, raw: unknown): string[] | null | undefined {
  if (raw === undefined) return null;
  const depots = cleanDepots(raw);
  if (depots === undefined) return undefined;
  return fullAccess || !access?.planning ? null : depots;
}

const text = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * Put someone on the team list with the access they get (full access only).
 * They can sign in once a sign-in account with the same email exists in
 * Supabase Auth; the app itself cannot create those accounts.
 */
export async function addMember(input: {
  name: unknown;
  email: unknown;
  fullAccess: unknown;
  access: unknown;
  planningDepots?: unknown;
}): Promise<Result> {
  const { supabase, user } = await requireUser();
  const t = (await getT("settings")).errors;
  if (!user.fullAccess) return { ok: false, error: t.onlyFullAdd };
  const name = typeof input?.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!name) return { ok: false, error: t.enterName };
  if (name.length > 80) return { ok: false, error: t.nameTooLong };
  if (!EMAIL.test(email) || email.length > 200) return { ok: false, error: t.invalidEmail };
  if (typeof input?.fullAccess !== "boolean") return { ok: false, error: t.invalidValue };
  const access = cleanAccess(input.access);
  if (!access) return { ok: false, error: t.badPermissions };
  const planningDepots = depotsFor(input.fullAccess, access, input.planningDepots);
  if (planningDepots === undefined) return { ok: false, error: t.badPermissions };

  const { data: existing, error: findError } = await supabase
    .from("team_members")
    .select("full_name")
    .ilike("email", email.replace(/[%_\\]/g, "\\$&"))
    .limit(1);
  if (findError) return { ok: false, error: t.checkTeam(findError.message) };
  if (existing?.length) return { ok: false, error: t.alreadyAs(email, existing[0].full_name) };

  const { error } = await supabase
    .from("team_members")
    .insert({ full_name: name, email, full_access: input.fullAccess, access, planning_depots: planningDepots, active: true });
  if (error) {
    if (error.code === "23505") return { ok: false, error: t.already(email) };
    return { ok: false, error: error.code === "P0001" ? error.message : t.addMember(error.message) };
  }

  revalidatePath(PATH);
  return { ok: true };
}

/**
 * Reset a team member's two-step sign-in (full access only, never your own):
 * their authenticator is removed and every session of theirs ends, so they
 * link a new authenticator at their next sign-in. The database checks it again.
 */
export async function resetMemberMfa(id: string): Promise<Result> {
  const { supabase, user } = await requireUser();
  const t = (await getT("settings")).errors;
  if (!user.fullAccess) return { ok: false, error: t.onlyFullReset };
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: t.unknownMember };
  const { error } = await supabase.rpc("reset_member_mfa", { member: id });
  if (error) {
    if (error.code === "42501") return { ok: false, error: t.onlyFullReset };
    if (error.code === "P0002") return { ok: false, error: t.memberGone };
    if (error.code === "22023") return { ok: false, error: t.resetOwn };
    return { ok: false, error: t.resetFailed(error.message) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** This site's address, for links in emails (the invite opens /auth/invite here). */
async function siteOrigin(): Promise<string | null> {
  const h = await headers();
  const origin = h.get("origin");
  if (origin && /^https?:\/\/[^/]+$/.test(origin)) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return null;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Email the Supabase sign-in invite to someone on the team list (full access
 * only). The `invite-member` Edge Function sends it: the key that creates
 * sign-in accounts stays inside Supabase, and the function checks the caller
 * again with their own session.
 */
export async function inviteMember(email: unknown): Promise<Result> {
  const { supabase, user } = await requireUser();
  const t = (await getT("settings")).errors;
  if (!user.fullAccess) return { ok: false, error: t.onlyFullInvite };
  const address = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!EMAIL.test(address) || address.length > 200) return { ok: false, error: t.invalidEmail };

  const origin = await siteOrigin();
  const { error } = await supabase.functions.invoke("invite-member", {
    body: { email: address, redirectTo: origin ? `${origin}/auth/invite` : undefined },
  });
  if (!error) return { ok: true };

  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response;
    const body = (await res.json().catch(() => null)) as { error?: unknown; code?: unknown } | null;
    // The function answers in English; show its common answers in the page's language.
    if (body?.code === "exists") return { ok: false, error: t.inviteExists(address) };
    if (body?.code === "smtp") return { ok: false, error: t.inviteSmtp };
    if (body?.code === "rate") return { ok: false, error: t.inviteRate };
    if (typeof body?.error === "string") {
      if (res.status === 401) return { ok: false, error: t.inviteSession };
      if (res.status === 403) return { ok: false, error: t.onlyFullInvite };
      if (res.status === 404) return { ok: false, error: t.inviteNotOnTeam(address) };
      return { ok: false, error: body.error };
    }
    if (res.status === 404) return { ok: false, error: t.inviteNotSetUp };
  }
  return { ok: false, error: t.inviteUnreachable };
}

/** Save the company details shown on invoices and documents. */
export async function saveCompany(input: Company): Promise<Result> {
  const { supabase, user } = await requireUser();
  const t = (await getT("settings")).errors;
  if (!may(user, "company", 2)) return { ok: false, error: t.companyNotAllowed };
  const name = text(input?.name, 120);
  const kvk = text(input?.kvk, 20).replace(/\s+/g, "");
  const email = text(input?.email, 200);
  const term = Number(input?.paymentTermDays);

  if (!name) return { ok: false, error: t.enterCompany };
  if (kvk && !/^\d{8}$/.test(kvk)) return { ok: false, error: t.kvk };
  if (email && !EMAIL.test(email)) return { ok: false, error: t.invalidEmail };
  if (!(PAYMENT_TERMS as readonly number[]).includes(term)) return { ok: false, error: t.term };
  const whatsapp = text(input?.whatsapp, 40);
  if (whatsapp && !/^\+?[\d\s().-]{8,20}$/.test(whatsapp)) return { ok: false, error: t.whatsapp };
  const hoursDay = Number(input?.hoursDay);
  const hoursTime = text(input?.hoursTime, 5);
  const sickBefore = text(input?.sickBefore, 5);
  const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!Number.isInteger(hoursDay) || hoursDay < 1 || hoursDay > 7 || !HHMM.test(hoursTime) || !HHMM.test(sickBefore)) return { ok: false, error: t.deadlineTime };
  const swapHours = Number(input?.swapHours);
  if (!Number.isInteger(swapHours) || swapHours < 0 || swapHours > 336) return { ok: false, error: t.swapHours };
  const reviewDays = Number(input?.reviewDays);
  if (!Number.isInteger(reviewDays) || reviewDays < 0 || reviewDays > 14) return { ok: false, error: t.reviewDays };

  const row = {
    id: 1,
    name,
    kvk: kvk || null,
    address: text(input?.address) || null,
    email: email || null,
    phone: text(input?.phone, 40) || null,
    vat: text(input?.vat, 40) || null,
    payment_term_days: term,
    whatsapp: whatsapp || null,
    hours_deadline_day: hoursDay,
    hours_deadline_time: hoursTime,
    sick_report_before: sickBefore,
    swap_notice_hours: swapHours,
    doc_review_days: reviewDays,
  };
  const { error } = await supabase.from("company_settings").upsert(row, { onConflict: "id" });
  if (error)
    return {
      ok: false,
      error: t.saveCompany(error.message),
    };

  revalidatePath(PATH);
  return { ok: true };
}

/** Save when the driver app asks for each step of the van check (Settings → Van check). */
export async function saveVanCheckRules(input: VanCheckRules): Promise<Result> {
  const { supabase, user } = await requireUser();
  const t = (await getT("settings")).vanCheck;
  if (!may(user, "company", 2)) return { ok: false, error: t.notAllowed };
  const rules = vanCheckRulesJson(input, true);
  if (!rules) return { ok: false, error: t.invalid };
  const { data, error } = await supabase.from("company_settings").update({ van_check_rules: rules }).eq("id", 1).select("id");
  if (error) return { ok: false, error: t.save(error.message) };
  if (!data?.length) return { ok: false, error: t.notAllowed };
  revalidatePath(PATH);
  return { ok: true };
}

/** Settings → Fines: the administration fee a new traffic fine gets, in euros, VAT excluded. Recorded fines keep theirs. */
export async function saveFineAdminFee(input: unknown): Promise<Result> {
  const { supabase, user } = await requireUser();
  const t = (await getT("settings")).fineFee;
  if (!may(user, "company", 2)) return { ok: false, error: t.notAllowed };
  const fee = typeof input === "number" ? Math.round(input * 100) / 100 : NaN;
  if (!Number.isFinite(fee) || fee < 0 || fee > 1000) return { ok: false, error: t.invalid };
  const { data, error } = await supabase.from("company_settings").update({ fine_admin_fee: fee }).eq("id", 1).select("id");
  if (error) return { ok: false, error: t.save(error.message) };
  if (!data?.length) return { ok: false, error: t.notAllowed };
  revalidatePath(PATH);
  return { ok: true };
}

/** Turn one of the signed-in user's notifications on or off. */
export async function setNotification(key: string, enabled: boolean): Promise<Result> {
  const { supabase, user } = await requireUser();
  const t = (await getT("settings")).errors;
  if (!NOTIFS.some((n) => n.key === key)) return { ok: false, error: t.unknownNotif };
  if (typeof enabled !== "boolean") return { ok: false, error: t.invalidValue };

  const { error } = await supabase.from("notification_prefs").upsert({ user_id: user.id, key, enabled }, { onConflict: "user_id,key" });
  if (error)
    return {
      ok: false,
      error: t.saveNotif(error.message),
    };

  revalidatePath(PATH);
  return { ok: true };
}
