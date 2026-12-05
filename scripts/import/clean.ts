/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { createHash } from "node:crypto";
import { ExcelDate, type Cell } from "./xlsx.ts";

/**
 * Turning messy spreadsheet cells into clean values. Every helper returns null
 * for blanks, "-", "#N/A"-style leftovers and values that make no sense, so a
 * bad cell is skipped rather than imported.
 */

const JUNK = /^(-+|\.|x|n\.?v\.?t\.?|nvt|onbekend|unknown|#.*[!?]|#n\/a|0)$/i;

export function text(v: Cell): string | null {
  if (v === null || v === undefined || typeof v === "boolean") return null;
  if (v instanceof ExcelDate) return v.date;
  const s = String(v).replace(/ /g, " ").replace(/\s+/g, " ").trim();
  return s === "" || JUNK.test(s) ? null : s;
}

/** Like text(), but keeps "0" (for numbers written as text). */
export function rawText(v: Cell): string | null {
  if (v === null || v === undefined || typeof v === "boolean") return null;
  const s = String(v).replace(/ /g, " ").trim();
  return s === "" || /^#/.test(s) ? null : s;
}

export function num(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = rawText(v);
  if (!s) return null;
  const cleaned = s.replace(/[€\s]/g, "");
  // "1.234,56" (Dutch) or "1234.56"
  const n = /,\d{1,2}$/.test(cleaned) ? Number(cleaned.replace(/\./g, "").replace(",", ".")) : Number(cleaned.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function round(n: number | null, decimals = 2): number | null {
  if (n === null) return null;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

/** Dates before this are typing errors or Excel's "0" date (1900/1901). */
const MIN_YEAR = 1930;
const MAX_YEAR = 2040;

function validIso(y: number, m: number, d: number): string | null {
  if (y < 100) y += y < 50 ? 2000 : 1900;
  if (y < MIN_YEAR || y > MAX_YEAR || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null; // 31 February
  return date.toISOString().slice(0, 10);
}

/** A date as "YYYY-MM-DD". Reads Excel dates, serial numbers, "25-11-2026", "2026-11-25" and "25/11/2026". */
export function date(v: Cell): string | null {
  if (v instanceof ExcelDate) {
    const d = v.date;
    return d && Number(d.slice(0, 4)) >= MIN_YEAR && Number(d.slice(0, 4)) <= MAX_YEAR ? d : null;
  }
  if (typeof v === "number") return v > 10000 && v < 60000 ? date(new ExcelDate(v)) : null;
  const s = rawText(v);
  if (!s) return null;
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return validIso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s);
  if (m) return validIso(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{2})(\d{2})(\d{4})$/.exec(s); // 16102023
  if (m) return validIso(Number(m[3]), Number(m[2]), Number(m[1]));
  return null;
}

/** Minutes after midnight, from an Excel time, "06:30", "06:30:00" or a fraction of a day. */
export function minutes(v: Cell): number | null {
  if (v instanceof ExcelDate) return v.minutes;
  if (typeof v === "number") return v >= 0 && v < 1 ? Math.round(v * 1440) % 1440 : null;
  const s = rawText(v);
  if (!s) return null;
  const m = /(\d{1,2}):(\d{2})(?::\d{2})?/.exec(s);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

/** A duration in minutes, from "00:45", an Excel time, or a plain number of minutes. */
export function duration(v: Cell, plainNumberIs: "minutes" | "hours" = "minutes"): number | null {
  if (v instanceof ExcelDate) return Math.round(v.serial * 1440);
  if (typeof v === "number") {
    if (v > 0 && v < 1 && plainNumberIs === "minutes") return Math.round(v * 1440); // a time typed as a fraction
    return Math.round(plainNumberIs === "hours" ? v * 60 : v);
  }
  return minutes(v);
}

/** "2026-11-25" + 390 minutes → "2026-11-25T06:30:00+01:00" style timestamp in Amsterdam time. */
export function amsterdam(day: string, mins: number): string {
  const offset = amsterdamOffset(day);
  const h = String(Math.floor(mins / 60)).padStart(2, "0");
  const m = String(mins % 60).padStart(2, "0");
  return `${day}T${h}:${m}:00${offset}`;
}

/** +01:00 in winter, +02:00 between the last Sundays of March and October. */
function amsterdamOffset(day: string): string {
  const [y, mo, d] = day.split("-").map(Number);
  const lastSunday = (month: number) => {
    const last = new Date(Date.UTC(y, month, 0));
    return last.getUTCDate() - last.getUTCDay();
  };
  const summer = (mo > 3 && mo < 10) || (mo === 3 && d >= lastSunday(3)) || (mo === 10 && d < lastSunday(10));
  return summer ? "+02:00" : "+01:00";
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

export function firstOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

export function yesNo(v: Cell): boolean | null {
  if (typeof v === "boolean") return v;
  const s = text(v)?.toLowerCase();
  if (!s) return null;
  if (/^(ja|j|yes|y|true|1)\b/.test(s)) return true;
  if (/^(nee|n|no|false)\b/.test(s)) return false;
  return null;
}

export function email(v: Cell): string | null {
  const s = text(v)?.toLowerCase().replace(/\s/g, "");
  if (!s) return null;
  const m = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/.exec(s);
  return m ? m[0] : null;
}

/** Dutch mobile numbers as +31612345678; foreign numbers kept with their country code. */
export function phone(v: Cell): string | null {
  const raw = typeof v === "number" ? String(Math.round(v)) : rawText(v);
  if (!raw) return null;
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("00")) d = `+${d.slice(2)}`;
  if (/^0\d{9}$/.test(d)) d = `+31${d.slice(1)}`;
  else if (/^6\d{8}$/.test(d)) d = `+31${d}`;
  else if (/^31\d{9}$/.test(d)) d = `+${d}`;
  return /^\+\d{9,15}$/.test(d) ? d : null;
}

/** "VDB-14-R", "vdb14r" → "VDB14R". */
export function plate(v: Cell): string | null {
  const s = text(v)
    ?.toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return s && s.length >= 4 && s.length <= 8 && /\d/.test(s) && /[A-Z]/.test(s) ? s : null;
}

/** Digits only, e.g. for ADP and timesheet numbers. "v123456" → "123456". */
export function digits(v: Cell): string | null {
  const raw = typeof v === "number" ? String(Math.round(v)) : rawText(v);
  if (!raw) return null;
  const d = raw.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return d.length > 0 && d !== "0" ? d : null;
}

/** BSN: 9 digits passing the "elfproef". Returns null for anything else. */
export function bsn(v: Cell): string | null {
  const raw = typeof v === "number" ? String(Math.round(v)) : rawText(v);
  if (!raw) return null;
  const d = raw.replace(/\D/g, "").padStart(9, "0");
  if (d.length !== 9) return null;
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += Number(d[i]) * (9 - i);
  sum -= Number(d[8]);
  return sum % 11 === 0 && sum !== 0 ? d : null;
}

/** IBAN with a valid checksum, upper-case without spaces. Takes the first one when a cell holds two. */
export function iban(v: Cell): string | null {
  const s = text(v)?.toUpperCase().replace(/[\s.]/g, "");
  if (!s) return null;
  const m = /[A-Z]{2}\d{2}[A-Z0-9]{10,30}/.exec(s);
  if (!m) return null;
  const candidate = m[0].slice(0, m[0].startsWith("NL") ? 18 : 34);
  const moved = candidate.slice(4) + candidate.slice(0, 4);
  const numeric = moved.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rem = 0;
  for (const ch of numeric) rem = (rem * 10 + Number(ch)) % 97;
  return rem === 1 ? candidate : null;
}

/** Lower-case, no accents, no "zz" archive prefix, no "226-" timesheet prefix, single spaces. */
export function normName(v: string): string {
  return v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^\s*\d+\s*[-.]\s*/, "")
    .replace(/^\s*z{2,}\s*/, "")
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Jan de Vries" → Jan de Vries; "JAN DE VRIES" → Jan De Vries; keeps short particles lower-case. */
export function displayName(v: string): string {
  const s = v
    .replace(/^\s*z{2,}\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
  return s
    .toLowerCase()
    .split(" ")
    .map((w, i) =>
      i > 0 && /^(van|de|der|den|het|ter|ten|el|al|la|le|du|da|dos|di)$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1),
    )
    .join(" ");
}

/**
 * A stable id per imported row, so running the import again updates the same
 * rows instead of adding copies. Formatted as a UUID (version 8, custom).
 */
export function stableId(...parts: (string | number)[]): string {
  const h = createHash("sha256")
    .update(`team-cargo-import:${parts.join(":")}`)
    .digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${((parseInt(h.slice(16, 18), 16) & 0x3f) | 0x80).toString(16)}${h.slice(18, 20)}-${h.slice(20, 32)}`;
}
