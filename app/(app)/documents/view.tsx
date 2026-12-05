"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition } from "react";
import { CountUp } from "@/components/CountUp";
import { Topbar } from "@/components/Topbar";
import { EmptyAction, EmptyRow } from "@/components/EmptyState";
import { ICONS } from "@/components/Icon";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { useRowKit, type RowAction } from "@/components/table/useRowKit";
import { matches } from "@/lib/search";
import { F } from "@/lib/fonts";
import type { FieldValue } from "@/lib/tables/types";
import { requestRenewal } from "./actions";
import { DOC_TYPES as ALL_DOC_TYPES } from "@/lib/documents";

// ── Types ─────────────────────────────────────────────────────────────────

export type DocKind = "crit" | "warn" | "expired" | "missing" | "valid";
export type DocRow = {
  id: string;
  name: string;
  /** As shown: "FedEx badge". */
  doc: string;
  /** As stored: "Partner badge". */
  type: string;
  num: string;
  exp: string;
  k: DocKind;
  /** "Requested today" / "Requested · 28 Nov" when a request was already sent. */
  requested: string | null;
  /** Stored values of the editable fields (lib/tables/registry.ts). */
  raw: Record<string, FieldValue>;
};
export type DocumentsData = {
  /** Every document needing action, then the latest valid ones. */
  docs: DocRow[];
  stats: Record<Exclude<FilterKey, "attention">, string>;
};
type FilterKey = "attention" | "expiring" | "expired" | "missing" | "valid";

const KIND: Record<DocKind, { status: string; icon: string; bg: string; fg: string; action: string }> = {
  crit: {
    status: "Expires soon",
    icon: "!",
    bg: "var(--crit-bg)",
    fg: "var(--crit)",
    action: "Request renewal",
  },
  warn: {
    status: "Expiring",
    icon: "◷",
    bg: "var(--warn-bg)",
    fg: "var(--warn)",
    action: "Request renewal",
  },
  expired: {
    status: "Expired",
    icon: "×",
    bg: "var(--crit-bg)",
    fg: "var(--crit)",
    action: "Request new copy",
  },
  missing: {
    status: "Missing",
    icon: "?",
    bg: "var(--chip)",
    fg: "var(--text2)",
    action: "Request upload",
  },
  valid: {
    status: "Valid",
    icon: "✓",
    bg: "var(--ok-bg)",
    fg: "var(--ok)",
    action: "View",
  },
};

const GROUPS: Record<FilterKey, DocKind[]> = {
  attention: ["crit", "warn", "expired", "missing"],
  expiring: ["crit", "warn"],
  expired: ["expired"],
  missing: ["missing"],
  valid: ["valid"],
};

const STATS: {
  id: Exclude<FilterKey, "attention">;
  label: string;
  icon: string;
  bg: string;
  fg: string;
}[] = [
  {
    id: "valid",
    label: "Valid documents",
    icon: "✓",
    bg: "var(--ok-bg)",
    fg: "var(--ok)",
  },
  {
    id: "expiring",
    label: "Expire within 30 days",
    icon: "◷",
    bg: "var(--warn-bg)",
    fg: "var(--warn)",
  },
  {
    id: "expired",
    label: "Expired",
    icon: "×",
    bg: "var(--crit-bg)",
    fg: "var(--crit)",
  },
  {
    id: "missing",
    label: "Missing",
    icon: "?",
    bg: "var(--chip)",
    fg: "var(--text2)",
  },
];

const TITLES: Record<FilterKey, string> = {
  attention: "Needs action",
  expiring: "Expiring within 30 days",
  expired: "Expired",
  missing: "Missing",
  valid: "Valid documents (latest uploads)",
};

const DOC_TYPES = [
  "All types",
  ...ALL_DOC_TYPES.map((t) => (t === "ID card" ? "ID card or passport" : t === "Partner badge" ? "Partner badges" : t)),
];
/** Stored document type for each filter option (the first option shows all). */
const TYPE_VALUE: Record<string, string> = { "ID card or passport": "ID card", "Partner badges": "Partner badge" };

const initials = (name: string) =>
  name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");

const th = { fontWeight: 500, padding: "10px 8px" } as const;

// ── View ──────────────────────────────────────────────────────────────────

export function DocumentsView({ docs, stats }: DocumentsData) {
  const [filter, setFilter] = useState<FilterKey>("attention");
  const [type, setType] = useState(DOC_TYPES[0]);
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState<"all" | "no" | "yes">("all");
  const [sent, setSent] = useState<Record<string, string>>(() =>
    Object.fromEntries(docs.flatMap((d) => (d.requested ? [[d.id, d.requested]] : []))),
  );
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const typeValue = type === DOC_TYPES[0] ? null : (TYPE_VALUE[type] ?? type);
  const isAsked = (r: DocRow) => !!(sent[r.id] ?? r.requested);
  const rows = docs.filter(
    (r) =>
      GROUPS[filter].includes(r.k) &&
      (typeValue === null || r.type === typeValue) &&
      (asked === "all" || (asked === "yes") === isAsked(r)) &&
      matches(q, r.name, r.doc, r.num, KIND[r.k].status),
  );
  const narrowed = q.trim() !== "" || asked !== "all";
  const pending = rows.filter((r) => r.k !== "valid" && !sent[r.id]).map((r) => r.id);
  const { rows: pageRows, bar } = usePagination(rows, { storageKey: "documents", resetKey: `${filter}|${type}|${asked}|${q}` });

  /** Shows the request as sent straight away, then saves; rolls back if saving fails. */
  const request = (ids: string[]) => {
    if (ids.length === 0) return;
    setError(null);
    setSent((s) => ({
      ...s,
      ...Object.fromEntries(ids.map((id) => [id, "Requested today"])),
    }));
    startTransition(async () => {
      const res = await requestRenewal(ids);
      if (!res.ok) {
        setSent((s) => Object.fromEntries(Object.entries(s).filter(([id]) => !ids.includes(id))));
        setError(res.error);
      }
    });
  };

  const kit = useRowKit<DocRow>({
    table: "driver_documents",
    id: (r) => r.id,
    name: (r) => `${r.doc} · ${r.name}`,
    values: (r) => r.raw,
    actions: (r): RowAction[] =>
      r.k === "valid"
        ? []
        : [
            {
              label: sent[r.id] ?? KIND[r.k].action,
              icon: ICONS.bell,
              disabled: !!sent[r.id],
              onSelect: () => request([r.id]),
            },
          ],
  });

  return (
    <>
      <Topbar eyebrow="ADMIN" heading="Documents" />

      <div
        className="tiles"
        role="group"
        aria-label="Filter documents"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {STATS.map((k) => {
          const sel = filter === k.id;
          return (
            <button
              key={k.id}
              type="button"
              className="glass lift"
              onClick={() => setFilter(sel ? "attention" : k.id)}
              aria-pressed={sel}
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
                outline: `2px solid ${sel ? "var(--green)" : "transparent"}`,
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
                  fontSize: 16,
                  fontWeight: 700,
                  background: k.bg,
                  color: k.fg,
                }}
              >
                {k.icon}
              </span>
              <span>
                <span
                  style={{
                    display: "block",
                    font: `700 24px ${F.display}`,
                    letterSpacing: "-.03em",
                  }}
                >
                  <CountUp value={stats[k.id]} />
                </span>
                <span
                  style={{
                    display: "block",
                    fontSize: 13,
                    color: "var(--muted)",
                    marginTop: 2,
                  }}
                >
                  {k.label}
                </span>
              </span>
            </button>
          );
        })}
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
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            padding: "14px 18px",
            flexWrap: "wrap",
          }}
        >
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
            {TITLES[filter]} · {rows.length}
          </h2>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <SearchBox label="Search documents" placeholder="Driver, document, number…" height={40} value={q} onChange={setQ} />
            <Select
              variant="pill"
              label="Reminder"
              height={40}
              value={asked}
              onChange={(v) => setAsked(v as "all" | "no" | "yes")}
              options={[
                { value: "all", label: "All" },
                { value: "no", label: "Not sent yet" },
                { value: "yes", label: "Already sent" },
              ]}
              style={{ background: "transparent" }}
            />
            <Select
              variant="pill"
              label="Type"
              height={40}
              value={type}
              onChange={setType}
              options={DOC_TYPES.map((t) => ({ value: t, label: t }))}
              style={{ background: "transparent" }}
            />
            <button
              type="button"
              className="btn2"
              onClick={() => request(pending)}
              disabled={pending.length === 0}
              style={{
                height: 40,
                padding: "0 14px",
                borderRadius: 12,
                border: "1px solid var(--line)",
                background: "var(--field)",
                font: `600 13px ${F.body}`,
                color: "var(--text)",
                cursor: pending.length === 0 ? "default" : "pointer",
                opacity: pending.length === 0 ? 0.5 : 1,
              }}
            >
              {narrowed ? `Send reminders to these ${pending.length}` : "Send all reminders"}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              margin: "0 18px 12px",
              padding: "10px 14px",
              borderRadius: 12,
              background: "var(--crit-bg)",
              color: "var(--crit)",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        )}

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              minWidth: 820,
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
                <th style={{ ...th, padding: "10px 18px" }}>Driver</th>
                <th style={th}>Document</th>
                <th style={th}>Number</th>
                <th style={th}>Expires</th>
                <th style={th}>Status</th>
                <th
                  style={{
                    ...th,
                    padding: "10px 8px",
                    textAlign: "right",
                  }}
                >
                  Action
                </th>
                <th style={{ width: 46 }}>
                  <span className="sr-only-tc">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {kit.visible(pageRows).map((r) => {
                const key = r.id;
                const kind = KIND[r.k];
                const isSent = !!sent[key] && r.k !== "valid";
                return (
                  <tr key={key} className="hov" style={{ borderTop: "1px solid var(--row-line)" }} {...kit.rowProps(r)}>
                    <td style={{ padding: "10px 18px" }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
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
                          {initials(r.name)}
                        </span>
                        <span style={{ fontWeight: 600 }}>{r.name}</span>
                      </div>
                    </td>
                    <td style={{ padding: "10px 8px", color: "var(--text2)" }}>{r.doc}</td>
                    <td
                      style={{
                        padding: "10px 8px",
                        font: `400 13px ${F.mono}`,
                        color: "var(--muted)",
                      }}
                    >
                      {kit.cell(r, "number_last4", r.num)}
                    </td>
                    <td
                      style={{
                        padding: "10px 8px",
                        color: "var(--text2)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {kit.cell(r, "expires_on", r.exp)}
                    </td>
                    <td style={{ padding: "10px 8px" }}>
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
                          background: kind.bg,
                          color: kind.fg,
                        }}
                      >
                        <span aria-hidden="true">{kind.icon}</span>
                        {kind.status}
                      </span>
                    </td>
                    <td
                      style={{
                        padding: "8px",
                        textAlign: "right",
                      }}
                    >
                      {isSent ? (
                        <span
                          role="status"
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: "var(--ok)",
                            whiteSpace: "nowrap",
                          }}
                        >
                          ✓ {sent[key]}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn2"
                          onClick={() => {
                            if (r.k !== "valid") request([r.id]);
                          }}
                          style={{
                            height: 36,
                            padding: "0 14px",
                            borderRadius: 10,
                            border: "1px solid var(--line)",
                            background: "var(--field)",
                            font: `600 13px ${F.body}`,
                            color: "var(--text)",
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {kind.action}
                        </button>
                      )}
                    </td>
                    <td style={{ textAlign: "right", padding: "8px 12px 8px 4px" }}>{kit.menu(r)}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <EmptyRow
                  colSpan={7}
                  icon={filter === "attention" && typeValue === null ? ICONS.check : ICONS.documents}
                  title={
                    q.trim()
                      ? `No documents match "${q.trim()}"`
                      : filter === "attention" && typeValue === null && asked === "all"
                        ? "Nothing needs action"
                        : "No documents here"
                  }
                  action={
                    filter !== "attention" || typeValue !== null || narrowed ? (
                      <EmptyAction
                        onClick={() => {
                          setFilter("attention");
                          setType(DOC_TYPES[0]);
                          setQ("");
                          setAsked("all");
                        }}
                      >
                        {narrowed ? "Clear search and filters" : "Show what needs action"}
                      </EmptyAction>
                    ) : undefined
                  }
                >
                  {narrowed
                    ? "Try another driver name, document or number, or clear the filters."
                    : filter === "attention" && typeValue === null
                      ? "Every driver's documents are valid. Expiring and missing documents show up here."
                      : "No documents match this filter."}
                </EmptyRow>
              )}
            </tbody>
          </table>
        </div>
        {rows.length > 0 && <Pagination {...bar} noun="documents" />}
        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid var(--row-line)",
            fontSize: 13,
            color: "var(--muted)",
          }}
        >
          Drivers get an automatic reminder 30, 14 and 3 days before a document expires.
        </div>
      </section>
      {kit.dialogs}
    </>
  );
}
