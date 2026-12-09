"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { EmptyAction, EmptyState } from "@/components/EmptyState";
import { ICONS } from "@/components/Icon";
import { panelGlass } from "@/components/ListKit";
import { Pagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { Topbar } from "@/components/Topbar";
import { DOC_TYPES } from "@/lib/documents";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import type { ReadSubmissionResult } from "./submission-actions";
import type { SubFilters, SubmissionsData, SubStatus, SubTab } from "./data";
import { ReviewDialog, SubmissionCard, type Submission } from "./Submissions";

/** The type filter's "All types" (an empty value would read as "nothing chosen"). */
const ALL = "all";
/** Waiting for the typing to stop before the search goes to the server. */
const SEARCH_DELAY = 350;

/**
 * The Documents page: documents drivers sent from the app, as cards. Waiting
 * for review, or reviewed in the last 60 days; searched, filtered and paged on
 * the server, with the filters in the URL.
 */
export function DocumentsView({ allowed, filters, counts, total, items }: SubmissionsData) {
  const t = useT("documents");
  const ts = t.sent;
  const tp = useT("pages").app.documents;
  const router = useRouter();
  const pathname = usePathname();
  const [loading, startTransition] = useTransition();
  const [open, setOpen] = useState<Submission | null>(null);
  // What the AI read, per submission, so opening one again does not read it again.
  const [readings] = useState(() => new Map<string, Promise<ReadSubmissionResult>>());

  const go = (next: Partial<SubFilters>) => {
    const f = { ...filters, page: 1, ...next };
    const sp = new URLSearchParams();
    sp.set("tab", f.tab ?? "waiting");
    if (f.q) sp.set("q", f.q);
    if (f.type) sp.set("type", f.type);
    if (f.tab === "reviewed" && f.status !== "all") sp.set("status", f.status);
    if (f.page > 1) sp.set("page", String(f.page));
    if (f.size !== DEFAULT_PAGE_SIZE) sp.set("size", String(f.size));
    startTransition(() => router.push(`${pathname}?${sp}`, { scroll: false }));
  };

  // The search box: typed here, sent after a short pause. Back/forward puts the URL's search back in it.
  const [search, setSearch] = useState(filters.q);
  const [shownQ, setShownQ] = useState(filters.q);
  if (shownQ !== filters.q) {
    setShownQ(filters.q);
    setSearch(filters.q);
  }
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });
  useEffect(() => {
    const q = search.replace(/\s+/g, " ").trim();
    if (q === filters.q) return;
    const id = window.setTimeout(() => goRef.current({ q }), SEARCH_DELAY);
    return () => window.clearTimeout(id);
  }, [search, filters.q]);

  const tab = filters.tab;
  const narrowed = filters.q !== "" || filters.type !== "" || (tab === "reviewed" && filters.status !== "all");
  const typeOptions = [{ value: ALL, label: t.allTypes }, ...DOC_TYPES.map((d) => ({ value: d, label: t.typeNames[d] ?? d }))];

  return (
    <>
      <Topbar eyebrow={tp.eyebrow} heading={tp.heading} />

      <section aria-labelledby="doc-sent" style={{ ...panelGlass, overflow: "hidden" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: "16px 18px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div style={{ minWidth: 0 }}>
              <h2 id="doc-sent" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
                {ts.heading}
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--muted)" }}>{tab === "waiting" ? ts.hint : ts.reviewedHint}</p>
            </div>
            {allowed && (
              <div role="tablist" aria-label={ts.heading} style={{ display: "flex", gap: 4, padding: 3, borderRadius: 12, background: "var(--chip)" }}>
                {(
                  [
                    ["waiting", ts.tabWaiting(counts.waiting)],
                    ["reviewed", ts.tabReviewed(counts.reviewed)],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => tab !== id && go({ tab: id as SubTab, status: "all" })}
                    style={{
                      height: 32,
                      padding: "0 14px",
                      border: 0,
                      borderRadius: 9,
                      cursor: "pointer",
                      font: `600 13px ${F.body}`,
                      color: "var(--text)",
                      background: tab === id ? "var(--sel)" : "transparent",
                      boxShadow: tab === id ? "0 1px 3px rgba(0,0,0,.1)" : "none",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {allowed && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <SearchBox label={ts.search} placeholder={ts.searchPlaceholder} height={40} value={search} onChange={setSearch} />
              <Select
                variant="pill"
                label={t.type}
                height={40}
                value={filters.type || ALL}
                onChange={(v) => go({ type: v === ALL ? "" : v })}
                options={typeOptions}
                style={{ background: "transparent" }}
              />
              {tab === "reviewed" && (
                <Select
                  variant="pill"
                  label={ts.outcome}
                  height={40}
                  value={filters.status}
                  onChange={(v) => go({ status: v as SubStatus })}
                  options={[
                    { value: "all", label: ts.outcomeAll },
                    { value: "accepted", label: ts.statusAccepted },
                    { value: "rejected", label: ts.statusRejected },
                  ]}
                  style={{ background: "transparent" }}
                />
              )}
            </div>
          )}
        </div>

        <div aria-busy={loading} style={{ padding: "0 18px 18px", opacity: loading ? 0.6 : 1, transition: "opacity .15s" }}>
          {!allowed ? (
            <EmptyState icon={ICONS.lock} title={ts.noAccess}>
              {ts.noAccessText}
            </EmptyState>
          ) : items.length === 0 ? (
            <EmptyState
              icon={narrowed ? ICONS.search : ICONS.check}
              title={narrowed ? ts.noMatch : tab === "waiting" ? ts.noneWaiting : ts.noneReviewed}
              action={
                narrowed ? (
                  <EmptyAction
                    onClick={() => {
                      setSearch("");
                      go({ q: "", type: "", status: "all" });
                    }}
                  >
                    {ts.clear}
                  </EmptyAction>
                ) : undefined
              }
            >
              {narrowed ? ts.noMatchText : tab === "waiting" ? ts.noneWaitingText : null}
            </EmptyState>
          ) : (
            <ul
              style={{
                margin: 0,
                padding: 0,
                listStyle: "none",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 250px), 1fr))",
                gap: 14,
              }}
            >
              {items.map((s) => (
                <SubmissionCard key={s.id} s={s} onOpen={() => setOpen(s)} />
              ))}
            </ul>
          )}
        </div>

        {allowed && total > 0 && (
          <Pagination
            page={filters.page}
            pageSize={filters.size}
            total={total}
            noun={ts.pager}
            onPageChange={(page) => go({ page })}
            onPageSizeChange={(size) => go({ size })}
          />
        )}
      </section>

      {open && <ReviewDialog s={open} readings={readings} onClose={() => setOpen(null)} />}
    </>
  );
}
