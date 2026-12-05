/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { FieldDef, FieldValue } from "./types";

export type Parsed = { ok: true; value: FieldValue } | { ok: false; error: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Turns what was typed or picked into the value to store, or says what is
 * wrong. Used on screen (before saving) and again on the server.
 */
export function parseField(def: FieldDef, raw: unknown): Parsed {
  const empty = raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "");
  if (empty) return def.required ? { ok: false, error: `${def.label} cannot be empty.` } : { ok: true, value: null };

  switch (def.kind) {
    case "bool":
      if (typeof raw === "boolean") return { ok: true, value: raw };
      if (raw === "true" || raw === "false") return { ok: true, value: raw === "true" };
      return { ok: false, error: `${def.label}: choose yes or no.` };

    case "number":
    case "money": {
      const text = String(raw).trim().replace(/[€\s]/g, "").replace(",", ".");
      const n = Number(text);
      if (!text || !Number.isFinite(n)) return { ok: false, error: `${def.label} must be a number.` };
      if (def.int && !Number.isInteger(n)) return { ok: false, error: `${def.label} must be a whole number.` };
      if (def.min !== undefined && n < def.min) return { ok: false, error: `${def.label} must be at least ${def.min}.` };
      if (def.max !== undefined && n > def.max) return { ok: false, error: `${def.label} must be at most ${def.max}.` };
      return { ok: true, value: def.kind === "money" ? Math.round(n * 100) / 100 : n };
    }

    case "date": {
      const s = String(raw);
      const d = new Date(`${s}T00:00:00Z`);
      if (!ISO.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
        return { ok: false, error: `${def.label} is not a valid date.` };
      }
      return { ok: true, value: s };
    }

    case "select": {
      const s = String(raw);
      if (!def.options?.includes(s)) return { ok: false, error: `${def.label}: choose one of the options.` };
      return { ok: true, value: s };
    }

    case "text":
    case "textarea": {
      let s = String(raw).trim();
      if (def.kind === "text") s = s.replace(/\s+/g, " ");
      if (def.upper) s = s.toUpperCase().replace(/[\s-]/g, "");
      if (def.lower) s = s.toLowerCase();
      const max = def.max ?? (def.kind === "textarea" ? 2000 : 200);
      if (s.length > max) return { ok: false, error: `${def.label} can be at most ${max} characters.` };
      if (def.pattern && !new RegExp(def.pattern.re).test(s)) return { ok: false, error: def.pattern.message };
      return { ok: true, value: s };
    }
  }
}

/** A stored value as the text an editor starts with. */
export function editText(def: FieldDef, value: FieldValue | undefined): string {
  if (value === null || value === undefined) return "";
  if (def.kind === "money" && typeof value === "number") return value.toFixed(2);
  return String(value);
}
