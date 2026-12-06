"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Select } from "@/components/Select";
import { F } from "@/lib/fonts";
import { num } from "@/lib/dates";
import { useLocale, useT } from "@/lib/i18n/client";
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, pageSizeFrom } from "@/lib/pagination";

const STORAGE_PREFIX = "tc:page-size:";

export type PaginationProps = {
  /** 1-based. */
  page: number;
  pageSize: number;
  /** Rows in the whole list (after filters), not just this page. */
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  /** Extra text after "Showing 1–25 of 335", e.g. "· Timeline runs Jan–Jun". */
  note?: ReactNode;
  /** Something on the far right after the page buttons, e.g. an Export link. */
  extra?: ReactNode;
  /**
   * What the rows are, for "Showing 1–25 of 335 drivers": the word for a count
   * (`(n) => t.drivers(n)`), or `{ one, many }` (`{ one: "driver", many: "drivers" }`),
   * already in the current language. A plain string is the plural; in English
   * its singular is guessed, in Dutch it is used as it is.
   */
  noun?: string | { one: string; many: string } | ((count: number) => string);
};

const btn: CSSProperties = {
  height: 36,
  padding: "0 14px",
  borderRadius: 10,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  font: `600 13px ${F.body}`,
  cursor: "pointer",
};

/**
 * The footer of a table: which rows are shown, how many rows per page, and
 * Previous / Next. Works for lists paged in the browser (see usePagination) and
 * for lists paged by the server (pass page, total and the handlers yourself).
 */
export function Pagination({ page, pageSize, total, onPageChange, onPageSizeChange, note, extra, noun }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  const from = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const to = Math.min(total, current * pageSize);
  const t = useT("ui").pagination;
  const tc = useT("common");
  const locale = useLocale();
  const word =
    noun === undefined
      ? ""
      : typeof noun === "function"
        ? noun(total)
        : typeof noun === "string"
          ? total === 1 && locale === "en"
            ? singular(noun)
            : noun
          : total === 1
            ? noun.one
            : noun.many;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
        padding: "10px 16px",
        borderTop: "1px solid var(--row-line)",
        fontSize: 13,
        color: "var(--muted)",
      }}
    >
      <span aria-live="polite">
        {total === 0 ? t.nothing : t.showing(num(from), num(to), num(total), word)}
        {note}
      </span>
      <div className="pg-ctl" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <Select
          variant="pill"
          label={t.rowsPerPage}
          height={36}
          value={String(pageSize)}
          onChange={(v) => onPageSizeChange(Number(v))}
          options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
        />
        <button
          type="button"
          className="btn2"
          style={{ ...btn, opacity: current <= 1 ? 0.5 : 1, cursor: current <= 1 ? "default" : "pointer" }}
          disabled={current <= 1}
          onClick={() => onPageChange(current - 1)}
        >
          {tc.previous}
        </button>
        <span style={{ minWidth: 86, textAlign: "center", color: "var(--text2)", fontWeight: 500 }}>
          {t.pageOf(num(current), num(pages))}
        </span>
        <button
          type="button"
          className="btn2"
          style={{ ...btn, opacity: current >= pages ? 0.5 : 1, cursor: current >= pages ? "default" : "pointer" }}
          disabled={current >= pages}
          onClick={() => onPageChange(current + 1)}
        >
          {tc.next}
        </button>
        {extra}
      </div>
    </div>
  );
}

/** Tells useSyncExternalStore when a saved size changes (in another tab too). */
function subscribeToSizes(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/** English only: "drivers" → "driver", "entries" → "entry", "team members" → "team member". */
function singular(noun: string): string {
  if (noun.endsWith("ies")) return `${noun.slice(0, -3)}y`;
  return noun.endsWith("s") ? noun.slice(0, -1) : noun;
}

/** The saved "Rows per page" for one table, or null. */
function savedSize(key: string | undefined): number | null {
  if (!key || typeof window === "undefined") return null;
  try {
    return pageSizeFrom(window.localStorage.getItem(STORAGE_PREFIX + key));
  } catch {
    return null;
  }
}

/**
 * Pages a list that is already in the browser. The page goes back to 1 when
 * `resetKey` changes (pass the filters), and "Rows per page" is remembered per
 * table when `storageKey` is given.
 */
export function usePagination<T>(
  items: T[],
  opts: { storageKey?: string; resetKey?: string; onPageChange?: (offset: number) => void } = {},
): { rows: T[]; offset: number; bar: Omit<PaginationProps, "note" | "extra" | "noun"> } {
  const { storageKey, resetKey = "", onPageChange } = opts;
  // The saved size is read from the browser; the server (and the first render) use the default.
  const saved = useSyncExternalStore(
    subscribeToSizes,
    () => savedSize(storageKey),
    () => null,
  );
  const [chosen, setChosen] = useState<number | null>(null);
  const pageSize = chosen ?? saved ?? DEFAULT_PAGE_SIZE;
  const [paging, setPaging] = useState({ page: 1, key: resetKey });

  // New filters: back to the first page (adjusting state during render, as React recommends).
  let page = paging.page;
  if (paging.key !== resetKey) {
    page = 1;
    setPaging({ page: 1, key: resetKey });
  }

  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  page = Math.min(page, pages);
  const offset = (page - 1) * pageSize;

  return {
    rows: items.slice(offset, offset + pageSize),
    offset,
    bar: {
      page,
      pageSize,
      total: items.length,
      onPageChange: (p) => {
        const next = Math.min(Math.max(1, p), pages);
        setPaging({ page: next, key: resetKey });
        onPageChange?.((next - 1) * pageSize);
      },
      onPageSizeChange: (size) => {
        setChosen(size);
        setPaging({ page: 1, key: resetKey });
        onPageChange?.(0);
        if (storageKey)
          try {
            window.localStorage.setItem(STORAGE_PREFIX + storageKey, String(size));
          } catch {
            // Private mode or storage full: the size just isn't remembered.
          }
      },
    },
  };
}
