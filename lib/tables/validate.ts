/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { eur, num, parseNum } from "@/lib/dates";
import type { FieldDef, FieldValue, TableTexts } from "./types";

export type Parsed = { ok: true; value: FieldValue } | { ok: false; error: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Turns what was typed or picked into the value to store, or says what is
 * wrong (in the language of `t`). Used on screen (before saving) and again
 * on the server.
 */
export function parseField(def: FieldDef, raw: unknown, t: TableTexts): Parsed {
  const empty = raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "");
  if (empty) return def.required ? { ok: false, error: t.empty(def.label) } : { ok: true, value: null };

  switch (def.kind) {
    case "bool":
      if (typeof raw === "boolean") return { ok: true, value: raw };
      if (raw === "true" || raw === "false") return { ok: true, value: raw === "true" };
      return { ok: false, error: t.chooseYesNo(def.label) };

    case "number":
    case "money": {
      // "12,5", "12.5" and "1.234,50" all work.
      const n = typeof raw === "number" ? raw : parseNum(String(raw));
      if (n === null || !Number.isFinite(n)) return { ok: false, error: t.notNumber(def.label) };
      if (def.int && !Number.isInteger(n)) return { ok: false, error: t.notWhole(def.label) };
      // Four-digit limits without a group mark, so a year reads "1980".
      const show = (v: number) =>
        def.kind === "money" ? eur(v, Number.isInteger(v) ? 0 : 2) : Math.abs(v) < 10_000 ? num(v, 2).replace(".", "") : num(v, 2);
      if (def.min !== undefined && n < def.min) return { ok: false, error: t.atLeast(def.label, show(def.min)) };
      if (def.max !== undefined && n > def.max) return { ok: false, error: t.atMost(def.label, show(def.max)) };
      return { ok: true, value: def.kind === "money" ? Math.round(n * 100) / 100 : n };
    }

    case "date": {
      const s = String(raw);
      const d = new Date(`${s}T00:00:00Z`);
      if (!ISO.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
        return { ok: false, error: t.badDate(def.label) };
      }
      return { ok: true, value: s };
    }

    case "select": {
      const s = String(raw);
      if (!def.options?.includes(s)) return { ok: false, error: t.chooseOption(def.label) };
      return { ok: true, value: s };
    }

    case "text":
    case "textarea": {
      let s = String(raw).trim();
      if (def.kind === "text") s = s.replace(/\s+/g, " ");
      if (def.upper) s = s.toUpperCase().replace(/[\s-]/g, "");
      if (def.lower) s = s.toLowerCase();
      const max = def.max ?? (def.kind === "textarea" ? 2000 : 200);
      if (s.length > max) return { ok: false, error: t.tooLong(def.label, max) };
      if (def.pattern && !new RegExp(def.pattern.re).test(s)) return { ok: false, error: t.patterns[def.pattern.message] };
      return { ok: true, value: s };
    }
  }
}

/** A stored value as the text an editor starts with (numbers with a decimal comma, no grouping). */
export function editText(def: FieldDef, value: FieldValue | undefined): string {
  if (value === null || value === undefined) return "";
  if (def.kind === "money" && typeof value === "number") return value.toFixed(2).replace(".", ",");
  if (def.kind === "number" && typeof value === "number") return String(value).replace(".", ",");
  return String(value);
}
