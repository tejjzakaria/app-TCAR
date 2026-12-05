"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { encryptPii, last4, normalizePii } from "@/lib/crypto/pii";
import { storedDocType } from "@/lib/documents";
import { extractDriverDocuments, IdExtractionError, type IdFile } from "@/lib/id-documents/extract";
import {
  CONTRACT_TYPES,
  IDENTITY_KINDS,
  LICENCE_CATEGORIES,
  MAX_FILES,
  PLACEMENT_TYPES,
  SAVED_DOC_KINDS,
  SCAN_PATH,
  SYSTEMS,
  type NewDriverInput,
  type PrivateInput,
  type SavedDocKind,
} from "@/lib/new-driver";
import { fold } from "@/lib/search";
import { may } from "@/lib/access";
import { requireUser } from "@/lib/supabase/server";
import { isBsn, isEmail, isIban } from "@/lib/validate";

/** The private bucket driver documents are kept in (people who can edit Documents may upload). */
const BUCKET = "driver-documents";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MIME = { jpg: "image/jpeg", png: "image/png", pdf: "application/pdf" } as const;

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];

export type DepotOption = { id: string; label: string; partner: string };
export type QuickAddContext = { canAdd: boolean; canSavePrivate: boolean; depots: DepotOption[] };

/** What the signed-in user may do in the New driver dialog, and the depots a driver can be placed at. */
export async function quickAddContext(): Promise<QuickAddContext> {
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("depots").select("id, city, district, sort, partner:partners(name, sort)").order("sort");
  const depots = (
    (data ?? []) as unknown as { id: string; city: string; district: string; partner: { name: string; sort: number } | null }[]
  )
    .map((d) => ({
      id: d.id,
      label: [d.city, d.district].filter(Boolean).join(" · "),
      partner: d.partner?.name ?? "Other",
      ps: d.partner?.sort ?? 99,
    }))
    .sort((a, b) => a.ps - b.ps || a.partner.localeCompare(b.partner))
    .map(({ id, label, partner }) => ({ id, label, partner }));
  return { canAdd: may(user, "drivers", 2), canSavePrivate: may(user, "private", 2), depots };
}

// ── Reading the documents ───────────────────────────────────────────────────

export type ReadDocument = {
  kind: SavedDocKind;
  number: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  scans: string[];
};
export type ReadResult =
  | {
      ok: true;
      documents: ReadDocument[];
      person: {
        firstName: string | null;
        prefix: string | null;
        lastName: string | null;
        licences: string[] | null;
        automaticOnly: boolean | null;
      };
      /** Only for people who can edit private details; null for others. */
      private: Partial<PrivateInput> | null;
      /** Files held private details that were not passed on. */
      privateWithheld: boolean;
      /** Files that were not a document to keep (a bank card, something else). */
      unused: string[];
      notes: string | null;
      matches: { id: string; name: string }[];
    }
  | { ok: false; error: string };

const isoOrNull = (v: string | null) => (v && ISO.test(v) ? v : null);
const clean = (v: string | null, max = 80) => (v && v.trim() ? v.trim().slice(0, max) : null);
const validPaths = (paths: unknown): paths is string[] =>
  Array.isArray(paths) &&
  paths.length > 0 &&
  paths.length <= MAX_FILES &&
  paths.every((p) => typeof p === "string" && SCAN_PATH.test(p)) &&
  new Set(paths.map((p) => p.slice(0, 36))).size === 1;

/**
 * Reads the uploaded files (licence, ID, passport, residence permit, BSN
 * letter, certificates, bank card) with OpenAI and returns what it found.
 * Nothing is saved: the person checks every step in the dialog first.
 */
export async function readDriverDocuments(paths: string[]): Promise<ReadResult> {
  const { supabase, user } = await requireUser();
  if (!may(user, "drivers", 2)) return { ok: false, error: "You are not allowed to add drivers." };
  if (!validPaths(paths)) return { ok: false, error: "Invalid upload." };

  const files: IdFile[] = [];
  for (const path of paths) {
    // Storage only lets people who can edit Documents read this bucket.
    const { data, error } = await supabase.storage.from(BUCKET).download(path);
    if (error || !data) return { ok: false, error: "An uploaded file could not be found. Upload it again." };
    const ext = path.slice(path.lastIndexOf(".") + 1) as keyof typeof MIME;
    files.push({ mime: MIME[ext], data: Buffer.from(await data.arrayBuffer()), name: path.slice(path.lastIndexOf("/") + 1) });
  }

  let x;
  try {
    ({ data: x } = await extractDriverDocuments(files));
  } catch (error) {
    if (error instanceof IdExtractionError) return { ok: false, error: error.message };
    console.error("Document extraction failed", error);
    return { ok: false, error: "The documents could not be read. Try again." };
  }

  // Each file belongs to one document; the first document that claims it keeps it.
  const claimed = new Set<number>();
  const documents: ReadDocument[] = [];
  for (const d of x.documents) {
    if (!(SAVED_DOC_KINDS as readonly string[]).includes(d.kind)) continue; // Bank card, Other
    const idx = [...new Set(d.files)].filter((n) => n >= 1 && n <= paths.length && !claimed.has(n));
    idx.forEach((n) => claimed.add(n));
    documents.push({
      kind: d.kind as SavedDocKind,
      number: clean(d.number, 40),
      issuedOn: isoOrNull(d.issued_on),
      expiresOn: isoOrNull(d.expires_on),
      scans: idx.sort((a, b) => a - b).map((n) => paths[n - 1]),
    });
  }
  const unused = paths.filter((_, i) => !claimed.has(i + 1));

  const categories = x.licence.categories
    .map((c) => c.trim().toUpperCase())
    .filter((c): c is (typeof LICENCE_CATEGORIES)[number] => (LICENCE_CATEGORIES as readonly string[]).includes(c));
  const hasLicence = documents.some((d) => d.kind === "Driving licence");
  const p = x.person;

  const permit = documents.find((d) => d.kind === "Residence permit");
  const priv: Partial<PrivateInput> = {};
  const put = <K extends keyof PrivateInput>(k: K, v: PrivateInput[K] | null | undefined) => {
    if (v !== null && v !== undefined && v !== "") priv[k] = v;
  };
  put("dateOfBirth", isoOrNull(p.date_of_birth) ?? undefined);
  put("nationality", clean(p.nationality, 60));
  put("euCitizen", p.eu_citizen === null ? "" : p.eu_citizen ? "yes" : "no");
  put("street", clean(p.street, 120));
  put("postcode", clean(p.postcode, 12));
  put("city", clean(p.city, 60));
  put("country", clean(p.country, 60));
  const bsn = p.bsn?.replace(/\D/g, "") ?? "";
  put("bsn", isBsn(bsn) ? bsn.padStart(9, "0") : null);
  const iban = x.iban?.replace(/\s/g, "").toUpperCase() ?? "";
  put("iban", isIban(iban) ? iban : null);
  put("workPermit", clean(x.work.permission, 120));
  put("workPermitUntil", isoOrNull(x.work.permitted_until) ?? permit?.expiresOn ?? null);

  const canSavePrivate = may(user, "private", 2);
  const firstName = clean(p.first_names);
  const lastName = clean(p.last_name);
  return {
    ok: true,
    documents,
    person: {
      firstName,
      prefix: clean(p.name_prefix, 30)?.toLowerCase() ?? null,
      lastName,
      licences: hasLicence && categories.length ? [...new Set(categories)] : null,
      automaticOnly: hasLicence ? x.licence.automatic_only : null,
    },
    private: canSavePrivate ? priv : null,
    privateWithheld: !canSavePrivate && Object.keys(priv).length > 0,
    unused,
    notes: x.notes,
    matches: await findMatches(supabase, firstName, lastName),
  };
}

/** Drivers already in the portal with the same first and last name. */
async function findMatches(supabase: Supabase, firstName: string | null, lastName: string | null) {
  // PostgREST filter syntax uses , ( ) and the wildcards: keep them out of the pattern.
  const last = (lastName ?? "").replace(/[,()%*\\_]/g, " ").trim();
  if (last.length < 2) return [];
  const { data } = await supabase.from("drivers").select("id, full_name").ilike("full_name", `%${last}%`).limit(20);
  const first = fold(firstName ?? "").split(" ")[0];
  return ((data ?? []) as { id: string; full_name: string }[])
    .filter((d) => !first || fold(d.full_name).split(" ").includes(first))
    .map((d) => ({ id: d.id, name: d.full_name }));
}

/** Looks up drivers by name while typing in the dialog, to catch doubles before saving. */
export async function findDriverMatches(firstName: string, lastName: string): Promise<{ id: string; name: string }[]> {
  const { supabase } = await requireUser();
  if (typeof firstName !== "string" || typeof lastName !== "string") return [];
  return findMatches(supabase, firstName.slice(0, 80), lastName.slice(0, 80));
}

// ── Saving ──────────────────────────────────────────────────────────────────

const txt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);
const day = z
  .string()
  .regex(ISO)
  .or(z.literal(""))
  .transform((v) => v || null);

const Schema = z.object({
  id: z.string().regex(UUID),
  firstName: z.string().trim().min(1, "Fill in the first name.").max(80),
  prefix: txt(30),
  lastName: z.string().trim().min(1, "Fill in the last name.").max(80),
  phone: txt(30),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(200)
    .refine((v) => v === "" || isEmail(v), "The work email address does not look right.")
    .transform((v) => v || null),
  languages: txt(160),
  licences: z.array(z.enum(LICENCE_CATEGORIES)).max(LICENCE_CATEGORIES.length),
  automaticOnly: z.boolean(),
  status: z.enum(["Available", "Starting"]),
  startedOn: day,
  availableDays: z.array(z.number().int().min(1).max(7)).max(7),
  placements: z
    .array(
      z.object({
        depotId: z.string().min(1, "Choose a depot for each placement.").max(60),
        contractType: z.enum(PLACEMENT_TYPES),
        startsOn: day,
        route: txt(30),
        partnerRef: txt(60),
      }),
    )
    .max(10),
  externalIds: z.partialRecord(z.enum(SYSTEMS), z.string().trim().max(40)),
  documents: z
    .array(
      z.object({
        kind: z.enum(SAVED_DOC_KINDS),
        number: txt(40),
        issuedOn: day,
        expiresOn: day,
        scans: z.array(z.string().regex(SCAN_PATH)).max(MAX_FILES),
      }),
    )
    .max(SAVED_DOC_KINDS.length),
  contract: z
    .object({
      employer: z.string().trim().min(1, "Fill in the employer of the contract.").max(80),
      type: z.enum(CONTRACT_TYPES),
      hoursPerWeek: z
        .string()
        .trim()
        .refine((v) => v === "" || (/^\d{1,2}([.,]\d)?$/.test(v) && parseFloat(v.replace(",", ".")) <= 60), "Hours per week: 0 to 60.")
        .transform((v) => (v ? parseFloat(v.replace(",", ".")) : null)),
      startsOn: z.string().regex(ISO, "Fill in when the contract starts."),
      endsOn: day,
    })
    .nullable(),
  private: z
    .object({
      dateOfBirth: day,
      nationality: txt(60),
      euCitizen: z.enum(["", "yes", "no"]),
      street: txt(120),
      postcode: txt(12),
      city: txt(60),
      country: txt(60),
      privateEmail: z
        .string()
        .trim()
        .toLowerCase()
        .max(200)
        .refine((v) => v === "" || isEmail(v), "The private email address does not look right.")
        .transform((v) => v || null),
      bsn: z
        .string()
        .trim()
        .refine((v) => v === "" || isBsn(v), "The BSN does not pass the check. Look at it again.")
        .transform((v) => (v ? v.replace(/\D/g, "").padStart(9, "0") : null)),
      iban: z
        .string()
        .trim()
        .refine((v) => v === "" || isIban(v), "The IBAN does not pass the check. Look at it again.")
        .transform((v) => (v ? normalizePii(v) : null)),
      workPermit: txt(120),
      workPermitUntil: day,
      payrollTaxCredit: z.boolean(),
      payrollTaxCreditFrom: day,
      rniRegisteredOn: day,
      rniEndsOn: day,
      emergencyName: txt(80),
      emergencyPhone: txt(30),
      emergencyRelation: txt(40),
    })
    .nullable(),
  uploaded: z.array(z.string().regex(SCAN_PATH)).max(MAX_FILES),
});

export type CreateResult = { ok: true; id: string; name: string; warnings: string[] } | { ok: false; error: string; field?: string };

/**
 * Saves a new driver from the dialog: the driver, their placements, numbers in
 * other systems and documents, and, for those allowed, the first contract and
 * the private details (BSN, IBAN and ID number encrypted).
 */
export async function createDriver(input: NewDriverInput): Promise<CreateResult> {
  const { supabase, user } = await requireUser();
  if (!may(user, "drivers", 2)) return { ok: false, error: "You are not allowed to add drivers." };
  const parsed = Schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue?.message ?? "Check the form.", field: issue?.path.join(".") };
  }
  const v = parsed.data;
  const isHr = may(user, "private", 2);
  const canContract = may(user, "contracts", 2);
  const ownScan = (p: string) => p.startsWith(`${v.id}/`);
  if (!v.uploaded.every(ownScan) || !v.documents.every((d) => d.scans.every((s) => v.uploaded.includes(s)))) {
    return { ok: false, error: "Invalid upload." };
  }
  const dates = (a: string | null, b: string | null, what: string) => (a && b && b < a ? what : null);
  const dateError =
    dates(v.contract?.startsOn ?? null, v.contract?.endsOn ?? null, "The contract ends before it starts.") ??
    dates(v.private?.rniRegisteredOn ?? null, v.private?.rniEndsOn ?? null, "The RNI registration ends before it starts.") ??
    v.documents.map((d) => dates(d.issuedOn, d.expiresOn, `The ${d.kind.toLowerCase()} expires before it was issued.`)).find(Boolean);
  if (dateError) return { ok: false, error: dateError };

  const fullName = [v.firstName, v.prefix, v.lastName].filter(Boolean).join(" ");
  const { error } = await supabase.from("drivers").insert({
    id: v.id,
    full_name: fullName,
    first_name: v.firstName,
    name_prefix: v.prefix,
    last_name: v.lastName,
    phone: v.phone,
    email: v.email,
    licences: v.licences.length ? v.licences.join(", ") : "B",
    licence_automatic_only: v.automaticOnly,
    languages: v.languages,
    status: v.status,
    started_on: v.startedOn,
    available_days: [...new Set(v.availableDays)].sort(),
    employment: "Onboarding",
  });
  if (error) {
    if (error.code === "42501") return { ok: false, error: "You are not allowed to add drivers." };
    if (error.code === "23505") return { ok: false, error: "This driver was already saved. Close the dialog and open the Drivers page." };
    return { ok: false, error: `Could not save the driver: ${error.message}` };
  }

  // The driver is saved: what follows can fail on its own and becomes a warning.
  const warnings: string[] = [];
  const today = new Date().toISOString().slice(0, 10);

  if (v.placements.length) {
    const { error: e } = await supabase.from("placements").insert(
      v.placements.map((p) => ({
        driver_id: v.id,
        depot_id: p.depotId,
        contract_type: p.contractType,
        starts_on: p.startsOn ?? v.startedOn ?? today,
        route: p.route,
        partner_ref: p.partnerRef,
      })),
    );
    if (e) warnings.push(`The placements were not saved: ${e.message}`);
  }

  const ids = Object.entries(v.externalIds).filter(([, id]) => id);
  for (const [system, externalId] of ids) {
    const { error: e } = await supabase.from("driver_external_ids").insert({ driver_id: v.id, system, external_id: externalId });
    if (e)
      warnings.push(
        e.code === "23505" ? `${system} number ${externalId} already belongs to another driver.` : `${system} number: ${e.message}`,
      );
  }

  // One row per stored type: an ID card and a passport would both be the "ID card".
  const keptKinds = new Set<string>();
  const kept: typeof v.documents = [];
  for (const d of v.documents) {
    const k = storedDocType(d.kind);
    if (keptKinds.has(k)) {
      warnings.push(`Only one ID document is kept: the ${d.kind.toLowerCase()} was left out.`);
      continue;
    }
    keptKinds.add(k);
    kept.push(d);
  }
  for (const d of kept) {
    const identity = IDENTITY_KINDS.includes(d.kind);
    const { error: e } = await supabase.from("driver_documents").insert({
      driver_id: v.id,
      doc_type: storedDocType(d.kind),
      number_last4: identity && d.number ? last4(d.number) : null,
      reference: identity ? null : d.number,
      issued_on: d.issuedOn,
      expires_on: d.expiresOn,
      uploaded: d.scans.length > 0,
      file_path: d.scans[0] ?? null,
    });
    if (e) warnings.push(`The ${d.kind.toLowerCase()} was not saved: ${e.message}`);
  }

  if (v.contract && canContract) {
    const c = v.contract;
    const { error: e } = await supabase.from("driver_contracts").insert({
      driver_id: v.id,
      number: 1,
      employer: c.employer,
      contract_type: c.type,
      hours_per_week: c.hoursPerWeek,
      starts_on: c.startsOn,
      ends_on: c.endsOn,
    });
    if (e) warnings.push(`The contract was not saved: ${e.message}`);
  } else if (v.contract) {
    warnings.push("The contract was not saved: you are not allowed to edit contracts.");
  }

  // The ID document whose full number HR keeps encrypted.
  const idDoc = (["Passport", "ID card", "Residence permit"] as const).map((k) => kept.find((d) => d.kind === k && d.number)).find(Boolean);
  const permit = kept.find((d) => d.kind === "Residence permit");
  const pv = v.private;
  const hasPrivate = pv && Object.entries(pv).some(([k, val]) => k !== "payrollTaxCredit" && k !== "euCitizen" && val);
  if ((hasPrivate || idDoc || pv?.payrollTaxCredit || pv?.euCitizen) && isHr) {
    try {
      const row = {
        driver_id: v.id,
        date_of_birth: pv?.dateOfBirth ?? null,
        nationality: pv?.nationality ?? null,
        eu_citizen: pv?.euCitizen ? pv.euCitizen === "yes" : null,
        address: pv?.street ?? null,
        postcode: pv?.postcode ?? null,
        city: pv?.city ?? null,
        country: pv?.country ?? null,
        private_email: pv?.privateEmail ?? null,
        bsn_enc: pv?.bsn ? encryptPii(pv.bsn) : null,
        bsn_last4: pv?.bsn ? last4(pv.bsn) : null,
        iban_enc: pv?.iban ? encryptPii(pv.iban) : null,
        iban_last4: pv?.iban ? last4(pv.iban) : null,
        id_type: idDoc?.kind ?? null,
        id_number_enc: idDoc?.number ? encryptPii(normalizePii(idDoc.number)) : null,
        id_number_last4: idDoc?.number ? last4(idDoc.number) : null,
        id_expires_on: idDoc?.expiresOn ?? null,
        work_permit: pv?.workPermit ?? null,
        work_permit_until: pv?.workPermitUntil ?? permit?.expiresOn ?? null,
        payroll_tax_credit: pv ? pv.payrollTaxCredit : null,
        payroll_tax_credit_from: pv?.payrollTaxCredit ? (pv.payrollTaxCreditFrom ?? null) : null,
        rni_registered_on: pv?.rniRegisteredOn ?? null,
        rni_ends_on: pv?.rniEndsOn ?? null,
        emergency_name: pv?.emergencyName ?? null,
        emergency_phone: pv?.emergencyPhone ?? null,
        emergency_relation: pv?.emergencyRelation ?? null,
      };
      const { error: e } = await supabase.from("driver_private").upsert(row);
      if (e) warnings.push(`The private details were not saved: ${e.message}`);
    } catch {
      warnings.push("BSN, IBAN and ID number could not be encrypted, so the private details were not saved. Check PII_ENCRYPTION_KEY.");
    }
  } else if (hasPrivate) {
    warnings.push("Private details were not saved: you are not allowed to edit them.");
  }

  // Scans not kept with a document (a bank card, a duplicate) are removed.
  const keptScans = new Set(kept.flatMap((d) => d.scans));
  const extra = v.uploaded.filter((p) => !keptScans.has(p));
  if (extra.length) await supabase.storage.from(BUCKET).remove(extra);

  revalidatePath("/drivers");
  revalidatePath("/documents");
  revalidatePath("/placements");
  return { ok: true, id: v.id, name: fullName, warnings };
}

/** Removes scans uploaded for a driver that was never saved (storage refuses people who cannot edit Documents). */
export async function discardScans(paths: string[]): Promise<void> {
  const { supabase } = await requireUser();
  if (!validPaths(paths)) return;
  const { data } = await supabase.from("drivers").select("id").eq("id", paths[0].slice(0, 36)).maybeSingle();
  if (data) return; // The driver was saved: the scans are theirs now.
  await supabase.storage.from(BUCKET).remove(paths);
}
