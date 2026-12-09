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
import { asUploadKind, readDriverDocument, type ReadResult } from "./reading";

/**
 * "Read with AI" for a document already on a driver's file (the profile's
 * Files tab and the Documents page): its files, the read, and saving what a
 * person confirmed. Documents "edit" only.
 */

const UUID = /^[0-9a-f-]{36}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const BUCKET = "driver-documents";
const COLUMNS: string =
  "id, driver_id, doc_type, issued_on, expires_on, number_last4, reference, file_path, photos, partner:partners(name), driver:drivers(full_name, first_name, last_name)";

type Row = {
  id: string;
  driver_id: string;
  doc_type: string;
  issued_on: string | null;
  expires_on: string | null;
  number_last4: string | null;
  reference: string | null;
  file_path: string | null;
  photos: string[] | null;
  partner: { name: string } | null;
  driver: { full_name: string; first_name: string | null; last_name: string | null } | null;
};

/** Every file of the document: all its pages when kept, else the one file. */
const pathsOf = (r: Row) => (r.photos?.length ? r.photos : r.file_path ? [r.file_path] : []);

async function load(id: string) {
  const ctx = await requireAccess("documents", 2);
  if (!ctx.allowed || typeof id !== "string" || !UUID.test(id)) return { ctx, row: null };
  const { data } = await ctx.supabase.from("driver_documents").select(COLUMNS).eq("id", id).maybeSingle();
  return { ctx, row: data as unknown as Row | null };
}

export type OnFile = {
  /** Short-lived links to its files; a PDF is opened, not shown. */
  files: { url: string; pdf: boolean }[];
  issuedOn: string;
  expiresOn: string;
  /** Identity documents keep only the last 4; the others their reference. */
  last4: string | null;
  reference: string | null;
};

/** What is on file for the document now, with links to its files. */
export async function documentOnFile(id: string): Promise<{ ok: true; doc: OnFile } | { ok: false }> {
  const { ctx, row } = await load(id);
  if (!row) return { ok: false };
  const paths = pathsOf(row);
  const signed = paths.length ? await ctx.supabase.storage.from(BUCKET).createSignedUrls(paths, 600) : { data: [], error: null };
  if (signed.error) return { ok: false };
  return {
    ok: true,
    doc: {
      files: (signed.data ?? []).flatMap((s) => (s.signedUrl ? [{ url: s.signedUrl, pdf: (s.path ?? "").endsWith(".pdf") }] : [])),
      issuedOn: row.issued_on ?? "",
      expiresOn: row.expires_on ?? "",
      last4: row.number_last4,
      reference: row.reference,
    },
  };
}

/**
 * Reads the document's files with AI. The files go to OpenAI; only the
 * fields the form needs come back, and nothing is saved until a person does.
 */
export async function readDocumentOnFile(id: string): Promise<ReadResult> {
  const t = await getT("upload");
  const { ctx, row } = await load(id);
  if (!ctx.allowed) return { ok: false, error: t.server.notAllowed };
  if (!row || !row.driver) return { ok: false, error: t.files.notFound };
  return readDriverDocument(ctx, {
    driverId: row.driver_id,
    type: row.doc_type,
    partner: row.partner?.name ?? null,
    paths: pathsOf(row),
    driver: row.driver,
    source: "file",
  });
}

export type SaveOnFileInput = {
  id: string;
  issuedOn: string;
  expiresOn: string;
  /** As read or typed; "" leaves the number on file. */
  number: string;
  changes: DocChanges;
};

export type SaveOnFileResult = { ok: true; warnings: string[] } | { ok: false; error: string };

const day = z
  .string()
  .regex(ISO)
  .or(z.literal(""))
  .transform((v) => v || null);

/** Saves what the person confirmed: the dates, the number and the profile updates they ticked. */
export async function saveDocumentOnFile(input: SaveOnFileInput): Promise<SaveOnFileResult> {
  const tu = (await getT("upload")).server;
  const { ctx, row } = await load(input?.id);
  if (!ctx.allowed) return { ok: false, error: tu.notAllowed };
  if (!row) return { ok: false, error: tu.checkDocument };
  const parsed = z
    .object({
      issuedOn: day,
      expiresOn: day,
      number: z.string().trim().max(40),
      changes: docChangesSchema(tu),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? tu.checkDocument };
  const v = parsed.data;
  if (v.issuedOn && v.expiresOn && v.expiresOn < v.issuedOn) return { ok: false, error: tu.expiresBeforeIssued };

  const { error } = await ctx.supabase.from("driver_documents").update({ issued_on: v.issuedOn, expires_on: v.expiresOn }).eq("id", row.id);
  if (error) return { ok: false, error: error.code === "42501" ? tu.notAllowed : tu.couldNotSave(error.message) };

  const warnings: string[] = [];
  if (v.number) {
    const e = await setDocNumber(ctx.supabase, { id: row.id, type: row.doc_type }, v.number);
    if (e) warnings.push(tu.couldNotSave(e));
  }
  const kind = asUploadKind(row.doc_type);
  if (kind) {
    warnings.push(...(await applyDocChanges(ctx, { driverId: row.driver_id, kind, number: v.number || null, expiresOn: v.expiresOn }, v.changes, tu)));
  }
  revalidatePath("/documents");
  revalidatePath("/drivers");
  revalidatePath(`/drivers/${row.driver_id}`);
  revalidatePath("/dashboard");
  return { ok: true, warnings };
}
