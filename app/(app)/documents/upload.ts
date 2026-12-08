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
import { matchFine } from "@/lib/fines/match";
import { extractUploadedDocuments, IdExtractionError, type IdFile } from "@/lib/id-documents/extract";
import { LICENCE_CATEGORIES } from "@/lib/new-driver";
import { getT } from "@/lib/i18n/server";
import type { Messages } from "@/lib/i18n/messages";
import { fold } from "@/lib/search";
import { may } from "@/lib/access";
import { requireUser } from "@/lib/supabase/server";
import {
  ID_KINDS,
  MAX_UPLOAD_FILES,
  UPLOAD_DOC_KINDS,
  UPLOAD_PATH,
  normPlate,
  type Candidate,
  type DriverDocContext,
  type FineMatch,
  type FoundDocument,
  type FoundFine,
  type SaveDocumentInput,
  type SaveFineInput,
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
  /** May record fines on drivers (Deductions, edit). */
  canSaveFines: boolean;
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
    canSaveFines: may(user, "deductions", 2),
    drivers: drivers.map((d) => ({ id: d.id, name: d.full_name, employment: d.employment })),
    partners: (partners.data ?? []) as { id: string; name: string }[],
  };
}

// ── Reading and cross-referencing ───────────────────────────────────────────

export type ReadUploadsResult =
  { ok: true; documents: FoundDocument[]; fines: FoundFine[]; unused: string[]; notes: string | null } | { ok: false; error: string };

const validPaths = (paths: unknown): paths is string[] =>
  Array.isArray(paths) &&
  paths.length > 0 &&
  paths.length <= MAX_UPLOAD_FILES &&
  paths.every((p) => typeof p === "string" && UPLOAD_PATH.test(p)) &&
  new Set(paths.map((p) => p.split("/")[1])).size === 1;

const iso = (v: string | null) => (v && ISO.test(v) ? v : null);
const hhmm = (v: string | null) => {
  const m = v ? /^(\d{1,2})[:.h](\d{2})/.exec(v.trim()) : null;
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1].padStart(2, "0")}:${m[2]}` : "";
};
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
  const t = await getT("upload");
  if (!may(user, "documents", 2)) return { ok: false, error: t.server.notAllowed };
  if (!validPaths(paths)) return { ok: false, error: t.files.invalid };
  const isHr = may(user, "private", 2);

  const files: IdFile[] = [];
  for (const path of paths) {
    const { data, error } = await supabase.storage.from(BUCKET).download(path);
    if (error || !data) return { ok: false, error: t.files.notFound };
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
    return { ok: false, error: t.files.unreadable };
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
    const candidates = rank(match, { first: holder.first_names, last: holder.last_name, dob, kind, number }, t.server.reasons);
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

  // Traffic fines: the driver is whoever had the van that day.
  const fines: FoundFine[] = [];
  for (const f of x.fines) {
    const idx = [...new Set(f.files)].filter((n) => n >= 1 && n <= paths.length && !claimed.has(n));
    if (idx.length === 0) continue;
    idx.forEach((n) => claimed.add(n));
    const occurredOn = iso(f.offence_date) ?? "";
    const occurredAt = hhmm(f.offence_time);
    const plate = normPlate(f.plate ?? "");
    // A failed lookup leaves the fine unmatched: the office picks the driver.
    const m = await matchFine(supabase, plate, occurredOn || null, occurredAt || null, t.server.fineReasons).catch((): FineMatch => ({
      vehicle: null,
      candidates: [],
      confidence: "none",
    }));
    fines.push({
      key: crypto.randomUUID(),
      scans: idx.sort((a, b) => a - b).map((n) => paths[n - 1]),
      issuer: clean(f.issuer, 80),
      plate,
      occurredOn,
      occurredAt,
      amount: f.amount && f.amount > 0 ? f.amount.toFixed(2).replace(".", ",") : "",
      reference: clean(f.reference, 60) ?? "",
      description: clean(f.description, 300) ?? "",
      location: clean(f.location, 120) ?? "",
      dueOn: iso(f.due_on) ?? "",
      notes: clean(f.notes, 300),
      ...m,
      driverId: m.confidence === "none" ? null : (m.candidates[0]?.id ?? null),
    });
  }

  return { ok: true, documents, fines, unused: paths.filter((_, i) => !claimed.has(i + 1)), notes: clean(x.notes, 400) };
}

/** Looks the driver up again after the office corrected a fine's plate, date or time. */
export async function lookupFineDriver(plate: string, day: string, time: string): Promise<FineMatch | null> {
  const { supabase, user } = await requireUser();
  if (!may(user, "documents", 2)) return null;
  if (typeof plate !== "string" || typeof day !== "string" || typeof time !== "string") return null;
  const t = await getT("upload");
  return matchFine(supabase, plate.slice(0, 20), iso(day), hhmm(time) || null, t.server.fineReasons);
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
  why: Messages<"upload">["server"]["reasons"],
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
        reasons.push(why.sameName);
      } else if (first.slice(1).some((w) => names.has(w))) {
        score += 20;
        reasons.push(why.sameLastOneFirst);
      } else reasons.push(why.sameLast);
    } else if (last.some((w) => names.has(w)) && first.some((w) => names.has(w))) {
      score += 35;
      reasons.push(why.namePartly);
    }
    const dob = m.dobs.get(d.id);
    if (dob && doc.dob) {
      if (dob === doc.dob) {
        score += 40;
        reasons.push(why.sameDob);
      } else if (score > 0) {
        score -= 50;
        reasons.push(why.differentDob);
      }
    }
    if (type && numberEnd && m.docs.get(d.id)?.some((x) => x.type === type && x.last4 === numberEnd)) {
      score += 35;
      reasons.push(why.sameNumber(type, numberEnd));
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

const schema = (t: Messages<"upload">["server"]) =>
  z.object({
    driverId: z.string().regex(UUID, t.chooseDriver),
    kind: z.enum(UPLOAD_DOC_KINDS, t.chooseType),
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
        .refine((v) => isBsn(v), t.bsn)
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
  const tu = await getT("upload");
  const t = tu.server;
  if (!may(user, "documents", 2)) return { ok: false, error: t.notAllowed };
  const parsed = schema(t).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? t.checkDocument };
  const v = parsed.data;
  if (v.scans.length && new Set(v.scans.map((p) => p.split("/")[1])).size !== 1) return { ok: false, error: tu.files.invalid };
  if (v.issuedOn && v.expiresOn && v.expiresOn < v.issuedOn) return { ok: false, error: t.expiresBeforeIssued };
  const partnerId = v.kind === "Partner badge" ? v.partnerId : "";
  if (v.kind === "Partner badge" && !partnerId) return { ok: false, error: t.choosePartner };

  const type = storedDocType(v.kind);
  const identity = IDENTITY_TYPES.includes(type);
  let existing = supabase.from("driver_documents").select("id").eq("driver_id", v.driverId).eq("doc_type", type);
  existing = partnerId ? existing.eq("partner_id", partnerId) : existing.is("partner_id", null);
  const { data: found, error: findError } = await existing.maybeSingle();
  if (findError) return { ok: false, error: t.couldNotCheck(findError.message) };
  if (found && !v.replace) {
    return {
      ok: false,
      exists: true,
      error: t.alreadyHasReplace(type),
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
    if (error.code === "23505") return { ok: false, exists: true, error: t.alreadyHas(type) };
    if (error.code === "42501") return { ok: false, error: t.notAllowed };
    return { ok: false, error: t.couldNotSave(error.message) };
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
    if (e) warnings.push(t.licenceNotUpdated(e.message));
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
      warnings.push(t.privateNotAllowed);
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
        if (e) warnings.push(t.privateNotUpdated(e.message));
      } catch {
        warnings.push(t.encryptFailed);
      }
    }
  }

  revalidatePath("/documents");
  revalidatePath("/drivers");
  revalidatePath(`/drivers/${v.driverId}`);
  revalidatePath("/dashboard");
  return { ok: true, warnings };
}

// ── Saving one confirmed fine ───────────────────────────────────────────────

const fineSchema = (t: Messages<"upload">["server"]) =>
  z.object({
    driverId: z.string().regex(UUID, t.chooseDriver),
    vehicleId: z.string().regex(UUID).nullable(),
    plate: z.string().transform(normPlate).pipe(z.string().max(12)),
    occurredOn: z.string().regex(ISO, t.fineDate),
    occurredAt: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, t.fineTime)
      .or(z.literal(""))
      .transform((v) => v || null),
    amount: z.number(t.fineAmount).positive(t.fineAmount).max(100000, t.fineAmount),
    reference: z
      .string()
      .trim()
      .max(60)
      .transform((v) => v || null),
    description: z
      .string()
      .trim()
      .max(300)
      .transform((v) => v || null),
    location: z
      .string()
      .trim()
      .max(120)
      .transform((v) => v || null),
    dueOn: day,
    scans: z.array(z.string().regex(UPLOAD_PATH)).min(1).max(MAX_UPLOAD_FILES),
  });

export type SaveFineResult = { ok: true; warnings: string[] } | { ok: false; error: string };

/**
 * Records a fine the office confirmed as a traffic fine on the driver
 * (driver_charges, status Open), with its file copied to fines/<id>.<ext> so
 * it stays when the upload is cleared. Refuses a fine number already on file.
 */
export async function saveUploadedFine(input: SaveFineInput): Promise<SaveFineResult> {
  const { supabase, user } = await requireUser();
  const tu = await getT("upload");
  const t = tu.server;
  if (!may(user, "deductions", 2)) return { ok: false, error: t.finesNotAllowed };
  const parsed = fineSchema(t).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? t.checkFine };
  const v = parsed.data;
  if (new Set(v.scans.map((p) => p.split("/")[1])).size !== 1) return { ok: false, error: tu.files.invalid };

  if (v.reference) {
    const { data: dup } = await supabase
      .from("driver_charges")
      .select("id, driver:drivers(full_name)")
      .eq("reference", v.reference)
      .limit(1)
      .maybeSingle();
    if (dup) {
      const d = (dup as unknown as { driver: { full_name: string } | { full_name: string }[] | null }).driver;
      const who = (Array.isArray(d) ? d[0] : d)?.full_name ?? "";
      return { ok: false, error: t.fineExists(v.reference, who) };
    }
  }

  const id = crypto.randomUUID();
  const warnings: string[] = [];
  const source = v.scans[0];
  const file = `fines/${id}.${source.slice(source.lastIndexOf(".") + 1)}`;
  const { error: copyError } = await supabase.storage.from(BUCKET).copy(source, file);
  if (copyError) warnings.push(t.fineFileNotKept(copyError.message));

  const today = new Date().toISOString().slice(0, 10);
  const row = {
    id,
    driver_id: v.driverId,
    kind: "Traffic fine",
    occurred_on: v.occurredOn,
    amount: Math.round(v.amount * 100) / 100,
    description: v.description,
    location: v.location,
    reference: v.reference,
    vehicle_id: v.vehicleId,
    plate: v.plate || null,
    status: "Open",
    recorded_on: today,
    due_on: v.dueOn,
  };
  let { error } = await supabase
    .from("driver_charges")
    .insert({ ...row, occurred_at: v.occurredAt, ...(copyError ? {} : { file_path: file }) });
  if (error && /file_path|occurred_at/.test(error.message)) {
    // The database is not migrated yet (20261209020000_fine_files.sql): save the fine without its file and time.
    ({ error } = await supabase.from("driver_charges").insert(row));
    if (!error && !copyError) warnings.push(t.fineFileNotLinked);
  }
  if (error) {
    if (!copyError) await supabase.storage.from(BUCKET).remove([file]);
    if (error.code === "42501") return { ok: false, error: t.finesNotAllowed };
    return { ok: false, error: t.couldNotSaveFine(error.message) };
  }

  revalidatePath("/deductions");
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
