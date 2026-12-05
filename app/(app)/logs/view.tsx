"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { usePathname, useRouter } from "next/navigation";
import { Fragment, useState, useTransition, type CSSProperties, type FormEvent } from "react";
import { Pagination } from "@/components/Pagination";
import { CountUp } from "@/components/CountUp";
import { EmptyState } from "@/components/EmptyState";
import { Icon, ICONS } from "@/components/Icon";
import { Select, type SelectOption } from "@/components/Select";
import { Topbar } from "@/components/Topbar";
import { initials } from "@/lib/dates";
import { F } from "@/lib/fonts";

// ── Types ─────────────────────────────────────────────────────────────────

export type LogTone = "add" | "change" | "delete" | "view" | "event" | "warn";
/** One field of an entry: "Phone: 0612 → 0687" (from is left out for additions and deletions). */
export type LogDetail = { field: string; from?: string; to: string };
export type LogEntry = {
  id: number;
  at: string;
  /** "14:05:22", Amsterdam time. */
  time: string;
  /** "Today", "Yesterday" or "3 Dec 2026". */
  day: string;
  who: string;
  email: string | null;
  role: string | null;
  /** "Changed driver", "Added 812 shifts", "Signed in". */
  verb: string;
  /** What it is about: "Jan de Vries", "FedEx Amsterdam". */
  subject: string | null;
  /** "driver", "shift", ... (null for sign-ins and views). */
  area: string | null;
  tone: LogTone;
  details: LogDetail[];
  note: string | null;
};
export type LogFilters = { q: string; who: string; area: string; type: string; period: string; page: number; size: number };
export type LogsData = {
  allowed: boolean;
  entries: LogEntry[];
  people: SelectOption[];
  options: { areas: SelectOption[]; types: SelectOption[]; periods: SelectOption[] };
  filters: LogFilters;
  stats: { actions: number; signIns: number; views: number; deletions: number } | null;
  /** Entries matching the filters, across all pages. */
  total: number;
  /** Rows per page when the URL does not say. */
  defaultSize: number;
};

// ── Look ──────────────────────────────────────────────────────────────────

const TONE: Record<LogTone, { bg: string; fg: string; icon: string; label: string }> = {
  add: { bg: "var(--ok-bg)", fg: "var(--ok)", icon: "M12 5v14M5 12h14", label: "Added" },
  change: { bg: "var(--info-bg)", fg: "var(--info)", icon: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z", label: "Changed" },
  delete: { bg: "var(--crit-bg)", fg: "var(--crit)", icon: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6", label: "Deleted" },
  view: {
    bg: "var(--warn-bg)",
    fg: "var(--warn)",
    icon: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    label: "Viewed",
  },
  event: { bg: "var(--chip)", fg: "var(--text2)", icon: "M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3", label: "Event" },
  warn: {
    bg: "var(--warn-bg)",
    fg: "var(--warn)",
    icon: "M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
    label: "Warning",
  },
};

const glass: CSSProperties = {
  borderRadius: 24,
  background: "var(--glass)",
  border: "1px solid var(--glass-line)",
  backdropFilter: "blur(28px) saturate(1.6)",
  WebkitBackdropFilter: "blur(28px) saturate(1.6)",
  boxShadow: "var(--glass-sh)",
};

const ghostBtn: CSSProperties = {
  height: 40,
  padding: "0 14px",
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  font: `600 13px ${F.body}`,
  color: "var(--text)",
  cursor: "pointer",
};

// ── View ──────────────────────────────────────────────────────────────────

/**
 * Every action in the portal, newest first: who did what, to what, and when.
 * Filters live in the URL, so a filtered view can be bookmarked or shared.
 */
export function LogsView({ allowed, entries, people, options, filters, stats, total, defaultSize }: LogsData) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.q);
  const [open, setOpen] = useState<Record<number, boolean>>({});

  // Back/forward: keep the box in step with the URL (adjusted while rendering, not in an effect).
  const [shownQ, setShownQ] = useState(filters.q);
  if (shownQ !== filters.q) {
    setShownQ(filters.q);
    setSearch(filters.q);
  }

  const go = (next: Partial<LogFilters>) => {
    const f = { ...filters, page: 1, ...next };
    const sp = new URLSearchParams();
    if (f.q) sp.set("q", f.q);
    if (f.who) sp.set("who", f.who);
    if (f.area) sp.set("area", f.area);
    if (f.type !== "all") sp.set("type", f.type);
    if (f.period !== "all") sp.set("period", f.period);
    if (f.page > 1) sp.set("page", String(f.page));
    if (f.size !== defaultSize) sp.set("size", String(f.size));
    const qs = sp.toString();
    startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    go({ q: search.trim() });
  };

  if (!allowed) {
    return (
      <>
        <Topbar eyebrow="INSIGHTS" heading="Logs" />
        <section style={glass}>
          <EmptyState icon={ICONS.logs} title="You have no access to the activity log">
            The activity log shows what everyone on the team did. Someone with full access can give you access in Settings → Team.
          </EmptyState>
        </section>
      </>
    );
  }

  const filtered = filters.q || filters.who || filters.area || filters.type !== "all" || filters.period !== "all";
  const first = (filters.page - 1) * filters.size + 1;
  const tiles = [
    { key: "actions", label: "Actions today", value: stats?.actions ?? 0, tone: TONE.event, apply: { period: "today", type: "all" } },
    { key: "signins", label: "Sign-ins today", value: stats?.signIns ?? 0, tone: TONE.add, apply: { period: "today", type: "signin" } },
    {
      key: "views",
      label: "Private details viewed today",
      value: stats?.views ?? 0,
      tone: TONE.view,
      apply: { period: "today", type: "viewed" },
    },
    {
      key: "deletions",
      label: "Deletions today",
      value: stats?.deletions ?? 0,
      tone: TONE.delete,
      apply: { period: "today", type: "deleted" },
    },
  ] as const;

  return (
    <>
      <Topbar eyebrow="INSIGHTS" heading="Logs" />

      <div
        className="tiles"
        role="group"
        aria-label="Today"
        style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 16 }}
      >
        {tiles.map((t) => {
          const on = filters.period === t.apply.period && filters.type === t.apply.type && !filters.who && !filters.area && !filters.q;
          return (
            <button
              key={t.key}
              type="button"
              className="glass lift"
              aria-pressed={on}
              onClick={() => go(on ? { period: "all", type: "all" } : { ...t.apply, who: "", area: "", q: "" })}
              style={{
                textAlign: "left",
                cursor: "pointer",
                borderRadius: 22,
                padding: "14px 18px",
                display: "flex",
                alignItems: "center",
                gap: 14,
                font: "inherit",
                color: "var(--text)",
                outline: `2px solid ${on ? "var(--green)" : "transparent"}`,
                outlineOffset: -2,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  flex: "none",
                  display: "grid",
                  placeItems: "center",
                  background: t.tone.bg,
                  color: t.tone.fg,
                }}
              >
                <Icon d={t.tone.icon} size={18} />
              </span>
              <span>
                <span style={{ display: "block", font: `700 24px ${F.display}`, letterSpacing: "-.03em" }}>
                  <CountUp value={t.value} />
                </span>
                <span style={{ display: "block", fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.label}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* "clip", not "hidden": focusing a row must not scroll the whole card sideways. */}
      <section style={{ ...glass, overflow: "clip" }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, padding: "14px 18px" }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, marginRight: "auto" }}>
            Activity
            {entries.length > 0 && (
              <span style={{ fontWeight: 500, color: "var(--muted)" }}>
                {" "}
                · {first.toLocaleString("en-US")}–{(first + entries.length - 1).toLocaleString("en-US")}
              </span>
            )}
          </h2>
          <form onSubmit={submitSearch} role="search" style={{ position: "relative" }}>
            <Icon
              d={ICONS.search}
              size={16}
              style={{ position: "absolute", left: 12, top: 12, color: "var(--muted)", pointerEvents: "none" }}
            />
            <input
              type="search"
              className="fld"
              aria-label="Search the log by name or subject"
              placeholder="Name, driver, plate…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onBlur={() => search.trim() !== filters.q && go({ q: search.trim() })}
              style={{ height: 40, width: 220, paddingLeft: 36 }}
            />
          </form>
          <Select
            variant="pill"
            label="Person"
            height={40}
            value={filters.who || "all"}
            onChange={(v) => go({ who: v === "all" ? "" : v })}
            options={[{ value: "all", label: "Everyone" }, ...people]}
            style={{ background: "transparent" }}
          />
          <Select
            variant="pill"
            label="Area"
            height={40}
            value={filters.area || "all"}
            onChange={(v) => go({ area: v === "all" ? "" : v })}
            options={[{ value: "all", label: "All areas" }, ...options.areas]}
            style={{ background: "transparent" }}
          />
          <Select
            variant="pill"
            label="Type"
            height={40}
            value={filters.type}
            onChange={(v) => go({ type: v })}
            options={options.types}
            style={{ background: "transparent" }}
          />
          <Select
            variant="pill"
            label="When"
            height={40}
            value={filters.period}
            onChange={(v) => go({ period: v })}
            options={options.periods}
            style={{ background: "transparent" }}
          />
        </div>

        <div aria-busy={pending} style={{ opacity: pending ? 0.55 : 1, transition: "opacity .15s" }}>
          {entries.length === 0 ? (
            <EmptyState
              icon={ICONS.logs}
              title={filtered ? "Nothing matches these filters" : "Nothing logged yet"}
              action={
                filtered ? (
                  <button
                    type="button"
                    className="btn2"
                    style={ghostBtn}
                    onClick={() => go({ q: "", who: "", area: "", type: "all", period: "all" })}
                  >
                    Clear filters
                  </button>
                ) : null
              }
            >
              {filtered
                ? "Try another person, area or period."
                : "Sign-ins, changes, deletions and views of private details show up here as they happen."}
            </EmptyState>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", minWidth: 860, borderCollapse: "collapse", fontSize: 14 }}>
                <thead>
                  <tr style={{ textAlign: "left", fontSize: 12, color: "var(--muted)", background: "var(--head)" }}>
                    <th style={{ fontWeight: 500, padding: "10px 18px", width: 110 }}>Time</th>
                    <th style={{ fontWeight: 500, padding: "10px 8px", width: 230 }}>Who</th>
                    <th style={{ fontWeight: 500, padding: "10px 8px" }}>What</th>
                    <th style={{ fontWeight: 500, padding: "10px 18px 10px 8px", width: 60 }}>
                      <span className="sr-only-tc">Details</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e, i) => {
                    const tone = TONE[e.tone];
                    const expandable = e.details.length > 0 || !!e.note;
                    const isOpen = !!open[e.id];
                    const newDay = i === 0 || entries[i - 1].day !== e.day;
                    return (
                      <Fragment key={e.id}>
                        {newDay && (
                          <tr>
                            <td
                              colSpan={4}
                              style={{
                                padding: "14px 18px 6px",
                                font: `500 11px ${F.mono}`,
                                letterSpacing: ".14em",
                                color: "var(--muted)",
                                borderTop: i === 0 ? undefined : "1px solid var(--row-line)",
                              }}
                            >
                              {e.day.toUpperCase()}
                            </td>
                          </tr>
                        )}
                        <tr
                          className="hov"
                          style={{
                            borderTop: newDay ? undefined : "1px solid var(--row-line)",
                            cursor: expandable ? "pointer" : undefined,
                          }}
                          onClick={expandable ? () => setOpen((o) => ({ ...o, [e.id]: !o[e.id] })) : undefined}
                        >
                          <td style={{ padding: "10px 18px", font: `500 13px ${F.mono}`, color: "var(--text2)", whiteSpace: "nowrap" }}>
                            <time dateTime={e.at}>{e.time}</time>
                          </td>
                          <td style={{ padding: "10px 8px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                              <span
                                aria-hidden="true"
                                style={{
                                  width: 30,
                                  height: 30,
                                  borderRadius: "50%",
                                  flex: "none",
                                  display: "grid",
                                  placeItems: "center",
                                  background: e.email ? "var(--chip)" : "var(--info-bg)",
                                  color: e.email ? "var(--text)" : "var(--info)",
                                  font: `600 11px ${F.body}`,
                                }}
                              >
                                {e.email ? initials(e.who) || e.who[0]?.toUpperCase() : "SY"}
                              </span>
                              <span style={{ minWidth: 0 }}>
                                <span
                                  title={e.email ?? undefined}
                                  style={{
                                    display: "block",
                                    fontWeight: 600,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {e.who}
                                </span>
                                {e.role && e.role !== "System" && <span style={{ fontSize: 12, color: "var(--muted)" }}>{e.role}</span>}
                              </span>
                            </div>
                          </td>
                          <td style={{ padding: "10px 8px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              <span
                                aria-hidden="true"
                                style={{
                                  width: 26,
                                  height: 26,
                                  borderRadius: 8,
                                  flex: "none",
                                  display: "grid",
                                  placeItems: "center",
                                  background: tone.bg,
                                  color: tone.fg,
                                }}
                              >
                                <Icon d={tone.icon} size={14} />
                              </span>
                              <span style={{ color: "var(--text2)" }}>
                                {e.verb}
                                {e.subject && (
                                  <>
                                    {" "}
                                    <strong style={{ color: "var(--text)", fontWeight: 600 }}>{e.subject}</strong>
                                  </>
                                )}
                              </span>
                            </div>
                          </td>
                          <td style={{ padding: "10px 18px 10px 8px", textAlign: "right" }}>
                            {expandable && (
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                aria-label={isOpen ? "Hide details" : "Show details"}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  setOpen((o) => ({ ...o, [e.id]: !o[e.id] }));
                                }}
                                style={{
                                  width: 30,
                                  height: 30,
                                  borderRadius: 9,
                                  border: "1px solid var(--line)",
                                  background: "var(--field)",
                                  color: "var(--muted)",
                                  display: "inline-grid",
                                  placeItems: "center",
                                  cursor: "pointer",
                                }}
                              >
                                <Icon
                                  d={ICONS.chevronDown}
                                  size={15}
                                  style={{ transform: isOpen ? "rotate(180deg)" : undefined, transition: "transform .2s" }}
                                />
                              </button>
                            )}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={4} style={{ padding: "0 18px 14px 18px" }}>
                              <Details entry={e} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {total > 0 && (
          <Pagination
            page={filters.page}
            pageSize={filters.size}
            total={total}
            noun="entries"
            onPageChange={(page) => go({ page })}
            onPageSizeChange={(size) => go({ size })}
          />
        )}
      </section>

      <p style={{ margin: "0 4px", fontSize: 12, color: "var(--muted)" }}>
        Every addition, change and deletion is recorded by the database itself, together with sign-ins, opened files and views of private
        details. Nobody can edit or delete the log. Values of private details (BSN, IBAN, ID number, address) are never written to it.
      </p>
    </>
  );
}

function Details({ entry }: { entry: LogEntry }) {
  const changes = entry.details.some((d) => d.from !== undefined);
  return (
    <div style={{ borderRadius: 14, background: "var(--field)", border: "1px solid var(--line)", padding: "10px 14px", fontSize: 13 }}>
      {entry.area && (
        <div style={{ color: "var(--muted)", marginBottom: entry.details.length || entry.note ? 8 : 0 }}>
          {entry.email ? `${entry.who} · ${entry.email}` : "Changed outside the portal (import or database)"}
        </div>
      )}
      {entry.details.length > 0 && (
        <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "minmax(120px, max-content) 1fr", gap: "6px 18px" }}>
          {entry.details.map((d) => (
            <Fragment key={d.field}>
              <dt style={{ color: "var(--muted)" }}>{d.field}</dt>
              <dd style={{ margin: 0, color: "var(--text)", wordBreak: "break-word" }}>
                {changes ? (
                  <>
                    <span style={{ color: "var(--muted)", textDecoration: d.from === "—" ? undefined : "line-through" }}>{d.from}</span>
                    <span aria-label="changed to" style={{ margin: "0 8px", color: "var(--muted)" }}>
                      →
                    </span>
                    <span style={{ fontWeight: 600 }}>{d.to}</span>
                  </>
                ) : (
                  d.to
                )}
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
      {entry.note && <p style={{ margin: entry.details.length ? "8px 0 0" : 0, color: "var(--muted)" }}>{entry.note}</p>}
    </div>
  );
}
