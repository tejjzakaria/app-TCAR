"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Fragment, useState } from "react";
import { CountUp } from "@/components/CountUp";
import { Topbar } from "@/components/Topbar";
import { EmptyAction, EmptyRow } from "@/components/EmptyState";
import { ICONS, Icon } from "@/components/Icon";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { useRowKit } from "@/components/table/useRowKit";
import { may } from "@/lib/access";
import { matches } from "@/lib/search";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { Formatters } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { useShell } from "@/lib/shell-store";
import type { FieldValue } from "@/lib/tables/types";
import { PlacementDialog, type PlacementTarget } from "./PlacementDialog";
import styles from "./styles.module.css";

// ── Timeline helpers (18 months, from 11 months before the current month) ─

export type Ymd = [number, number, number];
/** First month shown on the timeline. */
type Win = { y: number; m: number };

const SPAN = 18;
const BACK = 11;

/** The timeline window for a given "today" (ISO date). */
const windowOf = (today: string): Win => {
  const t = +today.slice(0, 4) * 12 + (+today.slice(5, 7) - 1) - BACK;
  return { y: Math.floor(t / 12), m: (t % 12) + 1 };
};
/** Month offset of `[y, m, d]` from the start of the window. */
const idx = (w: Win, [y, m, d]: Ymd) => (y - w.y) * 12 + (m - w.m) + (d - 1) / 30;
const pct = (v: number) => ((Math.max(0, Math.min(SPAN, v)) / SPAN) * 100).toFixed(2) + "%";
/** "3 Mar 2026" / "3 mrt 2026", or "Ongoing" without a date. */
const lbl = (a: Ymd | null, f: Formatters, t: Messages<"placements">) => (a ? `${a[2]} ${f.monthShort(a[1] - 1)} ${a[0]}` : t.ongoing);
/** Month `i` of the window as [year, month]. */
const monthAt = (w: Win, i: number): [number, number] => {
  const t = w.y * 12 + (w.m - 1) + i;
  return [Math.floor(t / 12), (t % 12) + 1];
};

/** Month initials for the header; a January after the first column shows the year, the current month is highlighted. */
const monthHead = (w: Win, f: Formatters) =>
  Array.from({ length: SPAN }, (_, i) => {
    const [y, m] = monthAt(w, i);
    return {
      l: i > 0 && m === 1 ? String(y).slice(2) : f.monthShort(m - 1)[0].toUpperCase(),
      c: i === BACK ? "var(--text)" : "var(--faint)",
    };
  });

/** "Timeline runs Jan 2026 to Jun 2027" */
const rangeLabel = (w: Win, f: Formatters, t: Messages<"placements">) => {
  const [y1, m1] = monthAt(w, 0);
  const [y2, m2] = monthAt(w, SPAN - 1);
  return t.timelineRuns(`${f.monthShort(m1 - 1)} ${y1}`, `${f.monthShort(m2 - 1)} ${y2}`);
};

const ONGOING_FILL = "repeating-linear-gradient(135deg, var(--bar) 0 3px, #B7E2C2 3px 6px)";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type StatusKey = "active" | "starting" | "ending" | "ended";
const STATUS: Record<StatusKey, { icon: string; bg: string; fg: string }> = {
  active: { icon: "✓", bg: "var(--ok-bg)", fg: "var(--ok)" },
  starting: {
    icon: "→",
    bg: "var(--info-bg)",
    fg: "var(--info)",
  },
  ending: {
    icon: "◷",
    bg: "var(--warn-bg)",
    fg: "var(--warn)",
  },
  ended: { icon: "×", bg: "var(--chip)", fg: "var(--text2)" },
};

export type Placement = {
  id: string;
  driverId: string;
  depotId: string;
  partnerId: string | null;
  name: string;
  partner: string;
  type: "Agency" | "Fixed-term";
  start: Ymd;
  end: Ymd | null;
  /** "YYYY-MM-DD" */
  startsOn: string;
  endsOn: string | null;
  route: string | null;
  partnerRef: string | null;
  /** Why the placement started (e.g. a move from another depot). */
  note: string | null;
  k: StatusKey;
  /** Ended, with an end date in the current year. */
  endedThisYear: boolean;
  /** Stored values of the editable fields (lib/tables/registry.ts). */
  raw: Record<string, FieldValue>;
};

export type PlacementsData = {
  placements: Placement[];
  /** Active includes "ending soon"; ended counts this year only. */
  counts: Record<StatusKey, number>;
  /** Today as "YYYY-MM-DD". */
  today: string;
};

/** Row view-models (bar position, labels, initials) for a timeline window. */
const toRows = (placements: Placement[], w: Win, f: Formatters, t: Messages<"placements">) =>
  placements.map((p) => {
    const a = idx(w, p.start);
    const b = p.end ? idx(w, p.end) : SPAN;
    const l = Math.max(0, a);
    return {
      ...p,
      ...STATUS[p.k],
      status: t.status[p.k],
      startL: lbl(p.start, f, t),
      endL: lbl(p.end, f, t),
      ini: p.name
        .split(" ")
        .map((x) => x[0])
        .slice(0, 2)
        .join(""),
      left: pct(l),
      width: pct(Math.max(0.25, b - l)),
      fill: p.end ? "var(--bar)" : ONGOING_FILL,
      tip: t.tip(p.name, lbl(p.start, f, t), lbl(p.end, f, t)),
    };
  });

type Row = ReturnType<typeof toRows>[number];

const CUBE = (
  <svg viewBox="0 0 28 28" aria-hidden="true" style={{ width: 28, height: 28, flex: "none" }}>
    <path d="M14 2L26 9L14 16L2 9Z" fill="#37B34A" />
    <path d="M2 9L14 16V27L2 20Z" fill="#006838" />
    <path d="M26 9L14 16V27L26 20Z" fill="#009345" />
  </svg>
);

const legendItem = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
} as const;

// ── View ──────────────────────────────────────────────────────────────────

export function PlacementsView({ placements, counts, today }: PlacementsData) {
  const t = useT("placements");
  const tc = useT("common");
  const page = useT("pages").app.placements;
  const fmt = useFormat();
  const [tab, setTab] = useState<StatusKey>("active");
  const [q, setQ] = useState("");
  const [partner, setPartner] = useState("all");
  const [kind, setKind] = useState<"all" | Placement["type"]>("all");
  const [dialog, setDialog] = useState<PlacementTarget>(null);
  /** Rows whose driver's history is open under them. */
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const mayChange = may(useShell()?.user, "placements", 2);

  // Each driver's placements, newest first: where they are now and where they were.
  const byDriver = new Map<string, Placement[]>();
  for (const p of placements) byDriver.set(p.driverId, [...(byDriver.get(p.driverId) ?? []), p]);
  for (const list of byDriver.values()) list.sort((a, b) => b.startsOn.localeCompare(a.startsOn));

  const win = windowOf(today);
  const year = today.slice(0, 4);
  const todayAt = pct(idx(win, [+today.slice(0, 4), +today.slice(5, 7), +today.slice(8, 10)]));
  const months = monthHead(win, fmt);
  const tabs: { id: StatusKey; label: string }[] = [
    { id: "active", label: t.tabs.active },
    { id: "starting", label: t.tabs.starting },
    { id: "ending", label: t.tabs.ending },
    { id: "ended", label: t.tabs.ended(year) },
  ];
  const tiles = [
    { value: String(counts.active), label: t.tiles.active },
    { value: String(counts.starting), label: t.tiles.starting },
    { value: String(counts.ending), label: t.tiles.ending },
    { value: String(counts.ended), label: t.tiles.ended(year) },
  ];

  const partnerNames = [...new Set(placements.map((p) => p.partner))].sort((a, b) => a.localeCompare(b));
  const narrowed = q.trim() !== "" || partner !== "all" || kind !== "all";
  const rows = toRows(
    placements.filter(
      (p) =>
        (tab === "active" ? p.k === "active" || p.k === "ending" : tab === "ended" ? p.endedThisYear : p.k === tab) &&
        (partner === "all" || p.partner === partner) &&
        (kind === "all" || p.type === kind) &&
        matches(q, p.name, p.partner, p.type, t.status[p.k]),
    ),
    win,
    fmt,
    t,
  );
  const { rows: pageRows, bar } = usePagination(rows, { storageKey: "placements", resetKey: `${tab}|${partner}|${kind}|${q}` });
  const kit = useRowKit<Row>({
    table: "placements",
    id: (p) => p.id,
    name: (p) => `${p.name} · ${p.partner}`,
    values: (p) => p.raw,
    dialogFields: ["contract_type", "starts_on", "ends_on", "route", "partner_ref", "note"],
    actions: (r) => [
      ...(mayChange && r.k !== "ended"
        ? [
            {
              label: t.actions.change,
              icon: ICONS.arrowRight,
              onSelect: () =>
                setDialog({
                  mode: "change",
                  from: {
                    id: r.id,
                    driverId: r.driverId,
                    driverName: r.name,
                    depotId: r.depotId,
                    partnerId: r.partnerId,
                    place: r.partner,
                    startsOn: r.startsOn,
                    endsOn: r.endsOn,
                    contract: r.type,
                    route: r.route,
                    partnerRef: r.partnerRef,
                  },
                }),
            },
          ]
        : []),
      ...(mayChange
        ? [
            {
              label: t.actions.add,
              icon: ICONS.plus,
              onSelect: () => setDialog({ mode: "add", driverId: r.driverId, driverName: r.name, contract: r.type }),
            },
          ]
        : []),
      { label: open.has(r.id) ? t.actions.hideHistory : t.actions.showHistory, icon: ICONS.calendar, onSelect: () => toggle(r.id) },
    ],
  });

  return (
    <>
      <Topbar eyebrow={page.eyebrow} heading={page.heading} />

      <div
        className="tiles"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className="glass lift"
            style={{
              borderRadius: 22,
              padding: "14px 18px",
              display: "flex",
              alignItems: "center",
              gap: 14,
            }}
          >
            {CUBE}
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  font: `700 24px ${F.display}`,
                  letterSpacing: "-.03em",
                  color: "var(--text)",
                }}
              >
                <CountUp value={tile.value} />
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{tile.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div
          role="tablist"
          aria-label={t.tabsLabel}
          style={{
            display: "flex",
            gap: 4,
            padding: 4,
            borderRadius: 14,
            background: "var(--chip)",
          }}
        >
          {tabs.map((tb) => {
            const sel = tab === tb.id;
            return (
              <button
                key={tb.id}
                type="button"
                role="tab"
                aria-selected={sel}
                onClick={() => setTab(tb.id)}
                style={{
                  height: 36,
                  padding: "0 14px",
                  border: 0,
                  borderRadius: 10,
                  cursor: "pointer",
                  font: `600 13px ${F.body}`,
                  color: "var(--text)",
                  background: sel ? "var(--sel)" : "transparent",
                  boxShadow: sel ? "0 1px 3px rgba(0,0,0,.1)" : "none",
                }}
              >
                {tb.label} <span style={{ color: "var(--muted)", fontWeight: 500 }}>{counts[tb.id]}</span>
              </button>
            );
          })}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <SearchBox label={t.searchLabel} placeholder={t.searchPlaceholder} height={40} width={210} value={q} onChange={setQ} />
          <Select
            variant="pill"
            label={t.partner}
            height={40}
            value={partner}
            onChange={setPartner}
            options={[{ value: "all", label: t.allPartners }, ...partnerNames.map((n) => ({ value: n, label: n }))]}
          />
          <Select
            variant="pill"
            label={t.contract}
            height={40}
            value={kind}
            onChange={(v) => setKind(v as typeof kind)}
            options={[
              { value: "all", label: tc.all },
              { value: "Agency", label: "Agency" },
              { value: "Fixed-term", label: "Fixed-term" },
            ]}
          />
        </div>
        {/* The timeline it explains is left off the phone cards. */}
        <div
          className="m-hide"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            fontSize: 13,
            color: "var(--muted)",
          }}
        >
          <span style={legendItem}>
            <span
              aria-hidden="true"
              style={{
                width: 18,
                height: 8,
                borderRadius: 4,
                background: "var(--bar)",
              }}
            />
            {t.legend.fixed}
          </span>
          <span style={legendItem}>
            <span
              aria-hidden="true"
              style={{
                width: 18,
                height: 8,
                borderRadius: 4,
                background: ONGOING_FILL,
              }}
            />
            {t.legend.ongoing}
          </span>
          <span style={legendItem}>
            <span aria-hidden="true" style={{ width: 2, height: 14, background: "var(--text)" }} />
            {t.legend.today}
          </span>
        </div>
      </div>

      <section
        style={{
          borderRadius: 24,
          background: "var(--glass)",
          border: "1px solid var(--glass-line)",
          backdropFilter: "blur(28px) saturate(1.6)",
          WebkitBackdropFilter: "blur(28px) saturate(1.6)",
          boxShadow: "var(--glass-sh)",
          overflow: "hidden",
        }}
      >
        {kit.bulk.bar(rows)}
        <div style={{ overflowX: "auto" }}>
          <table
            className="mt"
            style={{
              width: "100%",
              minWidth: 980,
              borderCollapse: "collapse",
              fontSize: 14,
            }}
          >
            <thead>
              <tr
                style={{
                  textAlign: "left",
                  fontSize: 12,
                  color: "var(--muted)",
                  background: "var(--head)",
                }}
              >
                {kit.bulk.headCell(kit.visible(pageRows))}
                <th style={{ fontWeight: 500, padding: kit.bulk.on ? "10px 8px" : "10px 16px" }}>{t.cols.driver}</th>
                <th style={{ fontWeight: 500, padding: "10px 8px" }}>{t.cols.partnerDepot}</th>
                <th style={{ fontWeight: 500, padding: "10px 8px" }}>{t.cols.type}</th>
                <th style={{ fontWeight: 500, padding: "10px 8px" }}>{t.cols.start}</th>
                <th style={{ fontWeight: 500, padding: "10px 8px" }}>{t.cols.end}</th>
                <th style={{ fontWeight: 500, padding: "10px 8px", width: 300 }}>
                  <div
                    style={{
                      position: "relative",
                      display: "flex",
                      font: `400 10px ${F.mono}`,
                    }}
                  >
                    {months.map((mh, i) => (
                      <span key={i} style={{ flex: 1, textAlign: "center", color: mh.c }}>
                        {mh.l}
                      </span>
                    ))}
                  </div>
                </th>
                <th style={{ fontWeight: 500, padding: "10px 8px" }}>{t.cols.status}</th>
                <th style={{ width: 46 }}>
                  <span className="sr-only-tc">{t.cols.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <EmptyRow
                  colSpan={8 + kit.bulk.cols}
                  icon={ICONS.placements}
                  title={
                    q.trim()
                      ? t.empty.match(q.trim())
                      : narrowed
                        ? t.empty.filtered
                        : {
                            active: t.empty.active,
                            starting: t.empty.starting,
                            ending: t.empty.ending,
                            ended: t.empty.ended(year),
                          }[tab]
                  }
                  action={
                    narrowed ? (
                      <EmptyAction
                        onClick={() => {
                          setQ("");
                          setPartner("all");
                          setKind("all");
                        }}
                      >
                        {t.empty.clear}
                      </EmptyAction>
                    ) : tab !== "active" ? (
                      <EmptyAction onClick={() => setTab("active")}>{t.empty.showActive}</EmptyAction>
                    ) : undefined
                  }
                >
                  {narrowed
                    ? t.empty.narrowedBody
                    : tab === "active"
                      ? t.empty.activeBody
                      : tab === "ended"
                        ? t.empty.endedBody
                        : t.empty.soonBody}
                </EmptyRow>
              )}
              {kit.visible(pageRows).map((r) => (
                <Fragment key={r.id}>
                  <tr className="hov" style={{ borderTop: "1px solid var(--row-line)" }} {...kit.rowProps(r)}>
                    {kit.bulk.cell(r)}
                    <td className="mt-main" style={{ padding: kit.bulk.on ? "10px 8px" : "10px 16px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span
                          aria-hidden="true"
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: "50%",
                            flex: "none",
                            display: "grid",
                            placeItems: "center",
                            background: "var(--chip)",
                            font: `600 12px ${F.body}`,
                          }}
                        >
                          {r.ini}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{r.name}</div>
                          {(byDriver.get(r.driverId)?.length ?? 0) > 1 && (
                            <button
                              type="button"
                              className={styles.linkBtn}
                              aria-expanded={open.has(r.id)}
                              onClick={() => toggle(r.id)}
                              onDoubleClick={(e) => e.stopPropagation()}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                padding: 0,
                                border: 0,
                                background: "transparent",
                                color: "var(--green)",
                                font: `500 12px ${F.body}`,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {t.history.count(byDriver.get(r.driverId)?.length ?? 0)}
                              <Icon
                                d={ICONS.chevronDown}
                                size={12}
                                style={{ transform: open.has(r.id) ? "rotate(180deg)" : undefined, transition: "transform .15s" }}
                              />
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                    <td data-label={t.cols.partnerDepot} style={{ padding: "10px 8px", color: "var(--text2)" }}>
                      {r.partner}
                    </td>
                    <td data-label={t.cols.type} style={{ padding: "10px 8px", color: "var(--text2)" }}>
                      {kit.cell(r, "contract_type", r.type)}
                    </td>
                    <td
                      data-label={t.cols.start}
                      style={{
                        padding: "10px 8px",
                        color: "var(--text2)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {kit.cell(r, "starts_on", r.startL)}
                    </td>
                    <td
                      data-label={t.cols.end}
                      style={{
                        padding: "10px 8px",
                        color: "var(--text2)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {kit.cell(r, "ends_on", r.endL)}
                    </td>
                    <td className="mt-hide" style={{ padding: "10px 8px" }}>
                      <div
                        title={r.tip}
                        style={{
                          position: "relative",
                          height: 22,
                          borderRadius: 6,
                          background: "var(--track)",
                        }}
                      >
                        <div
                          style={{
                            position: "absolute",
                            top: 7,
                            height: 8,
                            borderRadius: 4,
                            left: r.left,
                            width: r.width,
                            background: r.fill,
                          }}
                        />
                        <div
                          aria-hidden="true"
                          style={{
                            position: "absolute",
                            top: -3,
                            bottom: -3,
                            width: 2,
                            background: "var(--text)",
                            left: todayAt,
                          }}
                        />
                      </div>
                    </td>
                    <td data-label={t.cols.status} style={{ padding: "10px 8px" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          padding: "4px 10px",
                          borderRadius: 99,
                          whiteSpace: "nowrap",
                          background: r.bg,
                          color: r.fg,
                        }}
                      >
                        <span aria-hidden="true">{r.icon}</span>
                        {r.status}
                      </span>
                    </td>
                    <td className="mt-act" style={{ textAlign: "right", padding: "10px 12px 10px 4px" }}>
                      {kit.menu(r)}
                    </td>
                  </tr>
                  {open.has(r.id) && (
                    <tr style={{ background: "var(--head)" }}>
                      <td colSpan={8 + kit.bulk.cols} style={{ padding: "12px 16px 14px" }}>
                        <History name={r.name} rows={byDriver.get(r.driverId) ?? []} current={r.id} f={fmt} t={t} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          {...bar}
          noun={t.noun}
          note={<> · {rangeLabel(win, fmt, t)}</>}
          extra={
            <button
              type="button"
              className={styles.linkBtn}
              style={{
                padding: 0,
                border: 0,
                background: "transparent",
                color: "var(--green)",
                font: `600 13px ${F.body}`,
                cursor: "pointer",
              }}
            >
              {t.exportList}
            </button>
          }
        />
      </section>
      {kit.dialogs}
      <PlacementDialog target={dialog} onClose={() => setDialog(null)} />
    </>
  );
}

const HISTORY_TONE: Record<StatusKey, { bg: string; fg: string }> = {
  active: { bg: "var(--ok-bg)", fg: "var(--ok)" },
  ending: { bg: "var(--ok-bg)", fg: "var(--ok)" },
  starting: { bg: "var(--info-bg)", fg: "var(--info)" },
  ended: { bg: "var(--chip)", fg: "var(--text2)" },
};

/** A driver's placements, newest first, with the current ones marked. `current` is the row it opened under. */
function History({
  name,
  rows,
  current,
  f,
  t,
}: {
  name: string;
  rows: Placement[];
  current: string;
  f: Formatters;
  t: Messages<"placements">;
}) {
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ font: `500 11px ${F.mono}`, letterSpacing: ".12em", color: "var(--faint)" }}>{t.history.title(name).toUpperCase()}</div>
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6, maxWidth: 680 }}>
        {rows.map((p) => {
          const tone = HISTORY_TONE[p.k];
          return (
            <li
              key={p.id}
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(0, 1fr) auto",
                gap: 12,
                alignItems: "center",
                padding: "8px 12px",
                borderRadius: 12,
                background: "var(--glass)",
                border: p.id === current ? "1px solid var(--green)" : "1px solid var(--glass-line)",
                opacity: p.k === "ended" ? 0.75 : 1,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{p.partner}</div>
                <div style={{ fontSize: 12, color: "var(--text2)" }}>
                  {p.type} · {t.history.range(lbl(p.start, f, t), lbl(p.end, f, t))}
                  {p.route ? ` · ${t.history.route(p.route)}` : ""}
                </div>
                {p.note && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{p.note}</div>}
              </div>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "3px 10px",
                  borderRadius: 99,
                  whiteSpace: "nowrap",
                  background: tone.bg,
                  color: tone.fg,
                }}
              >
                {p.k === "ended" ? t.history.ended : p.k === "starting" ? t.history.starting : t.history.current}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
