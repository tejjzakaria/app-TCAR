/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Locale } from "@/lib/i18n/locale";

/**
 * Selected rows as a CSV file for Excel. Dutch Excel reads ";" between values
 * and a decimal comma; English Excel reads "," and a decimal point. A byte
 * order mark tells Excel the file is UTF-8 (names with ë, ç, …).
 */

export type CsvValue = string | number | boolean | null | undefined;
export type CsvColumn<T> = { label: string; value: (row: T) => CsvValue };

/** The CSV text: a header line, then one line per row. */
export function toCsv<T>(columns: CsvColumn<T>[], rows: T[], locale: Locale, words: { yes: string; no: string }): string {
  const sep = locale === "nl" ? ";" : ",";
  const cell = (v: CsvValue): string => {
    const s =
      v === null || v === undefined
        ? ""
        : typeof v === "boolean"
          ? v
            ? words.yes
            : words.no
          : typeof v === "number"
            ? locale === "nl"
              ? String(v).replace(".", ",")
              : String(v)
            : v;
    // Quote values with separators, quotes or line breaks; a leading = + - @ would run as a formula in Excel.
    const safe = /^[=+\-@\t\r]/.test(s) && typeof v === "string" ? `'${s}` : s;
    return safe.includes(sep) || /["\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [columns.map((c) => cell(c.label)), ...rows.map((r) => columns.map((c) => cell(c.value(r))))];
  return lines.map((l) => l.join(sep)).join("\r\n");
}

/** Downloads text as a file in the browser. */
export function downloadCsv(name: string, csv: string) {
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name.endsWith(".csv") ? name : `${name}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "vehicles-2026-12-07" style file name: a slug of the words plus today's date. */
export function csvName(words: string): string {
  const slug =
    words
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "export";
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${slug}-${day}.csv`;
}
