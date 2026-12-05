"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { encryptPii, last4, normalizePii } from "@/lib/crypto/pii";
import { IDENTITY_TYPES, storedDocType } from "@/lib/documents";
import { fetchAll } from "@/lib/fetch-all";
import { extractUploadedDocuments, IdExtractionError, type IdFile } from "@/lib/id-documents/extract";
import { LICENCE_CATEGORIES } from "@/lib/new-driver";
import { fold } from "@/lib/search";
import { may } from "@/lib/access";
import { requireUser } from "@/lib/supabase/server";
import {
  ID_KINDS,
  MAX_UPLOAD_FILES,
  UPLOAD_DOC_KINDS,
  UPLOAD_PATH,
  type Candidate,
  type DriverDocContext,
  type FoundDocument,
  type SaveDocumentInput,
  type UploadDocKind,
} from "@/lib/upload-documents";
import { isBsn } from "@/lib/validate";

const BUCKET = "driver-documents";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MIME = { jpg: "image/jpeg", png: "image/png", pdf: "application/pdf" } as const;

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];

export type UploadContext = {
  canUpload: boolean;
  canSavePrivate: boolean;
  drivers: { id: string; name: string; employment: string }[];
  partners: { id: string; name: string }[];
};

/** Who may do what in the Upload document dialog, with the drivers and partners to pick from. */
export async function uploadContext(): Promise<UploadContext> {
  const { supabase, user } = await requireUser();
  const [drivers, partners] = await Promise.all([
    fetchAll<{ id: string; full_name: string; employment: string }>(
      (from, to) => supabase.from("drivers").select("id, full_name, employment").order("full_name").order("id").range(from, to),
      "drivers",
    ),
    supabase.from("partners").select("id, name").order("sort"),
  ]);
  return {
    canUpload: may(user, "documents", 2),
    canSavePrivate: may(user, "private", 2),
    drivers: drivers.map((d) => ({ id: d.id, name: d.full_name, employment: d.employment })),
    partners: (partners.data ?? []) as { id: string; name: string }[],
  };
}

// ── Reading and cross-referencing ───────────────────────────────────────────

export type ReadUploadsResult =
  { ok: true; documents: FoundDocument[]; unused: string[]; notes: string | null } | { ok: false; error: string };

const validPaths = (paths: unknown): paths is string[] =>
  Array.isArray(paths) &&
  paths.length > 0 &&
  paths.length <= MAX_UPLOAD_FILES &&
  paths.every((p) => typeof p === "string" && UPLOAD_PATH.test(p)) &&
  new Set(paths.map((p) => p.split("/")[1])).size === 1;

const iso = (v: string | null) => (v && ISO.test(v) ? v : null);
const clean = (v: string | null, max = 80) => (v && v.trim() ? v.trim().slice(0, max) : null);
/** Name words of 2+ letters, without accents. */
const words = (s: string | null | undefined) =>
  fold(s ?? "")
    .split(/[\s\-']+/)
    .filter((w) => w.length > 1);

/**
 * Reads up to 20 uploaded files with OpenAI: which documents they are and
 * whose. Then finds each holder among the drivers by name, date of birth (for
 * people allowed to edit private details) and the number of a document already on file. Nothing is saved.
 */
export async function readUploads(paths: string[]): Promise<ReadUploadsResult> {
  const { supabase, user } = await requireUser();
  if (!may(user, "documents", 2)) return { ok: false, error: "You are not allowed to upload documents." };
  if (!validPaths(paths)) return { ok: false, error: "Invalid upload." };
  const isHr = may(user, "private", 2);

  const files: IdFile[] = [];
  for (const path of paths) {
    const { data, error } = await supabase.storage.from(BUCKET).download(path);
    if (error || !data) return { ok: false, error: "An uploaded file could not be found. Upload it again." };
    const ext = path.slice(path.lastIndexOf(".") + 1) as keyof typeof MIME;
    files.push({ mime: MIME[ext], data: Buffer.from(await data.arrayBuffer()), name: path.slice(path.lastIndexOf("/") + 1) });
  }

  // The read and the data to match against, at the same time.
  let x;
  let match;
  try {
    [{ data: x }, match] = await Promise.all([extractUploadedDocuments(files), loadMatchData(supabase, isHr)]);
  } catch (error) {
    if (error instanceof IdExtractionError) return { ok: false, error: error.message };
    console.error("Upload extraction failed", error);
    return { ok: false, error: "The documents could not be read. Try again." };
  }

  const claimed = new Set<number>();
  const documents: FoundDocument[] = [];
  for (const d of x.documents) {
    const idx = [...new Set(d.files)].filter((n) => n >= 1 && n <= paths.length && !claimed.has(n));
    if (idx.length === 0) continue;
    idx.forEach((n) => claimed.add(n));
    const kind = (UPLOAD_DOC_KINDS as readonly string[]).includes(d.kind) ? (d.kind as UploadDocKind) : null;
    const number = clean(d.number, 40) ?? "";
    const holder = d.holder;
    const name = [holder.first_names, holder.name_prefix, holder.last_name]
      .map((v) => clean(v))
      .filter(Boolean)
      .join(" ");
    const dob = iso(holder.date_of_birth);
    const candidates = rank(match, { first: holder.first_names, last: holder.last_name, dob, kind, number });
    const [best, second] = candidates;
    const confidence: FoundDocument["confidence"] =
      best && best.score >= 75 && (!second || best.score - second.score >= 25) ? "high" : best && best.score >= 50 ? "medium" : "none";
    const categories = d.details.licence_categories
      .map((c) => c.trim().toUpperCase())
      .filter((c) => (LICENCE_CATEGORIES as readonly string[]).includes(c));
    const bsn = d.details.bsn?.replace(/\D/g, "") ?? "";
    documents.push({
      key: crypto.randomUUID(),
      kind,
      scans: idx.sort((a, b) => a - b).map((n) => paths[n - 1]),
      number,
      issuedOn: iso(d.issued_on) ?? "",
      expiresOn: iso(d.expires_on) ?? "",
      partnerId: kind === "Partner badge" ? findPartner(match.partners, d.partner) : "",
      holder: { name, dateOfBirth: dob },
      details: {
        nationality: clean(d.details.nationality, 60),
        bsn: isHr && isBsn(bsn) ? bsn.padStart(9, "0") : null,
        workPermission: kind === "Residence permit" ? clean(d.details.work_permission, 120) : null,
        licences: kind === "Driving licence" && categories.length ? [...new Set(categories)] : null,
        automaticOnly: kind === "Driving licence" ? d.details.automatic_only : null,
      },
      notes: clean(d.notes, 300),
      candidates,
      confidence,
      driverId: confidence === "none" ? null : best.id,
    });
  }

  return { ok: true, documents, unused: paths.filter((_, i) => !claimed.has(i + 1)), notes: clean(x.notes, 400) };
}

type MatchData = {
  drivers: { id: string; full_name: string; first_name: string | null; last_name: string | null }[];
  docs: Map<string, { type: string; last4: string }[]>;
  dobs: Map<string, string>;
  partners: { id: string; name: string }[];
};

async function loadMatchData(supabase: Supabase, isHr: boolean): Promise<MatchData> {
  const [drivers, docs, privs, partners] = await Promise.all([
    fetchAll<MatchData["drivers"][number]>(
      (from, to) => supabase.from("drivers").select("id, full_name, first_name, last_name").order("id").range(from, to),
      "drivers",
    ),
    fetchAll<{ driver_id: string; doc_type: string; number_last4: string | null }>(
      (from, to) =>
        supabase
          .from("driver_documents")
          .select("driver_id, doc_type, number_last4")
          .not("number_last4", "is", null)
          .order("id")
          .range(from, to),
      "documents",
    ),
    // Dates of birth are private: only people who can edit private details match on them.
    isHr
      ? fetchAll<{ driver_id: string; date_of_birth: string | null }>(
          (from, to) =>
            supabase
              .from("driver_private")
              .select("driver_id, date_of_birth")
              .not("date_of_birth", "is", null)
              .order("driver_id")
              .range(from, to),
          "private details",
        )
      : Promise.resolve([]),
    supabase.from("partners").select("id, name"),
  ]);
  const byDriver = new Map<string, { type: string; last4: string }[]>();
  for (const d of docs) {
    const list = byDriver.get(d.driver_id) ?? [];
    list.push({ type: d.doc_type, last4: d.number_last4! });
    byDriver.set(d.driver_id, list);
  }
  return {
    drivers,
    docs: byDriver,
    dobs: new Map(privs.filter((p) => p.date_of_birth).map((p) => [p.driver_id, p.date_of_birth!])),
    partners: (partners.data ?? []) as { id: string; name: string }[],
  };
}

/** The drivers a document could belong to, best first (at most 5). */
function rank(
  m: MatchData,
  doc: { first: string | null; last: string | null; dob: string | null; kind: UploadDocKind | null; number: string },
): Candidate[] {
  const last = words(doc.last);
  const first = words(doc.first);
  const type = doc.kind ? storedDocType(doc.kind) : null;
  const numberEnd = doc.number ? last4(doc.number) : null;
  const out: Candidate[] = [];
  for (const d of m.drivers) {
    const names = new Set([...words(d.full_name), ...words(d.first_name), ...words(d.last_name)]);
    const reasons: string[] = [];
    let score = 0;
    if (last.length && last.every((w) => names.has(w))) {
      score += 45;
      if (first[0] && names.has(first[0])) {
        score += 35;
        reasons.push("same name");
      } else if (first.slice(1).some((w) => names.has(w))) {
        score += 20;
        reasons.push("same last name, one first name");
      } else reasons.push("same last name");
    } else if (last.some((w) => names.has(w)) && first.some((w) => names.has(w))) {
      score += 35;
      reasons.push("name partly the same");
    }
    const dob = m.dobs.get(d.id);
    if (dob && doc.dob) {
      if (dob === doc.dob) {
        score += 40;
        reasons.push("same date of birth");
      } else if (score > 0) {
        score -= 50;
        reasons.push("different date of birth");
      }
    }
    if (type && numberEnd && m.docs.get(d.id)?.some((x) => x.type === type && x.last4 === numberEnd)) {
      score += 35;
      reasons.push(`same ${type.toLowerCase()} number (ends in ${numberEnd})`);
    }
    if (score >= 30) out.push({ id: d.id, name: d.full_name, score, reasons });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}

function findPartner(partners: { id: string; name: string }[], printed: string | null): string {
  const p = fold(printed ?? "");
  if (!p) return "";
  return partners.find((x) => p.includes(fold(x.name)) || fold(x.name).includes(p))?.id ?? "";
}

/** What a driver already has on file, to compare a new document with. */
export async function driverDocContext(driverId: string): Promise<DriverDocContext | null> {
  const { supabase, user } = await requireUser();
  if (typeof driverId !== "string" || !UUID.test(driverId)) return null;
  const isHr = may(user, "private", 2);
  const [driver, docs, priv] = await Promise.all([
    supabase.from("drivers").select("id, full_name, licences, licence_automatic_only").eq("id", driverId).maybeSingle(),
    supabase
      .from("driver_documents")
      .select("doc_type, partner_id, number_last4, reference, expires_on, uploaded")
      .eq("driver_id", driverId),
    isHr
      ? supabase
          .from("driver_private")
          .select("date_of_birth, nationality, bsn_last4, id_type, id_number_last4, id_expires_on, work_permit, work_permit_until")
          .eq("driver_id", driverId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const d = driver.data as { id: string; full_name: string; licences: string; licence_automatic_only: boolean } | null;
  if (!d) return null;
  const p = priv.data as Record<string, string | null> | null;
  return {
    id: d.id,
    name: d.full_name,
    licences: d.licences
      .split(/[,\s/]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean),
    automaticOnly: d.licence_automatic_only,
    docs: (
      (docs.data ?? []) as {
        doc_type: string;
        partner_id: string | null;
        number_last4: string | null;
        reference: string | null;
        expires_on: string | null;
        uploaded: boolean;
      }[]
    ).map((x) => ({
      type: x.doc_type,
      partnerId: x.partner_id,
      last4: x.number_last4,
      reference: x.reference,
      expiresOn: x.expires_on,
      uploaded: x.uploaded,
    })),
    private: isHr
      ? {
          dateOfBirth: p?.date_of_birth ?? null,
          nationality: p?.nationality ?? null,
          bsnLast4: p?.bsn_last4 ?? null,
          idType: p?.id_type ?? null,
          idLast4: p?.id_number_last4 ?? null,
          idExpiresOn: p?.id_expires_on ?? null,
          workPermit: p?.work_permit ?? null,
          workPermitUntil: p?.work_permit_until ?? null,
        }
      : null,
  };
}

// ── Saving one confirmed document ───────────────────────────────────────────

const day = z
  .string()
  .regex(ISO)
  .or(z.literal(""))
  .transform((v) => v || null);

const Schema = z.object({
  driverId: z.string().regex(UUID, "Choose the driver."),
  kind: z.enum(UPLOAD_DOC_KINDS, "Choose the document type."),
  partnerId: z.string().max(60),
  number: z
    .string()
    .trim()
    .max(40)
    .transform((v) => v || null),
  issuedOn: day,
  expiresOn: day,
  scans: z.array(z.string().regex(UPLOAD_PATH)).max(MAX_UPLOAD_FILES),
  replace: z.boolean(),
  changes: z.object({
    licences: z.array(z.enum(LICENCE_CATEGORIES)).min(1).optional(),
    automaticOnly: z.boolean().optional(),
    idDocument: z.boolean().optional(),
    workPermit: z.object({ text: z.string().trim().max(120), until: day }).optional(),
    nationality: z.string().trim().min(1).max(60).optional(),
    dateOfBirth: z.string().regex(ISO).optional(),
    bsn: z
      .string()
      .refine((v) => isBsn(v), "The BSN does not pass the check.")
      .optional(),
  }),
});

export type SaveDocumentResult = { ok: true; warnings: string[] } | { ok: false; error: string; exists?: boolean };

/**
 * Saves one document the person confirmed: adds it to the driver, or replaces
 * the one of the same type when they chose to, and makes the updates they
 * ticked (licence categories; for those allowed to edit private details also ID number, work permit,
 * nationality, date of birth and BSN, encrypted where sensitive).
 */
export async function saveUploadedDocument(input: SaveDocumentInput): Promise<SaveDocumentResult> {
  const { supabase, user } = await requireUser();
  if (!may(user, "documents", 2)) return { ok: false, error: "You are not allowed to upload documents." };
  const parsed = Schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the document." };
  const v = parsed.data;
  if (v.scans.length && new Set(v.scans.map((p) => p.split("/")[1])).size !== 1) return { ok: false, error: "Invalid upload." };
  if (v.issuedOn && v.expiresOn && v.expiresOn < v.issuedOn) return { ok: false, error: "The document expires before it was issued." };
  const partnerId = v.kind === "Partner badge" ? v.partnerId : "";
  if (v.kind === "Partner badge" && !partnerId) return { ok: false, error: "Choose the partner of the badge." };

  const type = storedDocType(v.kind);
  const identity = IDENTITY_TYPES.includes(type);
  let existing = supabase.from("driver_documents").select("id").eq("driver_id", v.driverId).eq("doc_type", type);
  existing = partnerId ? existing.eq("partner_id", partnerId) : existing.is("partner_id", null);
  const { data: found, error: findError } = await existing.maybeSingle();
  if (findError) return { ok: false, error: `Could not check the driver's documents: ${findError.message}` };
  if (found && !v.replace) {
    return {
      ok: false,
      exists: true,
      error: `This driver already has a ${type.toLowerCase()}. Choose to replace it or skip this document.`,
    };
  }

  const row = {
    number_last4: identity && v.number ? last4(v.number) : null,
    reference: identity ? null : v.number,
    issued_on: v.issuedOn,
    expires_on: v.expiresOn,
    uploaded: true,
    file_path: v.scans[0] ?? null,
    renewal_requested_at: null,
  };
  const { error } = found
    ? await supabase
        .from("driver_documents")
        .update(row)
        .eq("id", (found as { id: string }).id)
    : await supabase.from("driver_documents").insert({ driver_id: v.driverId, doc_type: type, partner_id: partnerId || null, ...row });
  if (error) {
    if (error.code === "23505") return { ok: false, exists: true, error: `This driver already has a ${type.toLowerCase()}.` };
    if (error.code === "42501") return { ok: false, error: "You are not allowed to upload documents." };
    return { ok: false, error: `Could not save the document: ${error.message}` };
  }

  const warnings: string[] = [];
  const c = v.changes;
  if (c.licences || c.automaticOnly !== undefined) {
    const { error: e } = await supabase
      .from("drivers")
      .update({
        ...(c.licences ? { licences: c.licences.join(", ") } : {}),
        ...(c.automaticOnly !== undefined ? { licence_automatic_only: c.automaticOnly } : {}),
      })
      .eq("id", v.driverId);
    if (e) warnings.push(`The licence categories were not updated: ${e.message}`);
  }

  const patch: Record<string, unknown> = {};
  if (c.idDocument && v.number && (ID_KINDS as readonly string[]).includes(v.kind)) {
    patch.id_type = v.kind;
    patch.id_number_last4 = last4(v.number);
    patch.id_expires_on = v.expiresOn;
  }
  if (c.workPermit) {
    patch.work_permit = c.workPermit.text || null;
    patch.work_permit_until = c.workPermit.until;
  }
  if (c.nationality) patch.nationality = c.nationality;
  if (c.dateOfBirth) patch.date_of_birth = c.dateOfBirth;
  if (Object.keys(patch).length || c.bsn) {
    if (!may(user, "private", 2)) {
      warnings.push("Private details were not updated: you are not allowed to edit them.");
    } else {
      try {
        if (patch.id_type) patch.id_number_enc = encryptPii(normalizePii(v.number!));
        if (c.bsn) {
          const bsn = c.bsn.replace(/\D/g, "").padStart(9, "0");
          patch.bsn_enc = encryptPii(bsn);
          patch.bsn_last4 = last4(bsn);
        }
        // Only the columns sent are written; the rest of the private details stay.
        const { error: e } = await supabase
          .from("driver_private")
          .upsert({ driver_id: v.driverId, ...patch, updated_at: new Date().toISOString() });
        if (e) warnings.push(`The private details were not updated: ${e.message}`);
      } catch {
        warnings.push("The ID number or BSN could not be encrypted, so the private details were not updated. Check PII_ENCRYPTION_KEY.");
      }
    }
  }

  revalidatePath("/documents");
  revalidatePath("/drivers");
  revalidatePath(`/drivers/${v.driverId}`);
  revalidatePath("/dashboard");
  return { ok: true, warnings };
}

/** Removes uploaded scans that were not kept with a document (storage refuses people who cannot edit Documents). */
export async function discardUploads(paths: string[]): Promise<void> {
  const { supabase } = await requireUser();
  if (!validPaths(paths)) return;
  const { data } = await supabase.from("driver_documents").select("file_path").in("file_path", paths);
  const kept = new Set(((data ?? []) as { file_path: string }[]).map((d) => d.file_path));
  const remove = paths.filter((p) => !kept.has(p));
  if (remove.length) await supabase.storage.from(BUCKET).remove(remove);
}
