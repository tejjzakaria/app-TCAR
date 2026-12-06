/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { Suspense } from "react";
import { requireAccess } from "@/lib/supabase/server";
import { Submissions, type Submission } from "./Submissions";

type Row = {
  id: string;
  driver_id: string;
  doc_type: string;
  partner_id: string | null;
  photos: string[];
  note: string | null;
  submitted_at: string;
  driver: { full_name: string } | null;
  partner: { name: string } | null;
};

/** Documents drivers photographed in the app, waiting for review. Only for Documents "edit". */
async function loadSubmissions(): Promise<Submission[]> {
  const { supabase, allowed } = await requireAccess("documents", 2);
  if (!allowed) return [];
  const { data, error } = await supabase
    .from("document_submissions")
    .select("id, driver_id, doc_type, partner_id, photos, note, submitted_at, driver:drivers(full_name), partner:partners(name)")
    .eq("status", "pending")
    .order("submitted_at")
    .limit(50);
  if (error) return [];
  const rows = (data ?? []) as unknown as Row[];

  // What is on file now, to show next to the new one.
  const current = new Map<string, { expiresOn: string | null; issuedOn: string | null }>();
  if (rows.length) {
    const { data: docs } = await supabase
      .from("driver_documents")
      .select("driver_id, doc_type, partner_id, expires_on, issued_on, uploaded")
      .in("driver_id", [...new Set(rows.map((r) => r.driver_id))]);
    for (const d of (docs ?? []) as { driver_id: string; doc_type: string; partner_id: string | null; expires_on: string | null; issued_on: string | null; uploaded: boolean }[]) {
      if (d.uploaded) current.set(`${d.driver_id}|${d.doc_type}|${d.partner_id ?? ""}`, { expiresOn: d.expires_on, issuedOn: d.issued_on });
    }
  }

  return rows.map((r) => ({
    id: r.id,
    driverId: r.driver_id,
    driver: r.driver?.full_name ?? "—",
    type: r.doc_type,
    partner: r.partner?.name ?? null,
    photos: r.photos.length,
    note: r.note,
    submittedAt: r.submitted_at,
    onFile: current.get(`${r.driver_id}|${r.doc_type}|${r.partner_id ?? ""}`) ?? null,
  }));
}

async function SubmissionsLoader() {
  const list = await loadSubmissions();
  return list.length ? <Submissions list={list} /> : null;
}

/** "Sent by drivers" on the Documents page, loading on its own. */
export function SubmissionsSlot() {
  return (
    <Suspense fallback={null}>
      <SubmissionsLoader />
    </Suspense>
  );
}
