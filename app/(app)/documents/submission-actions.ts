"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { may } from "@/lib/access";
import { last4 } from "@/lib/crypto/pii";
import { IDENTITY_TYPES, type DocType } from "@/lib/documents";
import { applyDocChanges, docChangesSchema } from "@/lib/id-documents/apply-changes";
import { extractSubmittedDocument, IdExtractionError, type IdFile } from "@/lib/id-documents/extract";
import { getLocale, getT } from "@/lib/i18n/server";
import { LICENCE_CATEGORIES } from "@/lib/new-driver";
import { fold } from "@/lib/search";
import { requireAccess } from "@/lib/supabase/server";
import { UPLOAD_DOC_KINDS, type DocChanges, type DriverDocContext, type UploadDocKind } from "@/lib/upload-documents";
import { isBsn } from "@/lib/validate";
import { driverDocContext } from "./upload";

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

/** How a sent document's type is read and saved like an uploaded one (a BSN registration is a BSN letter). */
function asUploadKind(type: string): UploadDocKind | null {
  const kind = type === "BSN registration" ? "BSN letter" : type;
  return (UPLOAD_DOC_KINDS as readonly string[]).includes(kind) ? (kind as UploadDocKind) : null;
}

/** What the AI read from the photos, for the review form to prefill. Nothing of it is stored. */
export type SubmissionReading = {
  /** The type the driver sent it as, in Upload document terms (a selfie is not read). */
  kind: UploadDocKind;
  number: string;
  issuedOn: string;
  expiresOn: string;
  holder: { name: string; dateOfBirth: string | null };
  details: {
    nationality: string | null;
    /** Only for people allowed to edit private details. */
    bsn: string | null;
    workPermission: string | null;
    licences: string[] | null;
    automaticOnly: boolean | null;
  };
  /** What the photos show when it is not what the driver said ("Passport"); else null. */
  otherKind: string | null;
  /** The name on the document against the driver's: null when no name was read. */
  name: "match" | "partly" | "different" | null;
  /** The partner printed on a badge when it is not the one the driver chose; else null. */
  otherPartner: string | null;
  photoProblem: string | null;
  notes: string | null;
  /** What the driver has on file, to propose profile updates against. */
  ctx: DriverDocContext;
};

export type ReadSubmissionResult = { ok: true; reading: SubmissionReading } | { ok: false; error: string };

const iso = (v: string | null) => (v && ISO.test(v) ? v : "");
const clean = (v: string | null, max = 80) => (v && v.trim() ? v.trim().slice(0, max) : null);
const words = (s: string | null | undefined) =>
  fold(s ?? "")
    .split(/[\s\-']+/)
    .filter((w) => w.length > 1);

/** Does the printed name match the driver's? Middle names may be missing on file. */
function compareName(
  holder: { first_names: string | null; last_name: string | null },
  driver: { full_name: string; first_name: string | null; last_name: string | null },
): SubmissionReading["name"] {
  const last = words(holder.last_name);
  const first = words(holder.first_names);
  if (!last.length && !first.length) return null;
  const names = new Set([...words(driver.full_name), ...words(driver.first_name), ...words(driver.last_name)]);
  const lastOk = last.length > 0 && last.every((w) => names.has(w));
  const firstOk = first.some((w) => names.has(w));
  if (lastOk && firstOk) return "match";
  if (lastOk || (firstOk && last.some((w) => names.has(w)))) return "partly";
  return "different";
}

/**
 * Reads the photos of a document a driver sent with OpenAI (the same model
 * and account as Upload document), when the office opens it for review. The
 * photos go to OpenAI; only the fields the review form needs come back, and
 * nothing is saved until a person accepts.
 */
export async function readSubmission(id: string): Promise<ReadSubmissionResult> {
  const { supabase, user, allowed } = await requireAccess("documents", 2);
  const t = await getT("upload");
  if (!allowed) return { ok: false, error: t.server.notAllowed };
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: t.files.invalid };
  const { data: row } = await supabase.from("document_submissions").select(READ_COLUMNS).eq("id", id)
    .maybeSingle();
  const s = row as unknown as {
    driver_id: string;
    doc_type: string;
    photos: string[];
    status: string;
    partner: { name: string } | null;
    driver: { full_name: string; first_name: string | null; last_name: string | null } | null;
  } | null;
  if (!s || !s.driver) return { ok: false, error: t.files.notFound };
  const kind = asUploadKind(s.doc_type);
  if (s.status !== "pending" || !kind) return { ok: false, error: t.files.invalid };

  const files: IdFile[] = [];
  for (const path of s.photos.slice(0, 4)) {
    const { data, error } = await supabase.storage.from(BUCKET).download(path);
    if (error || !data) return { ok: false, error: t.files.notFound };
    const mime = path.endsWith(".png") ? "image/png" : path.endsWith(".pdf") ? "application/pdf" : "image/jpeg";
    files.push({ mime, data: Buffer.from(await data.arrayBuffer()), name: path.slice(path.lastIndexOf("/") + 1) });
  }

  let x;
  let ctx;
  try {
    [{ data: x }, ctx] = await Promise.all([
      extractSubmittedDocument(files, { type: s.doc_type, partner: s.partner?.name ?? null }, (await getLocale()) === "nl" ? "Dutch" : "English"),
      driverDocContext(s.driver_id),
    ]);
  } catch (error) {
    if (error instanceof IdExtractionError) return { ok: false, error: error.message };
    console.error("Submission extraction failed", error);
    return { ok: false, error: t.files.unreadable };
  }
  if (!ctx) return { ok: false, error: t.files.notFound };

  const shown = x.kind === "BSN letter" ? "BSN registration" : x.kind;
  const sameKind = shown === s.doc_type;
  const categories = x.details.licence_categories
    .map((c) => c.trim().toUpperCase())
    .filter((c) => (LICENCE_CATEGORIES as readonly string[]).includes(c));
  const bsn = x.details.bsn?.replace(/\D/g, "") ?? "";
  const printedPartner = clean(x.partner, 60);
  const otherPartner =
    kind === "Partner badge" && printedPartner && s.partner && !fold(printedPartner).includes(fold(s.partner.name)) && !fold(s.partner.name).includes(fold(printedPartner))
      ? printedPartner
      : null;
  const name = [x.holder.first_names, x.holder.name_prefix, x.holder.last_name]
    .map((v) => clean(v))
    .filter(Boolean)
    .join(" ");

  return {
    ok: true,
    reading: {
      kind,
      number: clean(x.number, 40) ?? "",
      issuedOn: iso(x.issued_on),
      expiresOn: iso(x.expires_on),
      holder: { name, dateOfBirth: iso(x.holder.date_of_birth) || null },
      // Profile updates only from a document that is what the driver said it is.
      details: sameKind
        ? {
            nationality: clean(x.details.nationality, 60),
            bsn: may(user, "private", 2) && isBsn(bsn) ? bsn.padStart(9, "0") : null,
            workPermission: kind === "Residence permit" ? clean(x.details.work_permission, 120) : null,
            licences: kind === "Driving licence" && categories.length ? [...new Set(categories)] : null,
            automaticOnly: kind === "Driving licence" ? x.details.automatic_only : null,
          }
        : { nationality: null, bsn: null, workPermission: null, licences: null, automaticOnly: null },
      otherKind: sameKind ? null : x.kind,
      name: compareName(x.holder, s.driver),
      otherPartner,
      photoProblem: clean(x.photo_problem, 200),
      notes: clean(x.notes, 300),
      ctx,
    },
  };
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
      // Identity documents keep only the last 4; the others keep the number as a reference.
      const identity = IDENTITY_TYPES.includes(s.doc_type as DocType);
      let q = supabase
        .from("driver_documents")
        .update({ number_last4: identity ? last4(num) : null, reference: identity ? null : num })
        .eq("driver_id", s.driver_id)
        .eq("doc_type", s.doc_type);
      q = s.partner_id ? q.eq("partner_id", s.partner_id) : q.is("partner_id", null);
      const { error: e } = await q;
      if (e) warnings.push(tu.couldNotSave(e.message));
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
