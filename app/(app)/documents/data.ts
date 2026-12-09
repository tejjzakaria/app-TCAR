/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { addDays, todayIso } from "@/lib/dates";
import { DOC_TYPES } from "@/lib/documents";
import { DEFAULT_PAGE_SIZE, pageSizeFrom } from "@/lib/pagination";
import { requireAccess } from "@/lib/supabase/server";
import type { Submission } from "./Submissions";

/** Reviewed documents stay in the Reviewed tab this long. */
const REVIEWED_DAYS = 60;
const BUCKET = "driver-documents";
/** Thumbnail links last an hour: long enough to look through a page. */
const THUMB_TTL = 3600;

export type SubTab = "waiting" | "reviewed";
export type SubStatus = "all" | "accepted" | "rejected";
export type SubFilters = {
  /** null: no tab in the URL, so the page picks one (Waiting when something waits). */
  tab: SubTab | null;
  q: string;
  /** A stored document type, or "" for all. */
  type: string;
  /** Reviewed tab only: accepted or sent back. */
  status: SubStatus;
  page: number;
  size: number;
};

export type SubmissionsData = {
  /** Reviewing needs Documents "edit"; without it the page explains that. */
  allowed: boolean;
  filters: SubFilters & { tab: SubTab };
  /** Per tab, with the search and type filter applied. */
  counts: Record<SubTab, number>;
  /** Rows in the list shown (all its pages). */
  total: number;
  items: Submission[];
};

type Row = {
  id: string;
  driver_id: string;
  doc_type: string;
  partner_id: string | null;
  photos: string[] | null;
  note: string | null;
  submitted_at: string;
  status: Submission["status"];
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_note: string | null;
  driver: { full_name: string } | null;
  partner: { name: string } | null;
};

const COLUMNS: string =
  "id, driver_id, doc_type, partner_id, photos, note, submitted_at, status, reviewed_at, reviewed_by, review_note, driver:drivers(full_name), partner:partners(name)";

const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Reads and cleans the URL filters. Unknown values fall back to the defaults. */
export function parseFilters(sp: Record<string, string | string[] | undefined>): SubFilters {
  const tab = pick(sp.tab);
  const type = pick(sp.type);
  const status = pick(sp.status);
  const page = Number.parseInt(pick(sp.page), 10);
  return {
    // A link from a notification ("?review=1") opens the waiting ones.
    tab: tab === "waiting" || tab === "reviewed" ? tab : pick(sp.review) ? "waiting" : null,
    // PostgREST pattern syntax: keep its wildcards and separators out of the search.
    q: pick(sp.q)
      .replace(/[,()%*\\_]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60),
    type: (DOC_TYPES as readonly string[]).includes(type) ? type : "",
    status: status === "accepted" || status === "rejected" ? status : "all",
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1,
    size: pageSizeFrom(pick(sp.size)) ?? DEFAULT_PAGE_SIZE,
  };
}

/**
 * Documents drivers photographed in the app, one page at a time: the ones
 * waiting for review (oldest first), or the ones reviewed in the last 60 days
 * (newest first). Only for Documents "edit".
 */
export async function loadSubmissions(f: SubFilters): Promise<SubmissionsData> {
  const { supabase, allowed } = await requireAccess("documents", 2);
  const empty = (tab: SubTab): SubmissionsData => ({
    allowed,
    filters: { ...f, tab },
    counts: { waiting: 0, reviewed: 0 },
    total: 0,
    items: [],
  });
  if (!allowed) return empty(f.tab ?? "waiting");

  // Search by driver name: the drivers whose name matches, then their documents.
  let driverIds: string[] | null = null;
  if (f.q) {
    const { data } = await supabase.from("drivers").select("id").ilike("full_name", `%${f.q}%`).limit(200);
    driverIds = (data ?? []).map((d) => d.id as string);
    if (driverIds.length === 0) return empty(f.tab ?? "waiting");
  }

  const since = `${addDays(todayIso(), -REVIEWED_DAYS)}T00:00:00Z`;
  // Every query shares the tab, type and driver search filters.
  const countOf = async (tab: SubTab) => {
    let q = supabase.from("document_submissions").select("id", { count: "exact", head: true });
    q = tab === "waiting" ? q.eq("status", "pending") : q.neq("status", "pending").gte("reviewed_at", since);
    if (f.type) q = q.eq("doc_type", f.type);
    if (driverIds) q = q.in("driver_id", driverIds);
    const { count } = await q;
    return count ?? 0;
  };
  const [waiting, reviewed] = await Promise.all([countOf("waiting"), countOf("reviewed")]);
  const tab: SubTab = f.tab ?? (waiting > 0 || reviewed === 0 ? "waiting" : "reviewed");

  const pageOf = async (page: number) => {
    let q = supabase.from("document_submissions").select(COLUMNS, { count: "exact" });
    q = tab === "waiting" ? q.eq("status", "pending") : q.neq("status", "pending").gte("reviewed_at", since);
    if (f.type) q = q.eq("doc_type", f.type);
    if (driverIds) q = q.in("driver_id", driverIds);
    if (tab === "reviewed" && f.status !== "all") q = q.eq("status", f.status);
    const from = (page - 1) * f.size;
    const ordered = tab === "waiting" ? q.order("submitted_at").order("id") : q.order("reviewed_at", { ascending: false }).order("id");
    return ordered.range(from, from + f.size - 1);
  };

  let page = f.page;
  let res = await pageOf(page);
  // Past the last page (e.g. the last one on it was just reviewed; PostgREST answers that
  // with an error or nothing): show the last page instead.
  if (page > 1 && (res.error || (res.data ?? []).length === 0)) {
    const first = await pageOf(1);
    const last = Math.max(1, Math.ceil((first.count ?? 0) / f.size));
    page = Math.min(page, last);
    res = page === 1 ? first : await pageOf(page);
  }
  if (res.error) return { ...empty(tab), counts: { waiting, reviewed } };
  const rows = (res.data ?? []) as unknown as Row[];
  const pending = rows.filter((r) => r.status === "pending");

  // What is on file now, to show next to a waiting one; and the first photo of each as a thumbnail.
  const firsts = rows.map((r) => r.photos?.[0]).filter((p): p is string => Boolean(p));
  const [docsRes, signedRes] = await Promise.all([
    pending.length
      ? supabase
          .from("driver_documents")
          .select("driver_id, doc_type, partner_id, expires_on, issued_on, uploaded")
          .in("driver_id", [...new Set(pending.map((r) => r.driver_id))])
      : Promise.resolve({ data: [] }),
    firsts.length ? supabase.storage.from(BUCKET).createSignedUrls(firsts, THUMB_TTL) : Promise.resolve({ data: [] }),
  ]);
  const current = new Map<string, { expiresOn: string | null; issuedOn: string | null }>();
  for (const d of (docsRes.data ?? []) as {
    driver_id: string;
    doc_type: string;
    partner_id: string | null;
    expires_on: string | null;
    issued_on: string | null;
    uploaded: boolean;
  }[]) {
    if (d.uploaded) current.set(`${d.driver_id}|${d.doc_type}|${d.partner_id ?? ""}`, { expiresOn: d.expires_on, issuedOn: d.issued_on });
  }
  const thumbs = new Map<string, string>();
  for (const s of (signedRes.data ?? []) as { path: string | null; signedUrl: string | null }[]) {
    if (s.path && s.signedUrl) thumbs.set(s.path, s.signedUrl);
  }

  const items = rows.map(
    (r): Submission => ({
      id: r.id,
      driverId: r.driver_id,
      driver: r.driver?.full_name ?? "—",
      type: r.doc_type,
      partner: r.partner?.name ?? null,
      photos: r.photos?.length ?? 0,
      thumb: r.photos?.[0] ? (thumbs.get(r.photos[0]) ?? null) : null,
      note: r.note,
      submittedAt: r.submitted_at,
      onFile: r.status === "pending" ? (current.get(`${r.driver_id}|${r.doc_type}|${r.partner_id ?? ""}`) ?? null) : null,
      status: r.status,
      reviewedAt: r.reviewed_at,
      reviewedBy: r.reviewed_by,
      reviewNote: r.review_note,
    }),
  );

  return { allowed, filters: { ...f, tab, page }, counts: { waiting, reviewed }, total: res.count ?? 0, items };
}
