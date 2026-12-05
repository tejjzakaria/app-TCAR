/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import {
  dayName,
  dayShort,
  eur,
  fmtDate,
  fmtDayMonth,
  fmtLongDate,
  fmtMonthYear,
  fmtWeekdayDay,
  monthName,
  monthShort,
  num,
  timeAgo,
  weekday,
} from "@/lib/dates";
import { monthLabel } from "@/lib/months";
import type { Locale } from "./locale";

/**
 * The date helpers of lib/dates.ts bound to one language, so call sites read
 * `f.date(iso)`. Get them with getFormat() (server) or useFormat() (client).
 */
export function formatters(locale: Locale) {
  return {
    locale,
    /** "10 Dec 2026" / "10 dec 2026" */
    date: (iso: string) => fmtDate(iso, locale),
    /** "10 Dec" / "10 dec" */
    dayMonth: (iso: string) => fmtDayMonth(iso, locale),
    /** "Mar 2024" / "mrt 2024" */
    monthYear: (iso: string) => fmtMonthYear(iso, locale),
    /** "Thu" / "do" */
    weekday: (iso: string) => weekday(iso, locale),
    /** "Sat 5 Dec" / "za 5 dec" */
    weekdayDay: (iso: string) => fmtWeekdayDay(iso, locale),
    /** "Friday 4 December 2026" / "vrijdag 4 december 2026" */
    longDate: (iso: string) => fmtLongDate(iso, locale),
    /** "2026-11" → "November 2026" */
    month: (ym: string) => monthLabel(ym, locale),
    /** Month 0–11 → "December" / "december" */
    monthName: (m: number) => monthName(m, locale),
    /** Month 0–11 → "Dec" / "dec" */
    monthShort: (m: number) => monthShort(m, locale),
    /** Day 0 (Sunday)–6 → "Thursday" / "donderdag" */
    dayName: (d: number) => dayName(d, locale),
    /** Day 0 (Sunday)–6 → "Thu" / "do" */
    dayShort: (d: number) => dayShort(d, locale),
    /** "2 hours ago" / "2 uur geleden" */
    ago: (ts: string, now?: Date) => timeAgo(ts, locale, now),
    /** "1.234,5" (Dutch notation in both languages) */
    num,
    /** "€ 1.234" (Dutch notation in both languages) */
    eur,
  };
}

export type Formatters = ReturnType<typeof formatters>;
