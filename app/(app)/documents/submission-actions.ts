"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Short-lived links to the photos a driver sent. Documents "edit" opens document files. */
export async function submissionPhotos(id: string): Promise<{ ok: true; urls: string[] } | { ok: false }> {
  const { supabase, allowed } = await requireAccess("documents", 2);
  if (!allowed || typeof id !== "string" || !UUID.test(id)) return { ok: false };
  const { data, error } = await supabase.from("document_submissions").select("photos").eq("id", id).maybeSingle();
  if (error || !data) return { ok: false };
  const paths = (data.photos ?? []) as string[];
  const signed = await supabase.storage.from("driver-documents").createSignedUrls(paths, 600);
  if (signed.error) return { ok: false };
  return { ok: true, urls: (signed.data ?? []).map((s) => s.signedUrl).filter((u): u is string => Boolean(u)) };
}

export type ReviewInput = { id: string; accept: boolean; expiresOn: string | null; issuedOn: string | null; note: string | null };

/**
 * Accepts a document a driver sent (it goes on file with these dates) or
 * sends it back with a reason the driver sees in the app.
 */
export async function reviewSubmission(input: ReviewInput): Promise<{ ok: true } | { ok: false; reason: "access" | "input" | "reviewed" | "failed" }> {
  const { supabase, allowed } = await requireAccess("documents", 2);
  if (!allowed) return { ok: false, reason: "access" };
  const { id, accept, expiresOn, issuedOn, note } = input ?? ({} as ReviewInput);
  if (typeof id !== "string" || !UUID.test(id) || typeof accept !== "boolean") return { ok: false, reason: "input" };
  if ((expiresOn && !ISO.test(expiresOn)) || (issuedOn && !ISO.test(issuedOn))) return { ok: false, reason: "input" };
  if (expiresOn && issuedOn && expiresOn < issuedOn) return { ok: false, reason: "input" };
  const { error } = await supabase.rpc("review_document_submission", {
    submission: id,
    accept,
    expires_on: accept ? expiresOn || null : null,
    issued_on: accept ? issuedOn || null : null,
    note: typeof note === "string" ? note.trim().slice(0, 300) || null : null,
  });
  if (error) return { ok: false, reason: error.code === "55000" ? "reviewed" : "failed" };
  revalidatePath("/documents");
  return { ok: true };
}
