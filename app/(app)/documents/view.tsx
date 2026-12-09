"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition, type ReactNode } from "react";
import { CountUp } from "@/components/CountUp";
import { DriverPhoto } from "@/components/DriverPhoto";
import { Topbar } from "@/components/Topbar";
import { EmptyAction, EmptyRow } from "@/components/EmptyState";
import { ICONS } from "@/components/Icon";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { useRowKit, type RowAction } from "@/components/table/useRowKit";
import { useT } from "@/lib/i18n/client";
import { matches } from "@/lib/search";
import { F } from "@/lib/fonts";
import { ReadDocumentDialog, canRead } from "@/components/ReadDocumentDialog";
import { useShell } from "@/lib/shell-store";
import { TABLES } from "@/lib/tables/registry";
import { canEdit, type FieldValue } from "@/lib/tables/types";
import { requestRenewal } from "./actions";
import { DOC_TYPES as ALL_DOC_TYPES } from "@/lib/documents";

// ── Types ─────────────────────────────────────────────────────────────────

export type DocKind = "crit" | "warn" | "expired" | "missing" | "valid";
export type DocRow = {
  id: string;
  driverId: string;
  /** The driver's accepted selfie (profile photo), or null. */
  photo: string | null;
  name: string;
  /** As shown: "FedEx badge". */
  doc: string;
  /** As stored: "Partner badge". */
  type: string;
  partner: string | null;
  /** A file or photos are kept, so it can be read with AI. */
  hasFile: boolean;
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

type ActionKey = "renew" | "newCopy" | "upload" | "view";

// Status text is t.status[kind]; the action text is t.action[action].
const KIND: Record<DocKind, { icon: string; bg: string; fg: string; action: ActionKey }> = {
  crit: {
    icon: "!",
    bg: "var(--crit-bg)",
    fg: "var(--crit)",
    action: "renew",
  },
  warn: {
    icon: "◷",
    bg: "var(--warn-bg)",
    fg: "var(--warn)",
    action: "renew",
  },
  expired: {
    icon: "×",
    bg: "var(--crit-bg)",
    fg: "var(--crit)",
    action: "newCopy",
  },
  missing: {
    icon: "?",
    bg: "var(--chip)",
    fg: "var(--text2)",
    action: "upload",
  },
  valid: {
    icon: "✓",
    bg: "var(--ok-bg)",
    fg: "var(--ok)",
    action: "view",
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
  icon: string;
  bg: string;
  fg: string;
}[] = [
  {
    id: "valid",
    icon: "✓",
    bg: "var(--ok-bg)",
    fg: "var(--ok)",
  },
  {
    id: "expiring",
    icon: "◷",
    bg: "var(--warn-bg)",
    fg: "var(--warn)",
  },
  {
    id: "expired",
    icon: "×",
    bg: "var(--crit-bg)",
    fg: "var(--crit)",
  },
  {
    id: "missing",
    icon: "?",
    bg: "var(--chip)",
    fg: "var(--text2)",
  },
];

/** Type filter: the stored document types (they stay English), plus "all". */
const ALL_TYPES = "all";
const TYPE_OPTIONS = ALL_DOC_TYPES.map((t) => ({
  value: t as string,
  label: t === "ID card" ? "ID card or passport" : t === "Partner badge" ? "Partner badges" : t,
}));

const initials = (name: string) =>
  name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");

const th = { fontWeight: 500, padding: "10px 8px" } as const;

// ── View ──────────────────────────────────────────────────────────────────

/** `notice` shows under the tiles: documents drivers sent from the app. */
export function DocumentsView({ docs, stats, notice }: DocumentsData & { notice?: ReactNode }) {
  const t = useT("documents");
  const tp = useT("pages").app.documents;
  const [filter, setFilter] = useState<FilterKey>("attention");
  const [type, setType] = useState(ALL_TYPES);
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState<"all" | "no" | "yes">("all");
  const [sent, setSent] = useState<Record<string, string>>(() =>
    Object.fromEntries(docs.flatMap((d) => (d.requested ? [[d.id, d.requested]] : []))),
  );
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const typeValue = type === ALL_TYPES ? null : type;
  const isAsked = (r: DocRow) => !!(sent[r.id] ?? r.requested);
  const rows = docs.filter(
    (r) =>
      GROUPS[filter].includes(r.k) &&
      (typeValue === null || r.type === typeValue) &&
      (asked === "all" || (asked === "yes") === isAsked(r)) &&
      matches(q, r.name, r.doc, r.num, t.status[r.k]),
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
      ...Object.fromEntries(ids.map((id) => [id, t.requestedToday])),
    }));
    startTransition(async () => {
      const res = await requestRenewal(ids);
      if (!res.ok) {
        setSent((s) => Object.fromEntries(Object.entries(s).filter(([id]) => !ids.includes(id))));
        setError(res.error);
      }
    });
  };

  const [reading, setReading] = useState<DocRow | null>(null);
  const mayRead = canEdit(useShell()?.user, TABLES.driver_documents);
  const kit = useRowKit<DocRow>({
    table: "driver_documents",
    id: (r) => r.id,
    name: (r) => `${r.doc} · ${r.name}`,
    values: (r) => r.raw,
    actions: (r): RowAction[] => [
      ...(r.k === "valid"
        ? []
        : [
            {
              label: sent[r.id] ?? t.action[KIND[r.k].action],
              icon: ICONS.bell,
              disabled: !!sent[r.id],
              onSelect: () => request([r.id]),
            },
          ]),
      ...(mayRead && canRead(r.type, r.hasFile) ? [{ label: t.onFile.action, icon: ICONS.eye, onSelect: () => setReading(r) }] : []),
    ],
    bulk: {
      actions: [
        {
          label: t.sendReminders,
          icon: ICONS.bell,
          only: (r) => r.k !== "valid" && !sent[r.id],
          run: (list) => {
            for (let i = 0; i < list.length; i += 500) request(list.slice(i, i + 500).map((r) => r.id));
            kit.bulk.clear();
          },
        },
      ],
    },
  });

  return (
    <>
      <Topbar eyebrow={tp.eyebrow} heading={tp.heading} />

      <div
        className="tiles"
        role="group"
        aria-label={t.filterTiles}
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
                  {t.stats[k.id]}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {notice}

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
            {t.titles[filter]} · {rows.length}
          </h2>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <SearchBox label={t.search} placeholder={t.searchPlaceholder} height={40} value={q} onChange={setQ} />
            <Select
              variant="pill"
              label={t.reminder}
              height={40}
              value={asked}
              onChange={(v) => setAsked(v as "all" | "no" | "yes")}
              options={[
                { value: "all", label: t.reminderAll },
                { value: "no", label: t.reminderNo },
                { value: "yes", label: t.reminderYes },
              ]}
              style={{ background: "transparent" }}
            />
            <Select
              variant="pill"
              label={t.type}
              height={40}
              value={type}
              onChange={setType}
              options={[{ value: ALL_TYPES, label: t.allTypes }, ...TYPE_OPTIONS]}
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
              {narrowed ? t.sendThese(pending.length) : t.sendAll}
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

        {kit.bulk.bar(rows)}
        <div style={{ overflowX: "auto" }}>
          <table
            className="mt"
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
                {kit.bulk.headCell(kit.visible(pageRows))}
                <th style={{ ...th, padding: kit.bulk.on ? "10px 8px" : "10px 18px" }}>{t.columns.driver}</th>
                <th style={th}>{t.columns.document}</th>
                <th style={th}>{t.columns.number}</th>
                <th style={th}>{t.columns.expires}</th>
                <th style={th}>{t.columns.status}</th>
                <th
                  style={{
                    ...th,
                    padding: "10px 8px",
                    textAlign: "right",
                  }}
                >
                  {t.columns.action}
                </th>
                <th style={{ width: 46 }}>
                  <span className="sr-only-tc">{t.columns.actions}</span>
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
                    {kit.bulk.cell(r)}
                    <td className="mt-main" style={{ padding: kit.bulk.on ? "10px 8px" : "10px 18px" }}>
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
                            overflow: "hidden",
                          }}
                        >
                          <DriverPhoto driverId={r.driverId} file={r.photo}>
                            {initials(r.name)}
                          </DriverPhoto>
                        </span>
                        <span style={{ fontWeight: 600 }}>{r.name}</span>
                      </div>
                    </td>
                    <td data-label={t.columns.document} style={{ padding: "10px 8px", color: "var(--text2)" }}>
                      {r.doc}
                    </td>
                    <td
                      data-label={t.columns.number}
                      style={{
                        padding: "10px 8px",
                        font: `400 13px ${F.mono}`,
                        color: "var(--muted)",
                      }}
                    >
                      {kit.cell(r, "number_last4", r.num)}
                    </td>
                    <td
                      data-label={t.columns.expires}
                      style={{
                        padding: "10px 8px",
                        color: "var(--text2)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {kit.cell(r, "expires_on", r.exp)}
                    </td>
                    <td data-label={t.columns.status} style={{ padding: "10px 8px" }}>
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
                        {t.status[r.k]}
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
                          {t.action[kind.action]}
                        </button>
                      )}
                    </td>
                    <td className="mt-act" style={{ textAlign: "right", padding: "8px 12px 8px 4px" }}>
                      {kit.menu(r)}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <EmptyRow
                  colSpan={7 + kit.bulk.cols}
                  icon={filter === "attention" && typeValue === null ? ICONS.check : ICONS.documents}
                  title={
                    q.trim()
                      ? t.noMatch(q.trim())
                      : filter === "attention" && typeValue === null && asked === "all"
                        ? t.nothingNeedsAction
                        : t.noneHere
                  }
                  action={
                    filter !== "attention" || typeValue !== null || narrowed ? (
                      <EmptyAction
                        onClick={() => {
                          setFilter("attention");
                          setType(ALL_TYPES);
                          setQ("");
                          setAsked("all");
                        }}
                      >
                        {narrowed ? t.clearAll : t.showAttention}
                      </EmptyAction>
                    ) : undefined
                  }
                >
                  {narrowed ? t.noMatchText : filter === "attention" && typeValue === null ? t.allValidText : t.noFilterMatch}
                </EmptyRow>
              )}
            </tbody>
          </table>
        </div>
        {rows.length > 0 && <Pagination {...bar} noun={t.pager} />}
        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid var(--row-line)",
            fontSize: 13,
            color: "var(--muted)",
          }}
        >
          {t.footer}
        </div>
      </section>
      {kit.dialogs}
      {reading && (
        <ReadDocumentDialog
          doc={{ id: reading.id, driverId: reading.driverId, driver: reading.name, label: reading.doc, type: reading.type, partner: reading.partner }}
          onClose={() => setReading(null)}
        />
      )}
    </>
  );
}
