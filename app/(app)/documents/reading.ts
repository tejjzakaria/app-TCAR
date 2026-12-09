/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { may } from "@/lib/access";
import { extractSubmittedDocument, IdExtractionError, type IdFile } from "@/lib/id-documents/extract";
import { getLocale, getT } from "@/lib/i18n/server";
import { LICENCE_CATEGORIES } from "@/lib/new-driver";
import { fold } from "@/lib/search";
import type { requireUser } from "@/lib/supabase/server";
import { UPLOAD_DOC_KINDS, type DriverDocContext, type UploadDocKind } from "@/lib/upload-documents";
import { isBsn } from "@/lib/validate";
import { driverDocContext } from "./upload";

/**
 * Reading one driver document with AI: a document a driver sent from the app
 * (Review) or one already on file (Read with AI on the profile and the
 * Documents page). Shared by both; nothing here saves anything.
 */

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const BUCKET = "driver-documents";

/** How a stored type is read and saved like an uploaded one (a BSN registration is a BSN letter). */
export function asUploadKind(type: string): UploadDocKind | null {
  const kind = type === "BSN registration" ? "BSN letter" : type;
  return (UPLOAD_DOC_KINDS as readonly string[]).includes(kind) ? (kind as UploadDocKind) : null;
}

/** What the AI read from the files, for a form to prefill. Nothing of it is stored. */
export type DocReading = {
  /** The type it was sent or filed as, in Upload document terms (a selfie is not read). */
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
  /** What the files show when it is not the type it was sent or filed as ("Passport"); else null. */
  otherKind: string | null;
  /** The name on the document against the driver's: null when no name was read. */
  name: "match" | "partly" | "different" | null;
  /** The partner printed on a badge when it is not the badge's partner; else null. */
  otherPartner: string | null;
  photoProblem: string | null;
  notes: string | null;
  /** What the driver has on file, to propose profile updates against. */
  ctx: DriverDocContext;
};

export type ReadResult = { ok: true; reading: DocReading } | { ok: false; error: string };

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
): DocReading["name"] {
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

const MIME = (path: string): IdFile["mime"] => (path.endsWith(".png") ? "image/png" : path.endsWith(".pdf") ? "application/pdf" : "image/jpeg");

/**
 * Reads up to 4 files of one document with OpenAI (the same model and account
 * as Upload document) and checks them against the driver. The files go to
 * OpenAI; only the fields a form needs come back.
 */
export async function readDriverDocument(
  { supabase, user }: Pick<Awaited<ReturnType<typeof requireUser>>, "supabase" | "user">,
  doc: {
    driverId: string;
    type: string;
    partner: string | null;
    paths: string[];
    driver: { full_name: string; first_name: string | null; last_name: string | null };
    /** "app": photographed by the driver; "file": already on file. */
    source: "app" | "file";
  },
): Promise<ReadResult> {
  const t = await getT("upload");
  const kind = asUploadKind(doc.type);
  if (!kind || doc.paths.length === 0) return { ok: false, error: t.files.invalid };

  const files: IdFile[] = [];
  for (const path of doc.paths.slice(0, 4)) {
    const { data, error } = await supabase.storage.from(BUCKET).download(path);
    if (error || !data) return { ok: false, error: t.files.notFound };
    files.push({ mime: MIME(path), data: Buffer.from(await data.arrayBuffer()), name: path.slice(path.lastIndexOf("/") + 1) });
  }

  let x;
  let ctx;
  try {
    const language = (await getLocale()) === "nl" ? "Dutch" : "English";
    [{ data: x }, ctx] = await Promise.all([
      extractSubmittedDocument(files, { type: doc.type, partner: doc.partner, source: doc.source }, language),
      driverDocContext(doc.driverId),
    ]);
  } catch (error) {
    if (error instanceof IdExtractionError) return { ok: false, error: error.message };
    console.error("Document extraction failed", error);
    return { ok: false, error: t.files.unreadable };
  }
  if (!ctx) return { ok: false, error: t.files.notFound };

  const shown = x.kind === "BSN letter" ? "BSN registration" : x.kind;
  const sameKind = shown === doc.type;
  const categories = x.details.licence_categories
    .map((c) => c.trim().toUpperCase())
    .filter((c) => (LICENCE_CATEGORIES as readonly string[]).includes(c));
  const bsn = x.details.bsn?.replace(/\D/g, "") ?? "";
  const printedPartner = clean(x.partner, 60);
  const otherPartner =
    kind === "Partner badge" &&
    printedPartner &&
    doc.partner &&
    !fold(printedPartner).includes(fold(doc.partner)) &&
    !fold(doc.partner).includes(fold(printedPartner))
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
      // Profile updates only from a document that is the type it was sent or filed as.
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
      name: compareName(x.holder, doc.driver),
      otherPartner,
      photoProblem: clean(x.photo_problem, 200),
      notes: clean(x.notes, 300),
      ctx,
    },
  };
}
