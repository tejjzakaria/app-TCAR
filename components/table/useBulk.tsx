"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { csvName, downloadCsv, toCsv, type CsvColumn } from "@/lib/csv";
import { F } from "@/lib/fonts";
import { useLocale, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";

/**
 * Ticking rows and acting on all of them at once. A checkbox starts each row
 * (shift-click ticks the range from the last one), the header's box ticks the
 * rows on this page, and a bar above the table says how many are ticked, can
 * tick every row that matches the filters (on every page) and holds the
 * actions. Only rows still in the filtered list count as selected, so a
 * narrower filter never acts on rows that are out of sight.
 *
 * useRowKit builds on this for the registry tables (Change field, Export CSV,
 * Delete); a table without a row kit can use it on its own (DataTable `bulk`).
 */

export type BulkAction<T> = {
  label: string;
  icon?: string;
  /** Red, for deleting. */
  danger?: boolean;
  /** Which selected rows it applies to (default: all); hidden when none do. The count is shown with the label. */
  only?: (row: T) => boolean;
  /** Gets the selected rows it applies to. A promise keeps the bar busy until it settles. */
  run: (rows: T[]) => void | Promise<unknown>;
  /** Changes or deletes data: off when more than `max` rows are selected. */
  writes?: boolean;
  disabled?: boolean;
};

export type BulkConfig<T> = {
  id: (row: T) => string;
  /** How a row is named for screen readers: "Select Vehicle 12ABC3". */
  name: (row: T) => string;
  /** No checkboxes (nothing this person may do in bulk). */
  off?: boolean;
  actions: BulkAction<T>[];
  /** "3 vehicles selected"; "3 rows selected" when left out. */
  noun?: { one: string; many: string };
  /** At most this many rows for actions that write (the server takes them in parts). Default MAX_BULK (1000). */
  max?: number;
};

export type Bulk<T> = {
  /** Checkboxes are shown. */
  on: boolean;
  has: (row: T) => boolean;
  /** The rows of `all` that are ticked. */
  selected: (all: T[]) => T[];
  clear: () => void;
  /** The header's box: ticks or unticks the rows on this page. */
  head: (page: T[]) => ReactNode;
  /** A row's box. */
  box: (row: T) => ReactNode;
  /** The bar above the table (null while nothing is ticked). `all` is every row that matches the filters. */
  bar: (all: T[]) => ReactNode;
  /** For a page's own <table>: the first header cell and the first cell of a row (null when off), and how many columns they add. */
  headCell: (page: T[]) => ReactNode;
  cell: (row: T) => ReactNode;
  cols: 0 | 1;
  /** Spread on the <tr>: marks a ticked row. */
  rowAttrs: (row: T) => { "data-sel"?: "" };
};

/** Rows an action that writes takes at once: the deletes still waiting when a tab closes must fit one keepalive request (64 kB). */
export const MAX_BULK = 1000;

/** Selection and the bulk bar for one table. */
export function useBulk<T>(cfg: BulkConfig<T>): Bulk<T> {
  const t = useT("table").bulk;
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [last, setLast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const on = !cfg.off && cfg.actions.length > 0;
  const max = cfg.max ?? MAX_BULK;

  const set = (ids: string[], value: boolean) =>
    setPicked((p) => {
      const next = new Set(p);
      ids.forEach((id) => (value ? next.add(id) : next.delete(id)));
      return next;
    });
  const has = (row: T) => picked.has(cfg.id(row));
  const selected = (all: T[]) => (picked.size ? all.filter(has) : []);
  const clear = () => {
    setPicked(new Set());
    setLast(null);
  };

  const onBox = (row: T, e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const id = cfg.id(row);
    const value = !picked.has(id);
    // Shift-click: the same for every row between the last box clicked and this one, in the order on screen.
    if (e.shiftKey && last && last !== id) {
      const boxes = [
        ...(e.currentTarget.closest("[data-bulk-scope], tbody, table")?.querySelectorAll<HTMLElement>("[data-bulk-id]") ?? []),
      ].map((b) => b.dataset.bulkId as string);
      const a = boxes.indexOf(last);
      const b = boxes.indexOf(id);
      if (a >= 0 && b >= 0) {
        set(boxes.slice(Math.min(a, b), Math.max(a, b) + 1), value);
        setLast(id);
        return;
      }
    }
    set([id], value);
    setLast(id);
  };

  const head = (page: T[]) => {
    if (!on) return null;
    const n = page.filter(has).length;
    const state = n === 0 ? false : n === page.length ? true : "mixed";
    return (
      <Box
        state={state}
        label={t.selectPage}
        disabled={page.length === 0}
        onClick={(e) => {
          e.stopPropagation();
          set(page.map(cfg.id), state !== true);
        }}
      />
    );
  };

  const box = (row: T) =>
    on ? <Box state={has(row)} label={t.selectRow(cfg.name(row))} id={cfg.id(row)} onClick={(e) => onBox(row, e)} /> : null;

  const bar = (all: T[]) => {
    if (!on) return null;
    const sel = selected(all);
    if (!sel.length) return null;
    const tooMany = sel.length > max;
    const run = (a: BulkAction<T>, rows: T[]) => {
      const out = a.run(rows);
      if (out && typeof (out as Promise<unknown>).then === "function") {
        setBusy(true);
        void (out as Promise<unknown>).finally(() => setBusy(false));
      }
    };
    return (
      <div
        role="region"
        aria-label={t.region}
        className="bulk-bar"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.defaultPrevented) clear();
        }}
        style={barStyle}
      >
        <strong aria-live="polite" style={{ fontSize: 14 }}>
          {t.selected(sel.length, cfg.noun)}
        </strong>
        {sel.length < all.length && (
          <button type="button" className="btn2" onClick={() => set(all.map(cfg.id), true)} style={linkBtn}>
            {t.selectAll(all.length)}
          </button>
        )}
        <button type="button" className="btn2" onClick={clear} style={linkBtn}>
          {t.clear}
        </button>
        {tooMany && <span style={{ fontSize: 12, color: "var(--warn)" }}>{t.tooMany(max)}</span>}
        <span style={{ flex: 1 }} />
        {cfg.actions.map((a, i) => {
          const rows = a.only ? sel.filter(a.only) : sel;
          if (!rows.length) return null;
          const off = busy || !!a.disabled || (!!a.writes && tooMany);
          return (
            <button
              key={i}
              type="button"
              className="btn2"
              disabled={off}
              aria-busy={busy || undefined}
              onClick={() => run(a, rows)}
              style={{
                ...pill,
                color: a.danger ? "var(--crit)" : "var(--text)",
                opacity: off ? 0.5 : 1,
                cursor: off ? "default" : "pointer",
              }}
            >
              {a.icon && <Icon d={a.icon} size={14} />}
              {rows.length === sel.length ? a.label : t.withCount(a.label, rows.length)}
            </button>
          );
        })}
      </div>
    );
  };

  return {
    on,
    has,
    selected,
    clear,
    head,
    box,
    bar,
    headCell: (page) =>
      on ? (
        <th scope="col" style={{ width: 44, padding: "10px 4px 10px 16px" }}>
          {head(page)}
        </th>
      ) : null,
    cell: (row) =>
      on ? (
        <td className="mt-sel" style={{ width: 44, padding: "10px 4px 10px 16px" }}>
          {box(row)}
        </td>
      ) : null,
    cols: on ? 1 : 0,
    rowAttrs: (row) => (on && has(row) ? { "data-sel": "" } : {}),
  };
}

/**
 * The Export CSV bulk action: the ticked rows as a file for Excel. `columns`
 * may depend on the rows (e.g. the fields they have).
 */
export function useCsvAction() {
  const t = useT("table").bulk;
  const locale = useLocale();
  return <T,>(file: string, columns: CsvColumn<T>[] | ((rows: T[]) => CsvColumn<T>[])): BulkAction<T> => ({
    label: t.exportCsv,
    icon: ICONS.download,
    run: (rows) => {
      const cols = typeof columns === "function" ? columns(rows) : columns;
      downloadCsv(csvName(file), toCsv(cols, rows, locale, { yes: t.yes, no: t.no }));
      toast({ text: t.exported(rows.length) });
    },
  });
}

/** A checkbox in a table: on, off or "mixed" (some rows of the page). */
function Box({
  state,
  label,
  id,
  disabled,
  onClick,
}: {
  state: boolean | "mixed";
  label: string;
  id?: string;
  disabled?: boolean;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
}) {
  const filled = state !== false;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state}
      aria-label={label}
      title={label}
      data-bulk-id={id}
      disabled={disabled}
      className="chk bulk-box"
      onClick={onClick}
      onDoubleClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => {
        // Shift-click would otherwise select the text between the rows.
        if (e.shiftKey) e.preventDefault();
      }}
      style={{
        display: "inline-grid",
        placeItems: "center",
        width: 28,
        height: 28,
        margin: -4,
        padding: 0,
        border: 0,
        background: "none",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.4 : 1,
        verticalAlign: "middle",
      }}
    >
      <span
        aria-hidden="true"
        className="chk-box"
        data-on={filled || undefined}
        style={{
          width: 18,
          height: 18,
          borderRadius: 6,
          display: "grid",
          placeItems: "center",
          border: `1.5px solid ${filled ? "var(--green)" : "var(--line-strong)"}`,
          background: filled ? "var(--green)" : "var(--field)",
          color: "#fff",
        }}
      >
        {state === true && <Icon d={ICONS.check} size={12} strokeWidth={3} />}
        {state === "mixed" && <span style={{ width: 8, height: 2, borderRadius: 1, background: "currentColor" }} />}
      </span>
    </button>
  );
}

const barStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  flexWrap: "wrap",
  padding: "10px 16px",
  borderBottom: "1px solid var(--row-line)",
  background: "var(--tint)",
};
const linkBtn: CSSProperties = {
  border: 0,
  background: "none",
  padding: "0 4px",
  color: "var(--green)",
  font: `600 13px ${F.body}`,
  cursor: "pointer",
};
const pill: CSSProperties = {
  height: 32,
  padding: "0 12px",
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  borderRadius: 10,
  border: "1px solid var(--line)",
  background: "var(--field)",
  font: `600 12px ${F.body}`,
  whiteSpace: "nowrap",
};
