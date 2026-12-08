/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Locale } from "@/lib/i18n/locale";

// Date and number helpers for data loaders and views. Dates from the database
// are ISO strings ("2026-12-10"); all maths is done on UTC midnights so results
// don't depend on the server's time zone. "Today" is the calendar day in
// Amsterdam. Formatting is hand-rolled so it is identical on server and client.
// Words follow the language; numbers and money use Dutch notation in both
// ("1.234,5", "€ 1.234,56").

const MONTHS: Record<Locale, readonly string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  nl: ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"],
};
const MONTHS_SHORT: Record<Locale, readonly string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  nl: ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"],
};
/** Sunday first, like Date#getUTCDay. */
const DAYS: Record<Locale, readonly string[]> = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  nl: ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"],
};
const DAYS_SHORT: Record<Locale, readonly string[]> = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  nl: ["zo", "ma", "di", "wo", "do", "vr", "za"],
};
const MS_DAY = 86_400_000;

/** "november" → "November". Dutch writes month and day names in lower case, except at the start. */
export const capFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Today's date in Amsterdam as "YYYY-MM-DD". Call only in request-time code (after cookies()). */
export function todayIso(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const toUtc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Whole days from `a` to `b` (positive when b is later). */
export const daysBetween = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / MS_DAY);
export const addDays = (iso: string, n: number) => fromUtc(toUtc(iso) + n * MS_DAY);
/** Monday of the week containing `iso`. */
export const mondayOf = (iso: string) => addDays(iso, -((new Date(toUtc(iso)).getUTCDay() + 6) % 7));

/** ISO week number of the week containing `iso` (weeks start on Monday). */
export function isoWeek(iso: string) {
  const thursday = addDays(mondayOf(iso), 3);
  return Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
}
/** 0 = Sunday … 6 = Saturday. */
export const dayOfWeek = (iso: string) => new Date(toUtc(iso)).getUTCDay();

// ── Names ───────────────────────────────────────────────────────────────────

/** Month 0–11: "December" / "december". */
export const monthName = (m: number, locale: Locale) => MONTHS[locale][m];
/** Month 0–11: "Dec" / "dec". */
export const monthShort = (m: number, locale: Locale) => MONTHS_SHORT[locale][m];
/** Day 0 (Sunday)–6: "Thursday" / "donderdag". */
export const dayName = (d: number, locale: Locale) => DAYS[locale][d];
/** Day 0 (Sunday)–6: "Thu" / "do". */
export const dayShort = (d: number, locale: Locale) => DAYS_SHORT[locale][d];

// ── Dates ───────────────────────────────────────────────────────────────────

/** "10 Dec 2026" / "10 dec 2026" */
export const fmtDate = (iso: string, locale: Locale) => `${+iso.slice(8, 10)} ${monthShort(+iso.slice(5, 7) - 1, locale)} ${iso.slice(0, 4)}`;
/** "10 Dec" / "10 dec" */
export const fmtDayMonth = (iso: string, locale: Locale) => `${+iso.slice(8, 10)} ${monthShort(+iso.slice(5, 7) - 1, locale)}`;
/** "Mar 2024" / "mrt 2024" */
export const fmtMonthYear = (iso: string, locale: Locale) => `${monthShort(+iso.slice(5, 7) - 1, locale)} ${iso.slice(0, 4)}`;
/** "Thu" / "do" */
export const weekday = (iso: string, locale: Locale) => dayShort(dayOfWeek(iso), locale);
/** "Sat 5 Dec" / "za 5 dec" */
export const fmtWeekdayDay = (iso: string, locale: Locale) => `${weekday(iso, locale)} ${fmtDayMonth(iso, locale)}`;
/** "Friday 4 December 2026" / "vrijdag 4 december 2026" */
export const fmtLongDate = (iso: string, locale: Locale) =>
  `${dayName(dayOfWeek(iso), locale)} ${+iso.slice(8, 10)} ${monthName(+iso.slice(5, 7) - 1, locale)} ${iso.slice(0, 4)}`;

/** "2 hours ago", "Yesterday", "3 days ago", "2 weeks ago" for a timestamp. */
export function timeAgo(ts: string, locale: Locale, now = new Date()): string {
  const nl = locale === "nl";
  const mins = Math.max(0, Math.round((now.getTime() - new Date(ts).getTime()) / 60_000));
  if (mins < 1) return nl ? "Nu" : "Now";
  if (mins < 60) return nl ? `${mins} min geleden` : `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return nl ? `${hours} uur geleden` : `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return nl ? "Gisteren" : "Yesterday";
  if (days < 14) return nl ? `${days} dagen geleden` : `${days} days ago`;
  const weeks = Math.floor(days / 7);
  return nl ? `${weeks} weken geleden` : `${weeks} weeks ago`;
}

/** Initials from the capitalised words of a name ("Daan de Vries" → "DV"). */
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((w) => w && w[0] === w[0].toUpperCase())
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
}

// ── Numbers (Dutch notation in both languages) ──────────────────────────────

const group = (int: string) => int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/**
 * "1.234" or "1.234,5": dot thousands, comma decimals. Up to `maxDigits`
 * decimals, trailing zeros dropped (or exactly `minDigits` when given).
 */
export function num(v: number, maxDigits = 0, minDigits = 0): string {
  if (!Number.isFinite(v)) return "—";
  const fixed = Math.abs(v).toFixed(maxDigits);
  let [int, frac = ""] = fixed.split(".");
  while (frac.length > minDigits && frac.endsWith("0")) frac = frac.slice(0, -1);
  const neg = v < 0 && /[1-9]/.test(fixed);
  if (int === "") int = "0";
  return (neg ? "−" : "") + group(int) + (frac ? "," + frac : "");
}

/** "€ 214.880" (no decimals) or "€ 1,55" with decimals; "−€ 20". */
export function eur(v: number, decimals = 0) {
  const [int, frac] = Math.abs(v).toFixed(decimals).split(".");
  const neg = v < 0 && /[1-9]/.test(int + (frac ?? ""));
  return (neg ? "−€ " : "€ ") + group(int) + (frac ? "," + frac : "");
}

/**
 * Reads a number the way people type it here: "12,5", "12.5", "1.234,50"
 * and "1,234.50" all work. Null when it is not a number.
 */
export function parseNum(raw: string): number | null {
  let s = raw.trim().replace(/[\s €]/g, "").replace(/^−/, "-");
  if (!s) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    // Whichever comes last is the decimal mark; the other groups thousands.
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma > -1) {
    s = s.replace(",", ".");
  }
  if (!/^-?\d*\.?\d+$/.test(s) && !/^-?\d+\.?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
