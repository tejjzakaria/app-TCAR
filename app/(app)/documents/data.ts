/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { loadArchived } from "@/lib/archive/server";
import { num, todayIso } from "@/lib/dates";
import { docLabel } from "@/lib/documents";
import { getFormat, getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import { docState } from "../drivers/data";
import type { DocKind, DocRow, DocumentsData } from "./view";

/** How many valid documents the "Valid" list shows. */
const VALID_SHOWN = 25;
const ORDER: DocKind[] = ["crit", "warn", "expired", "missing", "valid"];
const KIND = {
  crit: "crit",
  warn: "warn",
  expired: "expired",
  missing: "missing",
  ok: "valid",
} as const;

type Row = {
  id: string;
  doc_type: string;
  number_last4: string | null;
  reference: string | null;
  issued_on: string | null;
  expires_on: string | null;
  uploaded: boolean;
  file_path: string | null;
  photos?: string[] | null;
  renewal_requested_at: string | null;
  driver_id: string;
  driver: { full_name: string } | null;
  partner: { name: string } | null;
};

/** Everything the Documents page shows, read as the signed-in user. */
export async function loadDocuments(): Promise<DocumentsData> {
  const { supabase } = await requireUser();
  const [t, tc, f] = await Promise.all([getT("documents"), getT("common"), getFormat()]);
  const today = todayIso();

  const [{ data, error }, archived] = await Promise.all([
    supabase
      .from("driver_documents")
      .select(
        "id, driver_id, doc_type, number_last4, reference, issued_on, expires_on, uploaded, file_path, photos, renewal_requested_at, driver:drivers(full_name), partner:partners(name)",
      ),
    loadArchived(supabase),
  ]);
  if (error) throw new Error(t.errors.loadFailed(error.message));

  // Each driver's accepted selfie is their photo in the list.
  const photos = new Map<string, string>();
  for (const r of (data ?? []) as unknown as Row[]) {
    if (r.doc_type === "Selfie" && r.uploaded && r.file_path) photos.set(r.driver_id, r.file_path);
  }

  // Archived drivers' documents are left out.
  const all = ((data ?? []) as unknown as Row[])
    .filter((r) => !archived.drivers.has(r.driver_id))
    .map((r) => {
    const s = docState(r, today);
    const k: DocKind = KIND[s.level];
    const expiring = k === "crit" || k === "warn";
    let requested: string | null = null;
    if (r.renewal_requested_at && k !== "valid") {
      const day = todayIso(new Date(r.renewal_requested_at));
      requested = day === today ? t.requestedToday : t.requestedOn(f.dayMonth(day));
    }
    const row: DocRow = {
      id: r.id,
      driverId: r.driver_id,
      photo: photos.get(r.driver_id) ?? null,
      name: r.driver?.full_name ?? tc.unknownDriver,
      doc: docLabel(r.doc_type, r.partner, t.badge),
      type: r.doc_type,
      partner: r.partner?.name ?? null,
      hasFile: Boolean(r.file_path || r.photos?.length),
      num: r.number_last4 ? `•••• ${r.number_last4}` : "—",
      exp:
        k === "missing" || !r.expires_on
          ? "—"
          : expiring
            ? t.expiresIn(f.date(r.expires_on), s.left ?? 0)
            : f.date(r.expires_on),
      k,
      requested,
      raw: pickRaw(r, ["number_last4", "reference", "issued_on", "expires_on", "uploaded"]),
    };
    return { row, expiresOn: r.expires_on };
  });

  // Most urgent first; within a status by expiry date, then by name.
  all.sort(
    (a, b) =>
      ORDER.indexOf(a.row.k) - ORDER.indexOf(b.row.k) ||
      (a.expiresOn ?? "9999").localeCompare(b.expiresOn ?? "9999") ||
      a.row.name.localeCompare(b.row.name),
  );

  const counts: Record<DocKind, number> = {
    crit: 0,
    warn: 0,
    expired: 0,
    missing: 0,
    valid: 0,
  };
  for (const { row } of all) counts[row.k] += 1;

  // Valid documents: no upload date is stored, so the ones issued last (furthest expiry) come first.
  const valid = all
    .filter((x) => x.row.k === "valid")
    .sort((a, b) => (b.expiresOn ?? "").localeCompare(a.expiresOn ?? ""))
    .slice(0, VALID_SHOWN);
  const docs = [...all.filter((x) => x.row.k !== "valid"), ...valid].map((x) => x.row);

  return {
    docs,
    stats: {
      valid: num(counts.valid),
      expiring: num(counts.crit + counts.warn),
      expired: num(counts.expired),
      missing: num(counts.missing),
    },
  };
}
