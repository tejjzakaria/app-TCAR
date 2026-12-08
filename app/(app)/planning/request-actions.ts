"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/supabase/server";

type Result = { ok: true; cancelled?: number } | { ok: false; reason: "gone" | "busy" | "denied" | "failed" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function reason(code: string | undefined): "gone" | "busy" | "denied" | "failed" {
  return code === "55000" ? "gone" : code === "23505" ? "busy" : code === "42501" ? "denied" : "failed";
}

function cleanNote(note: unknown): string | null {
  return typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null;
}

/**
 * Approves or rejects a driver's leave request. Approving marks the days as
 * not available and takes their planned shifts off the plan; the database
 * checks the rights (Planning or Leave, edit).
 */
export async function decideLeave(id: string, approve: boolean, note?: string): Promise<Result> {
  if (typeof id !== "string" || !UUID.test(id) || typeof approve !== "boolean") return { ok: false, reason: "failed" };
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("leave_decide", { request: id, approve, note: cleanNote(note) });
  if (error) return { ok: false, reason: reason(error.code) };
  revalidatePath("/planning");
  revalidatePath("/leave");
  return { ok: true, cancelled: Number(data ?? 0) };
}

/** Approves (the shift moves to the colleague) or rejects a swap the colleague accepted. */
export async function decideSwap(id: string, approve: boolean, note?: string): Promise<Result> {
  if (typeof id !== "string" || !UUID.test(id) || typeof approve !== "boolean") return { ok: false, reason: "failed" };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("swap_decide", { swap: id, approve, note: cleanNote(note) });
  if (error) return { ok: false, reason: reason(error.code) };
  revalidatePath("/planning");
  return { ok: true };
}

/**
 * Reopens leave a team leader decided in the driver app: an approval's
 * effects are undone and it waits for a decision again (Planning or Leave, edit).
 */
export async function reopenLeave(id: string): Promise<Result> {
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, reason: "failed" };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("leave_reopen", { request: id });
  if (error) return { ok: false, reason: reason(error.code) };
  revalidatePath("/planning");
  revalidatePath("/leave");
  return { ok: true };
}

/** Reopens a swap a team leader decided: an approved one moves the shift back to the driver who offered it. */
export async function reopenSwap(id: string): Promise<Result> {
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, reason: "failed" };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("swap_reopen", { swap: id });
  if (error) return { ok: false, reason: reason(error.code) };
  revalidatePath("/planning");
  return { ok: true };
}
