/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { fmtDate, fmtDayMonth, todayIso } from "@/lib/dates";
import { docLabel } from "@/lib/documents";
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
  renewal_requested_at: string | null;
  driver: { full_name: string } | null;
  partner: { name: string } | null;
};

const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Everything the Documents page shows, read as the signed-in user. */
export async function loadDocuments(): Promise<DocumentsData> {
  const { supabase } = await requireUser();
  const today = todayIso();

  const { data, error } = await supabase
    .from("driver_documents")
    .select(
      "id, doc_type, number_last4, reference, issued_on, expires_on, uploaded, renewal_requested_at, driver:drivers(full_name), partner:partners(name)",
    );
  if (error) throw new Error(`Could not load documents: ${error.message}`);

  const all = ((data ?? []) as unknown as Row[]).map((r) => {
    const s = docState(r, today);
    const k: DocKind = KIND[s.level];
    const expiring = k === "crit" || k === "warn";
    let requested: string | null = null;
    if (r.renewal_requested_at && k !== "valid") {
      const day = todayIso(new Date(r.renewal_requested_at));
      requested = day === today ? "Requested today" : `Requested · ${fmtDayMonth(day)}`;
    }
    const row: DocRow = {
      id: r.id,
      name: r.driver?.full_name ?? "Unknown driver",
      doc: docLabel(r.doc_type, r.partner),
      type: r.doc_type,
      num: r.number_last4 ? `•••• ${r.number_last4}` : "—",
      exp:
        k === "missing" || !r.expires_on
          ? "—"
          : expiring
            ? `${fmtDate(r.expires_on)} · ${s.left} day${s.left === 1 ? "" : "s"}`
            : fmtDate(r.expires_on),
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
      valid: group(counts.valid),
      expiring: group(counts.crit + counts.warn),
      expired: group(counts.expired),
      missing: group(counts.missing),
    },
  };
}
