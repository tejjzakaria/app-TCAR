/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { Suspense } from "react";
import { addDays, todayIso } from "@/lib/dates";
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
  status: Submission["status"];
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_note: string | null;
  driver: { full_name: string } | null;
  partner: { name: string } | null;
};

const COLUMNS =
  "id, driver_id, doc_type, partner_id, photos, note, submitted_at, status, reviewed_at, reviewed_by, review_note, driver:drivers(full_name), partner:partners(name)";

/**
 * Documents drivers photographed in the app: the ones waiting for review, and
 * the ones reviewed in the last 60 days (with their photos). Only for Documents "edit".
 */
async function loadSubmissions(): Promise<{ pending: Submission[]; reviewed: Submission[] }> {
  const { supabase, allowed } = await requireAccess("documents", 2);
  if (!allowed) return { pending: [], reviewed: [] };
  const [pendingRes, reviewedRes] = await Promise.all([
    supabase.from("document_submissions").select(COLUMNS).eq("status", "pending").order("submitted_at").limit(50),
    supabase
      .from("document_submissions")
      .select(COLUMNS)
      .neq("status", "pending")
      .gte("reviewed_at", `${addDays(todayIso(), -60)}T00:00:00Z`)
      .order("reviewed_at", { ascending: false })
      .limit(100),
  ]);
  if (pendingRes.error) return { pending: [], reviewed: [] };
  const rows = (pendingRes.data ?? []) as unknown as Row[];
  const done = (reviewedRes.data ?? []) as unknown as Row[];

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

  const toSubmission = (r: Row): Submission => ({
    id: r.id,
    driverId: r.driver_id,
    driver: r.driver?.full_name ?? "—",
    type: r.doc_type,
    partner: r.partner?.name ?? null,
    photos: r.photos.length,
    note: r.note,
    submittedAt: r.submitted_at,
    onFile: r.status === "pending" ? (current.get(`${r.driver_id}|${r.doc_type}|${r.partner_id ?? ""}`) ?? null) : null,
    status: r.status,
    reviewedAt: r.reviewed_at,
    reviewedBy: r.reviewed_by,
    reviewNote: r.review_note,
  });
  return { pending: rows.map(toSubmission), reviewed: done.map(toSubmission) };
}

async function SubmissionsLoader() {
  const { pending, reviewed } = await loadSubmissions();
  return pending.length || reviewed.length ? <Submissions pending={pending} reviewed={reviewed} /> : null;
}

/** "Sent by drivers" on the Documents page, loading on its own. */
export function SubmissionsSlot() {
  return (
    <Suspense fallback={null}>
      <SubmissionsLoader />
    </Suspense>
  );
}
