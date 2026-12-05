/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { capFirst, monthName } from "@/lib/dates";
import type { Locale } from "@/lib/i18n/locale";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** "2026-11" → "November 2026" (also in Dutch: it stands on its own, as a label). */
export const monthLabel = (ym: string, locale: Locale) => `${capFirst(monthName(+ym.slice(5, 7) - 1, locale))} ${ym.slice(0, 4)}`;

/** A valid "YYYY-MM" from a URL value, or null. */
export function parseMonth(v: string | string[] | undefined): string | null {
  const s = Array.isArray(v) ? v[0] : v;
  return s && MONTH.test(s) ? s : null;
}

/** The first and last day of a month, as ISO dates. */
export function monthBounds(ym: string): { first: string; last: string } {
  const y = +ym.slice(0, 4);
  const m = +ym.slice(5, 7);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { first: `${ym}-01`, last: `${ym}-${String(days).padStart(2, "0")}` };
}

/** Every month from `first` to `last` ("YYYY-MM"), newest first. */
export function monthsBetween(first: string, last: string): string[] {
  const out: string[] = [];
  let y = +last.slice(0, 4);
  let m = +last.slice(5, 7);
  const stop = first.slice(0, 7);
  for (let i = 0; i < 600; i++) {
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    out.push(ym);
    if (ym <= stop) break;
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}
