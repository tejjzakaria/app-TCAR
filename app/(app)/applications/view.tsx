"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition, type CSSProperties } from "react";
import { CountUp } from "@/components/CountUp";
import { Topbar } from "@/components/Topbar";
import { EmptyState } from "@/components/EmptyState";
import { ICONS } from "@/components/Icon";
import { Select } from "@/components/Select";
import { useRowKit, type RowAction } from "@/components/table/useRowKit";
import { F } from "@/lib/fonts";
import type { FieldValue } from "@/lib/tables/types";
import { setApplicationState } from "./actions";

// ── Types ─────────────────────────────────────────────────────────────────

export type AppState = "new" | "invited" | "declined";

export type Application = {
  id: string;
  name: string;
  when: string;
  source: string;
  lic: string | null;
  exp: string | null;
  lang: string | null;
  area: string | null;
  note: string | null;
  /** Arrived within the last 7 days. */
  recent: boolean;
  /** Arrived in the current calendar month. */
  thisMonth: boolean;
  /** Stored values of the editable fields (lib/tables/registry.ts). */
  raw: Record<string, FieldValue>;
};

export type ApplicationsData = {
  /** Newest first. */
  apps: Application[];
  /** Decision per application id. */
  state: Record<string, AppState>;
};

type SortKey = "Newest first" | "Most experience";

/** Years of driving experience from text like "4 years driving" or "Under 1 year". */
function years(exp: string | null) {
  if (!exp) return 0;
  const n = exp.match(/\d+(?:\.\d+)?/);
  if (!n) return 0;
  return /under/i.test(exp) ? parseFloat(n[0]) - 0.5 : parseFloat(n[0]);
}

const TABS: { id: AppState; label: string }[] = [
  { id: "new", label: "New" },
  { id: "invited", label: "Invited" },
  { id: "declined", label: "Declined" },
];

const TONES = ["#B7E2C2", "#D6EDDC", "#9FD8AE", "#CBE8D3"];

const CUBE = (
  <svg viewBox="0 0 28 28" aria-hidden="true" style={{ width: 28, height: 28, flex: "none" }}>
    <path d="M14 2L26 9L14 16L2 9Z" fill="#37B34A" />
    <path d="M2 9L14 16V27L2 20Z" fill="#006838" />
    <path d="M26 9L14 16V27L26 20Z" fill="#009345" />
  </svg>
);

const chip: CSSProperties = {
  fontSize: 12,
  fontWeight: 500,
  padding: "4px 9px",
  borderRadius: 8,
  background: "var(--chip)",
};

// ── View ──────────────────────────────────────────────────────────────────

export function ApplicationsView({ apps, state }: ApplicationsData) {
  const [tab, setTab] = useState<AppState>("new");
  const [sort, setSort] = useState<SortKey>("Newest first");
  const [st, setSt] = useState<Record<string, AppState>>(state);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  // Applications that were new when the page loaded stay on the "New" tab after a decision, so it can be undone in place.
  const [pinned] = useState(() => new Set(apps.filter((a) => state[a.id] === "new").map((a) => a.id)));

  const stateOf = (id: string): AppState => st[id] ?? "new";
  /** Updates the card straight away, then saves; rolls back if saving fails. */
  const set = (id: string, v: AppState) => {
    const prev = stateOf(id);
    setError(null);
    setSt((s) => ({ ...s, [id]: v }));
    startTransition(async () => {
      const res = await setApplicationState(id, v);
      if (!res.ok) {
        setSt((s) => ({ ...s, [id]: prev }));
        setError(res.error);
      }
    });
  };

  const counts: Record<AppState, number> = { new: 0, invited: 0, declined: 0 };
  apps.forEach((a) => {
    counts[stateOf(a.id)]++;
  });

  const tiles = [
    {
      value: String(apps.filter((a) => a.recent && stateOf(a.id) === "new").length),
      label: "New this week",
    },
    { value: String(counts.invited), label: "Invited to intake" },
    { value: String(counts.declined), label: "Declined" },
    {
      value: String(apps.filter((a) => a.thisMonth).length),
      label: "This month",
    },
  ];

  const kit = useRowKit<Application>({
    table: "applications",
    id: (a) => a.id,
    name: (a) => a.name,
    values: (a) => a.raw,
    // The decision is changed with the actions below, which keep the cards and counts in step.
    dialogFields: ["full_name", "source", "licences", "experience", "languages", "area", "note"],
    actions: (a): RowAction[] => {
      const v = stateOf(a.id);
      return [
        { label: "Invite to intake", icon: ICONS.check, disabled: v === "invited", onSelect: () => set(a.id, "invited") },
        { label: "Decline", icon: ICONS.close, disabled: v === "declined", onSelect: () => set(a.id, "declined") },
        { label: "Move back to New", disabled: v === "new", onSelect: () => set(a.id, "new") },
      ];
    },
  });
  const shown = new Set(kit.visible(apps).map((a) => a.id));

  const ordered = apps.map((a, i) => ({ a, i }));
  if (sort === "Most experience") ordered.sort((x, y) => years(y.a.exp) - years(x.a.exp) || x.i - y.i);
  const visible = ordered.filter(({ a }) => shown.has(a.id) && (stateOf(a.id) === tab || (tab === "new" && pinned.has(a.id))));

  return (
    <>
      <Topbar eyebrow="PEOPLE" heading="Applications" />

      <div
        className="tiles"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {tiles.map((t) => (
          <div
            key={t.label}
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
                <CountUp value={t.value} />
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.label}</div>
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
          aria-label="Application status"
          style={{
            display: "flex",
            gap: 4,
            padding: 4,
            borderRadius: 14,
            background: "var(--chip)",
          }}
        >
          {TABS.map((tb) => {
            const on = tab === tb.id;
            return (
              <button
                key={tb.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(tb.id)}
                style={{
                  height: 36,
                  padding: "0 14px",
                  border: 0,
                  borderRadius: 10,
                  cursor: "pointer",
                  font: `600 13px ${F.body}`,
                  color: "var(--text)",
                  background: on ? "var(--sel)" : "transparent",
                  boxShadow: on ? "0 1px 3px rgba(0,0,0,.1)" : "none",
                }}
              >
                {tb.label} <span style={{ color: "var(--muted)", fontWeight: 500 }}>{counts[tb.id]}</span>
              </button>
            );
          })}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            fontSize: 13,
            color: "var(--muted)",
          }}
        >
          <Select
            variant="pill"
            label="Sort"
            value={sort}
            onChange={(v) => setSort(v as SortKey)}
            options={["Newest first", "Most experience"].map((o) => ({ value: o, label: o }))}
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: "10px 14px",
            borderRadius: 14,
            background: "var(--crit-bg)",
            color: "var(--crit)",
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          {error}
        </div>
      )}

      {visible.length === 0 && (
        <div className="glass" style={{ borderRadius: 22 }}>
          <EmptyState
            icon={ICONS.applications}
            title={{ new: "No new applications", invited: "No one invited yet", declined: "No declined applications" }[tab]}
          >
            {
              {
                new: "New applications from the website show up here.",
                invited: "Applicants you invite to an intake show up here.",
                declined: "Applications you decline show up here.",
              }[tab]
            }
          </EmptyState>
        </div>
      )}

      <div
        className="g3"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {visible.map(({ a, i }) => {
          const v = stateOf(a.id);
          const inv = v === "invited";
          return (
            <article
              key={a.id}
              {...kit.rowProps(a)}
              className="card"
              style={{
                borderRadius: 24,
                background: "var(--glass)",
                border: "1px solid var(--glass-line)",
                backdropFilter: "blur(28px) saturate(1.6)",
                WebkitBackdropFilter: "blur(28px) saturate(1.6)",
                boxShadow: "var(--glass-sh)",
                padding: 20,
                display: "flex",
                flexDirection: "column",
                gap: 14,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 14,
                    flex: "none",
                    display: "grid",
                    placeItems: "center",
                    background: TONES[i % 4],
                    color: "var(--brand)",
                    font: `700 14px ${F.display}`,
                  }}
                >
                  {a.name
                    .split(" ")
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join("")}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  {kit.cell(a, "full_name", <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{a.name}</h2>)}
                  <div
                    style={{
                      display: "flex",
                      gap: 4,
                      fontSize: 13,
                      color: "var(--muted)",
                      marginTop: 2,
                    }}
                  >
                    <span style={{ flex: "none" }}>{a.when} ·</span>
                    {kit.cell(a, "source", a.source)}
                  </div>
                </div>
                {v === "new" && (
                  <span
                    style={{
                      font: `500 10px ${F.mono}`,
                      letterSpacing: ".12em",
                      padding: "4px 8px",
                      borderRadius: 99,
                      background: "var(--tint)",
                      color: "var(--green)",
                    }}
                  >
                    NEW
                  </span>
                )}
                {kit.menu(a)}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {a.lic &&
                  kit.cell(
                    a,
                    "licences",
                    <span
                      style={{
                        font: `500 12px ${F.mono}`,
                        padding: "4px 9px",
                        borderRadius: 8,
                        background: "var(--chip)",
                      }}
                    >
                      Licence {a.lic}
                    </span>,
                  )}
                {a.exp && kit.cell(a, "experience", <span style={chip}>{a.exp}</span>)}
                {a.lang && kit.cell(a, "languages", <span style={chip}>{a.lang}</span>)}
                {a.area && kit.cell(a, "area", <span style={chip}>{a.area}</span>)}
              </div>

              <div
                style={{
                  fontSize: 14,
                  lineHeight: 1.5,
                  color: "var(--text2)",
                  minHeight: 63,
                }}
              >
                {kit.cell(a, "note", <p style={{ margin: 0, minHeight: 21 }}>{a.note ? `“${a.note}”` : ""}</p>)}
              </div>

              {v === "new" ? (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                    gap: 8,
                    marginTop: "auto",
                  }}
                >
                  <button
                    type="button"
                    className="btn2"
                    onClick={() => set(a.id, "declined")}
                    style={{
                      height: 42,
                      borderRadius: 12,
                      border: "1px solid var(--line)",
                      background: "var(--field)",
                      font: `600 14px ${F.body}`,
                      color: "var(--text)",
                      cursor: "pointer",
                    }}
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    className="btn1"
                    onClick={() => set(a.id, "invited")}
                    style={{
                      height: 42,
                      borderRadius: 12,
                      border: 0,
                      background: "var(--btn)",
                      font: `600 14px ${F.body}`,
                      color: "#FFFFFF",
                      cursor: "pointer",
                    }}
                  >
                    Invite to intake
                  </button>
                </div>
              ) : (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    marginTop: "auto",
                    padding: "10px 12px",
                    borderRadius: 12,
                    background: inv ? "var(--ok-bg)" : "var(--chip)",
                    color: inv ? "var(--ok)" : "var(--text2)",
                    fontSize: 14,
                    fontWeight: 600,
                  }}
                >
                  <span>
                    <span aria-hidden="true">{inv ? "✓" : "×"}</span> {inv ? "Invited to intake" : "Declined"}
                  </span>
                  <button
                    type="button"
                    onClick={() => set(a.id, "new")}
                    style={{
                      border: 0,
                      background: "transparent",
                      font: `600 13px ${F.body}`,
                      color: "inherit",
                      textDecoration: "underline",
                      cursor: "pointer",
                      minHeight: 32,
                    }}
                  >
                    Undo
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {kit.dialogs}
    </>
  );
}
