"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { getT } from "@/lib/i18n/server";
import { linkClient, TOKEN } from "./data";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Saves the driver's answers ({ "2026-12-07": true, … }) and note. The
 * database checks the link, skips days already past and rejects other weeks.
 */
export async function saveAvailability(
  token: string,
  days: Record<string, boolean>,
  note: string,
): Promise<{ ok: true; answeredAt: string } | { ok: false; error: string; gone?: boolean }> {
  const t = await getT("availability");
  if (typeof token !== "string" || !TOKEN.test(token)) return { ok: false, error: t.goneTitle, gone: true };
  const entries = days && typeof days === "object" ? Object.entries(days) : [];
  if (entries.length === 0 || entries.length > 7) return { ok: false, error: t.pickOne };
  if (!entries.every(([k, v]) => ISO_DATE.test(k) && typeof v === "boolean")) return { ok: false, error: t.error };
  const text = typeof note === "string" ? note.trim().slice(0, 500) : "";

  const { error } = await linkClient().rpc("availability_save", { link: token, days: Object.fromEntries(entries), note: text || null });
  if (error) {
    // P0001: the link no longer works, or the week is over.
    if (error.code === "P0001") return { ok: false, error: error.message.includes("over") ? t.weekOver : t.goneTitle, gone: true };
    return { ok: false, error: t.error };
  }
  revalidatePath(`/w/${token}`);
  revalidatePath("/planning");
  return { ok: true, answeredAt: new Date().toISOString() };
}
