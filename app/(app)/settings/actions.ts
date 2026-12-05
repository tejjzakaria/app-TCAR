"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { cleanAccess, may } from "@/lib/access";
import { requireUser } from "@/lib/supabase/server";
import { teamGuard } from "@/lib/tables/server";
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
export async function setMemberAccess(id: string, input: { fullAccess: unknown; access: unknown }): Promise<Result> {
  const { supabase, user } = await requireUser();
  if (!user.fullAccess) return { ok: false, error: "Only people with full access can change what others may do." };
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "Unknown team member." };
  if (typeof input?.fullAccess !== "boolean") return { ok: false, error: "Invalid value." };
  const access = cleanAccess(input.access);
  if (!access) return { ok: false, error: "Some of the permissions are not valid. Reload the page and try again." };

  const stop = await teamGuard(supabase, user, [id], { fullAccess: input.fullAccess, access: true });
  if (stop) return { ok: false, error: stop };

  const { data, error } = await supabase.from("team_members").update({ full_access: input.fullAccess, access }).eq("id", id).select("id");
  if (error) return { ok: false, error: error.code === "P0001" ? error.message : `Could not save the access: ${error.message}` };
  if (!data?.length) return { ok: false, error: "This team member no longer exists, or you cannot change them." };

  revalidatePath("/", "layout");
  return { ok: true };
}

const text = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * Put someone on the team list with the access they get (full access only).
 * They can sign in once a sign-in account with the same email exists in
 * Supabase Auth; the app itself cannot create those accounts.
 */
export async function addMember(input: { name: unknown; email: unknown; fullAccess: unknown; access: unknown }): Promise<Result> {
  const { supabase, user } = await requireUser();
  if (!user.fullAccess) return { ok: false, error: "Only people with full access can add team members." };
  const name = typeof input?.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!name) return { ok: false, error: "Enter their full name." };
  if (name.length > 80) return { ok: false, error: "The name can be 80 characters at most." };
  if (!EMAIL.test(email) || email.length > 200) return { ok: false, error: "Enter a valid email address." };
  if (typeof input?.fullAccess !== "boolean") return { ok: false, error: "Invalid value." };
  const access = cleanAccess(input.access);
  if (!access) return { ok: false, error: "Some of the permissions are not valid. Reload the page and try again." };

  const { data: existing, error: findError } = await supabase
    .from("team_members")
    .select("full_name")
    .ilike("email", email.replace(/[%_\\]/g, "\\$&"))
    .limit(1);
  if (findError) return { ok: false, error: `Could not check the team list: ${findError.message}` };
  if (existing?.length) return { ok: false, error: `${email} is already on the team, as ${existing[0].full_name}.` };

  const { error } = await supabase
    .from("team_members")
    .insert({ full_name: name, email, full_access: input.fullAccess, access, active: true });
  if (error) {
    if (error.code === "23505") return { ok: false, error: `${email} is already on the team.` };
    return { ok: false, error: error.code === "P0001" ? error.message : `Could not add the team member: ${error.message}` };
  }

  revalidatePath(PATH);
  return { ok: true };
}

/** Save the company details shown on invoices and documents. */
export async function saveCompany(input: Company): Promise<Result> {
  const { supabase, user } = await requireUser();
  if (!may(user, "company", 2)) return { ok: false, error: "You are not allowed to change the company details." };
  const name = text(input?.name, 120);
  const kvk = text(input?.kvk, 20).replace(/\s+/g, "");
  const email = text(input?.email, 200);
  const term = Number(input?.paymentTermDays);

  if (!name) return { ok: false, error: "Enter the company name." };
  if (kvk && !/^\d{8}$/.test(kvk)) return { ok: false, error: "The KVK number has 8 digits." };
  if (email && !EMAIL.test(email)) return { ok: false, error: "Enter a valid email address." };
  if (!(PAYMENT_TERMS as readonly number[]).includes(term)) return { ok: false, error: "The payment term is 14 or 30 days." };

  const row = {
    id: 1,
    name,
    kvk: kvk || null,
    address: text(input?.address) || null,
    email: email || null,
    phone: text(input?.phone, 40) || null,
    vat: text(input?.vat, 40) || null,
    payment_term_days: term,
  };
  const { error } = await supabase.from("company_settings").upsert(row, { onConflict: "id" });
  if (error)
    return {
      ok: false,
      error: `Could not save the company details: ${error.message}`,
    };

  revalidatePath(PATH);
  return { ok: true };
}

/** Turn one of the signed-in user's notifications on or off. */
export async function setNotification(key: string, enabled: boolean): Promise<Result> {
  const { supabase, user } = await requireUser();
  if (!NOTIFS.some((n) => n.key === key)) return { ok: false, error: "Unknown notification." };
  if (typeof enabled !== "boolean") return { ok: false, error: "Invalid value." };

  const { error } = await supabase.from("notification_prefs").upsert({ user_id: user.id, key, enabled }, { onConflict: "user_id,key" });
  if (error)
    return {
      ok: false,
      error: `Could not save the notification setting: ${error.message}`,
    };

  revalidatePath(PATH);
  return { ok: true };
}
