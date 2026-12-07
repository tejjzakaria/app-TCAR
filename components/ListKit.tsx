"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type CSSProperties, type ReactNode } from "react";
import { CountUp } from "@/components/CountUp";
import { EmptyRow, EmptyState } from "@/components/EmptyState";
import { Select } from "@/components/Select";
import type { Bulk } from "@/components/table/useBulk";
import type { RowKit } from "@/components/table/useRowKit";
import { Topbar } from "@/components/Topbar";
import { F } from "@/lib/fonts";
import { num } from "@/lib/dates";
import { useFormat, useT } from "@/lib/i18n/client";

// Building blocks shared by the back-office list pages (Fleet, Partner work,
// Deductions, Leave, Bank) and the driver profile, so they look like the rest.

/** The frosted panel every table and card sits in. */
export const panelGlass: CSSProperties = {
  borderRadius: 24,
  background: "var(--glass)",
  border: "1px solid var(--glass-line)",
  backdropFilter: "blur(28px) saturate(1.6)",
  WebkitBackdropFilter: "blur(28px) saturate(1.6)",
  boxShadow: "var(--glass-sh)",
};

export type Tone = "ok" | "warn" | "crit" | "info" | "neutral";

const TONES: Record<Tone, { bg: string; fg: string }> = {
  ok: { bg: "var(--ok-bg)", fg: "var(--ok)" },
  warn: { bg: "var(--warn-bg)", fg: "var(--warn)" },
  crit: { bg: "var(--crit-bg)", fg: "var(--crit)" },
  info: { bg: "var(--info-bg)", fg: "var(--info)" },
  neutral: { bg: "var(--chip)", fg: "var(--text2)" },
};

/** A small status pill, e.g. "Active" or "Expired". */
export function Chip({ tone = "neutral", children, dot }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  const t = TONES[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 12,
        fontWeight: 600,
        padding: "3px 9px",
        borderRadius: 99,
        whiteSpace: "nowrap",
        background: t.bg,
        color: t.fg,
      }}
    >
      {dot && <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor" }} />}
      {children}
    </span>
  );
}

/** A route or plate in monospace, e.g. "M58" or "VXR-12-K". */
export function Mono({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        font: `500 12px ${F.mono}`,
        padding: "2px 6px",
        borderRadius: 6,
        background: "var(--chip)",
        color: "var(--text2)",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

const CUBE = (
  <svg viewBox="0 0 28 28" aria-hidden="true" style={{ width: 28, height: 28, flex: "none" }}>
    <path d="M14 2L26 9L14 16L2 9Z" fill="#37B34A" />
    <path d="M2 9L14 16V27L2 20Z" fill="#006838" />
    <path d="M26 9L14 16V27L26 20Z" fill="#009345" />
  </svg>
);

export type Tile = { label: string; value: string | number; tone?: Tone; onClick?: () => void; active?: boolean };

/** The row of summary numbers at the top of a page. A tile with onClick filters the table. */
export function StatTiles({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="tiles" style={{ display: "grid", gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))`, gap: 16 }}>
      {tiles.map((t) => {
        const body = (
          <>
            {CUBE}
            <div style={{ minWidth: 0, textAlign: "left" }}>
              <div
                style={{
                  // Long amounts ("−€491,130") get a smaller size so they fit narrow tiles.
                  font: `700 ${String(t.value).length > 9 ? 19 : String(t.value).length > 7 ? 21 : 24}px ${F.display}`,
                  letterSpacing: "-.03em",
                  whiteSpace: "nowrap",
                  color: t.tone ? TONES[t.tone].fg : "var(--text)",
                }}
              >
                <CountUp value={t.value} />
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.label}</div>
            </div>
          </>
        );
        const style: CSSProperties = {
          borderRadius: 22,
          padding: "14px 18px",
          display: "flex",
          alignItems: "center",
          gap: 14,
          outline: t.active ? "2px solid var(--green)" : undefined,
        };
        return t.onClick ? (
          <button
            key={t.label}
            type="button"
            className="glass lift"
            aria-pressed={t.active}
            onClick={t.onClick}
            style={{ ...style, border: 0, cursor: "pointer", font: "inherit", color: "inherit" }}
          >
            {body}
          </button>
        ) : (
          <div key={t.label} className="glass lift" style={style}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

/** The line of tabs, search and filters above a table. */
export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div className="tbar" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      {children}
    </div>
  );
}

export type Column<T> = {
  label: ReactNode;
  render: (row: T) => ReactNode;
  align?: "left" | "right" | "center";
  width?: number | string;
  /** Muted grey text, for secondary columns. */
  muted?: boolean;
  nowrap?: boolean;
  /** With a row kit: the registry field this column edits on double-click. */
  field?: string;
  /**
   * On phones rows become cards (globals.css, .mt). By default the first column is
   * the card's title and the rest are "label  value" lines; "main" makes this one
   * the title instead, "plain" drops its label, "hide" leaves it off the card.
   */
  card?: "main" | "plain" | "hide";
};

type TableProps<T> = {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T, i: number) => string;
  minWidth?: number;
  /** Shown as the only row when there are no rows. */
  empty: { icon: string; title: string; text?: ReactNode; action?: ReactNode };
  /** Usually <Pagination />. */
  footer?: ReactNode;
  /** Extra rows at the end of the table, e.g. totals. */
  foot?: ReactNode;
  title?: ReactNode;
  /** Row actions (⋯ menu, right-click), double-click editing, and checkboxes with the bulk bar. */
  kit?: RowKit<T>;
  /** Checkboxes and the bulk bar for a table without a row kit (see useBulk). */
  bulk?: Bulk<T>;
  /** Every row that matches the search and filters (rows is one page of it): the bulk bar can select them all. */
  all?: T[];
};

/** A table in a glass panel, with the same header, rows and empty state as the other pages. */
export function DataTable<T>({
  columns: cols,
  rows: all,
  rowKey,
  minWidth = 900,
  empty,
  footer,
  foot,
  title,
  kit,
  bulk: ownBulk,
  all: matching,
}: TableProps<T>) {
  const tc = useT("common");
  const rows = kit ? kit.visible(all) : all;
  const bulk = kit?.bulk ?? ownBulk;
  const sel = !!bulk?.on;
  const columns: Column<T>[] = [
    ...(bulk && sel ? [{ label: bulk.head(rows), render: (r: T) => bulk.box(r), width: 44 }] : []),
    ...cols,
    ...(kit
      ? [{ label: <span className="sr-only-tc">{tc.actions}</span>, render: (r: T) => kit.menu(r), align: "right" as const, width: 46 }]
      : []),
  ];
  const mainAt =
    Math.max(
      0,
      cols.findIndex((c) => c.card === "main"),
    ) + (sel ? 1 : 0);
  /** The card role of column i on phones. */
  const cardClass = (c: Column<T>, i: number) =>
    sel && i === 0
      ? "mt-sel"
      : kit && i === columns.length - 1
        ? "mt-act"
        : i === mainAt
          ? "mt-main"
          : c.card === "hide"
            ? "mt-hide"
            : undefined;
  const pad = (i: number) =>
    i === 0 ? (sel ? "10px 4px 10px 16px" : "10px 8px 10px 16px") : i === columns.length - 1 ? "10px 16px 10px 8px" : "10px 8px";
  return (
    <section style={{ ...panelGlass, overflow: "hidden" }}>
      {kit?.dialogs}
      {title && <div style={{ padding: "14px 16px 10px", font: `600 15px ${F.display}` }}>{title}</div>}
      {bulk?.bar(matching ?? all)}
      <div style={{ overflowX: "auto" }}>
        <table className="mt" style={{ width: "100%", minWidth, borderCollapse: "collapse", fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: "left", fontSize: 12, color: "var(--muted)", background: "var(--head)" }}>
              {columns.map((c, i) => (
                <th
                  key={i}
                  scope="col"
                  style={{ fontWeight: 500, padding: pad(i), textAlign: c.align ?? "left", width: c.width, whiteSpace: "nowrap" }}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <EmptyRow colSpan={columns.length} icon={empty.icon} title={empty.title} action={empty.action}>
                {empty.text}
              </EmptyRow>
            )}
            {rows.map((r, ri) => (
              <tr
                key={rowKey(r, ri)}
                className="hov"
                style={{ borderTop: "1px solid var(--row-line)" }}
                {...(kit ? kit.rowProps(r) : ownBulk?.rowAttrs(r))}
              >
                {columns.map((c, i) => (
                  <td
                    key={i}
                    className={cardClass(c, i)}
                    style={{
                      padding: pad(i),
                      textAlign: c.align ?? "left",
                      color: c.muted ? "var(--text2)" : undefined,
                      whiteSpace: c.nowrap ? "nowrap" : undefined,
                      fontVariantNumeric: c.align === "right" ? "tabular-nums" : undefined,
                    }}
                  >
                    {!cardClass(c, i) && c.card !== "plain" && <span className="mt-l">{c.label}</span>}
                    {kit && c.field ? kit.cell(r, c.field, c.render(r), c.align) : c.render(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {foot && rows.length > 0 && <tfoot>{foot}</tfoot>}
        </table>
      </div>
      {footer}
    </section>
  );
}

/** The whole page for someone whose role cannot see it. */
export function NoAccess({
  eyebrow,
  heading,
  icon,
  title,
  children,
}: {
  eyebrow: string;
  heading: string;
  icon: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <>
      <Topbar eyebrow={eyebrow} heading={heading} />
      <section style={panelGlass}>
        <EmptyState icon={icon} title={title}>
          {children}
        </EmptyState>
      </section>
    </>
  );
}

/** "Clear search and filters" style secondary text button for toolbars. */
export function ClearButton({ onClick, children }: { onClick: () => void; children?: ReactNode }) {
  const tc = useT("common");
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        height: 40,
        padding: "0 6px",
        border: 0,
        background: "transparent",
        color: "var(--green)",
        font: `600 13px ${F.body}`,
        cursor: "pointer",
      }}
    >
      {children ?? tc.clearFilters}
    </button>
  );
}

/** "12 Mar 2026" from an ISO date, or a dash. */
export function dateCell(iso: string | null | undefined): ReactNode {
  if (!iso) return <span style={{ color: "var(--muted)" }}>—</span>;
  return <DateText iso={iso} />;
}

/** "10 Dec 2026" in the current language. */
function DateText({ iso }: { iso: string }) {
  return useFormat().date(iso);
}

/** The pill tab bar used above tables, e.g. Vehicles · Assignments · Fuel cards. */
export function Tabs<T extends string>({
  label,
  value,
  onChange,
  tabs,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  tabs: { id: T; label: string; count?: number }[];
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="tabs"
      style={{ display: "flex", gap: 4, padding: 4, borderRadius: 14, background: "var(--chip)", flexWrap: "wrap" }}
    >
      {tabs.map((tb) => {
        const sel = value === tb.id;
        return (
          <button
            key={tb.id}
            type="button"
            role="tab"
            aria-selected={sel}
            onClick={() => onChange(tb.id)}
            style={{
              height: 36,
              padding: "0 14px",
              flex: "none",
              whiteSpace: "nowrap",
              border: 0,
              borderRadius: 10,
              cursor: "pointer",
              font: `600 13px ${F.body}`,
              color: "var(--text)",
              background: sel ? "var(--sel)" : "transparent",
              boxShadow: sel ? "0 1px 3px rgba(0,0,0,.1)" : "none",
            }}
          >
            {tb.label}
            {tb.count !== undefined && <span style={{ color: "var(--muted)", fontWeight: 500 }}> {num(tb.count)}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** A driver's name linking to their profile, or a dash. */
export function DriverLink({ id, name }: { id: string | null; name: string | null }) {
  if (!name) return <span style={{ color: "var(--muted)" }}>—</span>;
  if (!id) return <>{name}</>;
  return (
    <Link href={`/drivers/${id}`} style={{ color: "inherit", fontWeight: 600, textDecoration: "none" }}>
      {name}
    </Link>
  );
}

/** Picks the month a server-paged page shows, e.g. /bank?month=2026-11. */
export function MonthPicker({ month, months, path }: { month: string; months: string[]; path: string }) {
  const f = useFormat();
  const t = useT("ui");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, opacity: pending ? 0.6 : 1 }}>
      <Select
        variant="pill"
        label={t.month}
        height={40}
        value={month}
        onChange={(m) => startTransition(() => router.push(`${path}?month=${m}`, { scroll: false }))}
        options={months.map((m) => ({ value: m, label: f.month(m) }))}
      />
    </span>
  );
}
