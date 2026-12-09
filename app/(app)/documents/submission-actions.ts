"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { applyDocChanges, docChangesSchema, setDocNumber } from "@/lib/id-documents/apply-changes";
import { getT } from "@/lib/i18n/server";
import { requireAccess } from "@/lib/supabase/server";
import type { DocChanges } from "@/lib/upload-documents";
import { asUploadKind, readDriverDocument, type DocReading, type ReadResult } from "./reading";

const UUID = /^[0-9a-f-]{36}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const BUCKET = "driver-documents";
const READ_COLUMNS: string = "driver_id, doc_type, photos, status, partner:partners(name), driver:drivers(full_name, first_name, last_name)";

/** Short-lived links to the photos a driver sent. Documents "edit" opens document files. */
export async function submissionPhotos(id: string): Promise<{ ok: true; urls: string[] } | { ok: false }> {
  const { supabase, allowed } = await requireAccess("documents", 2);
  if (!allowed || typeof id !== "string" || !UUID.test(id)) return { ok: false };
  const { data, error } = await supabase.from("document_submissions").select("photos").eq("id", id).maybeSingle();
  if (error || !data) return { ok: false };
  const paths = (data.photos ?? []) as string[];
  const signed = await supabase.storage.from(BUCKET).createSignedUrls(paths, 600);
  if (signed.error) return { ok: false };
  return { ok: true, urls: (signed.data ?? []).map((s) => s.signedUrl).filter((u): u is string => Boolean(u)) };
}

// ── Reading a sent document with AI ─────────────────────────────────────────

export type SubmissionReading = DocReading;
export type ReadSubmissionResult = ReadResult;

/**
 * Reads the photos of a document a driver sent with AI, when the office opens
 * it for review. Nothing is saved until a person accepts.
 */
export async function readSubmission(id: string): Promise<ReadSubmissionResult> {
  const { supabase, user, allowed } = await requireAccess("documents", 2);
  const t = await getT("upload");
  if (!allowed) return { ok: false, error: t.server.notAllowed };
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: t.files.invalid };
  const { data: row } = await supabase.from("document_submissions").select(READ_COLUMNS).eq("id", id).maybeSingle();
  const s = row as unknown as {
    driver_id: string;
    doc_type: string;
    photos: string[];
    status: string;
    partner: { name: string } | null;
    driver: { full_name: string; first_name: string | null; last_name: string | null } | null;
  } | null;
  if (!s || !s.driver) return { ok: false, error: t.files.notFound };
  if (s.status !== "pending") return { ok: false, error: t.files.invalid };
  return readDriverDocument(
    { supabase, user },
    { driverId: s.driver_id, type: s.doc_type, partner: s.partner?.name ?? null, paths: s.photos, driver: s.driver, source: "app" },
  );
}

// ── Accepting or sending back ───────────────────────────────────────────────

export type ReviewInput = {
  id: string;
  accept: boolean;
  expiresOn: string | null;
  issuedOn: string | null;
  note: string | null;
  /** The document's number, as read or typed; null to leave the one on file. */
  number?: string | null;
  /** Profile updates the reviewer ticked. */
  changes?: DocChanges;
};

export type ReviewResult = { ok: true; warnings: string[] } | { ok: false; reason: "access" | "input" | "reviewed" | "failed" };

/**
 * Accepts a document a driver sent (it goes on file with these dates, its
 * number and the profile updates ticked) or sends it back with a reason the
 * driver sees in the app.
 */
export async function reviewSubmission(input: ReviewInput): Promise<ReviewResult> {
  const ctx = await requireAccess("documents", 2);
  const { supabase, allowed } = ctx;
  if (!allowed) return { ok: false, reason: "access" };
  const { id, accept, expiresOn, issuedOn, note } = input ?? ({} as ReviewInput);
  if (typeof id !== "string" || !UUID.test(id) || typeof accept !== "boolean") return { ok: false, reason: "input" };
  if ((expiresOn && !ISO.test(expiresOn)) || (issuedOn && !ISO.test(issuedOn))) return { ok: false, reason: "input" };
  if (expiresOn && issuedOn && expiresOn < issuedOn) return { ok: false, reason: "input" };
  const tu = (await getT("upload")).server;
  const number = z.string().trim().max(40).nullish().safeParse(input.number);
  const changes = docChangesSchema(tu).safeParse(input.changes ?? {});
  if (accept && (!number.success || !changes.success)) return { ok: false, reason: "input" };

  // The type and driver come from the submission, never from the browser.
  const { data: sub } = accept
    ? await supabase.from("document_submissions").select("driver_id, doc_type, partner_id").eq("id", id).maybeSingle()
    : { data: null };

  const { error } = await supabase.rpc("review_document_submission", {
    submission: id,
    accept,
    expires_on: accept ? expiresOn || null : null,
    issued_on: accept ? issuedOn || null : null,
    note: typeof note === "string" ? note.trim().slice(0, 300) || null : null,
  });
  if (error) return { ok: false, reason: error.code === "55000" ? "reviewed" : "failed" };

  const warnings: string[] = [];
  const s = sub as { driver_id: string; doc_type: string; partner_id: string | null } | null;
  if (accept && s && number.success && changes.success) {
    const num = number.data || null;
    if (num) {
      const e = await setDocNumber(ctx.supabase, { driverId: s.driver_id, type: s.doc_type, partnerId: s.partner_id }, num);
      if (e) warnings.push(tu.couldNotSave(e));
    }
    const kind = asUploadKind(s.doc_type);
    if (kind) {
      warnings.push(
        ...(await applyDocChanges(ctx, { driverId: s.driver_id, kind, number: num, expiresOn: expiresOn || null }, changes.data, tu)),
      );
    }
    revalidatePath("/drivers");
    revalidatePath(`/drivers/${s.driver_id}`);
  }
  revalidatePath("/documents");
  return { ok: true, warnings };
}
