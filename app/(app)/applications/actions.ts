"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATES = ["new", "invited", "declined"] as const;

/** Invites, declines or resets (undo) one application. */
export async function setApplicationState(id: string, state: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "Invalid application." };
  if (!(STATES as readonly string[]).includes(state)) return { ok: false, error: "Invalid decision." };

  const { data, error } = await supabase.from("applications").update({ state }).eq("id", id).select("id");
  if (error) return { ok: false, error: "Could not save the decision. Try again." };
  if (!data || data.length === 0) return { ok: false, error: "Application not found." };

  revalidatePath("/applications");
  return { ok: true };
}
