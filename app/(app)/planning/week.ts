/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { addDays, capFirst, daysBetween, mondayOf } from "@/lib/dates";
import type { Formatters } from "@/lib/i18n/format";
import { getT } from "@/lib/i18n/server";
import type { requireUser } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** ISO week number of the week containing `iso` (weeks start on Monday). */
export function isoWeek(iso: string) {
  const thursday = addDays(mondayOf(iso), 3);
  return Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
}

/**
 * "Mon 7 – Sun 13 December 2026" / "Ma 7 – zo 13 december 2026" (month and
 * year repeated only when they change). Both languages put the day before the month.
 */
export function weekRangeLabel(monday: string, f: Formatters) {
  const sunday = addDays(monday, 6);
  const part = (iso: string) => ({
    y: iso.slice(0, 4),
    m: f.monthName(+iso.slice(5, 7) - 1),
    d: +iso.slice(8, 10),
  });
  const a = part(monday);
  const b = part(sunday);
  const mon = capFirst(f.dayShort(1));
  const sun = f.dayShort(0);
  if (a.y !== b.y) return `${mon} ${a.d} ${a.m} ${a.y} – ${sun} ${b.d} ${b.m} ${b.y}`;
  if (a.m !== b.m) return `${mon} ${a.d} ${a.m} – ${sun} ${b.d} ${b.m} ${b.y}`;
  return `${mon} ${a.d} – ${sun} ${b.d} ${b.m} ${b.y}`;
}

export type WeekNav = {
  week: string;
  prev: string | null;
  next: string | null;
};

/**
 * Picks the week (its Monday) to show from the dates in `table.column`, plus the
 * nearest earlier and later weeks that have rows. A requested week wins when it
 * has rows; otherwise "upcoming" takes the first week from this week on (else
 * the latest) and "latest" takes the most recent week. Null when the table is empty.
 */
export async function resolveWeek(
  supabase: Supabase,
  table: "roster_days" | "timesheets",
  column: "day" | "week_start",
  today: string,
  requested: string | null,
  prefer: "upcoming" | "latest",
): Promise<WeekNav | null> {
  return resolveWeekFrom(supabase, [{ table, column }], today, requested, prefer);
}

/** A table and its date column that weeks are picked from. */
export type WeekSource = { table: "roster_days" | "timesheets" | "shifts"; column: "day" | "week_start" | "work_date" };

/** resolveWeek over several tables at once: a week counts when any of them has rows in it. */
export async function resolveWeekFrom(
  supabase: Supabase,
  sources: WeekSource[],
  today: string,
  requested: string | null,
  prefer: "upcoming" | "latest",
): Promise<WeekNav | null> {
  const t = await getT("planning");
  const edgeOf = async ({ table, column }: WeekSource, opts: { gte?: string; lte?: string; lt?: string; desc?: boolean }) => {
    let q = supabase.from(table).select(column);
    if (opts.gte) q = q.gte(column, opts.gte);
    if (opts.lte) q = q.lte(column, opts.lte);
    if (opts.lt) q = q.lt(column, opts.lt);
    const { data, error } = await q.order(column, { ascending: !opts.desc }).limit(1);
    if (error) throw new Error(t.errors.loadWeeks(error.message));
    const value = (data as unknown as Record<string, string>[] | null)?.[0]?.[column];
    return value ? mondayOf(value) : null;
  };
  // The nearest week across all sources: the earliest going forward, the latest going back.
  const edge = async (opts: { gte?: string; lte?: string; lt?: string; desc?: boolean }) => {
    const found = (await Promise.all(sources.map((src) => edgeOf(src, opts)))).filter((w): w is string => w !== null).sort();
    return (opts.desc ? found.at(-1) : found[0]) ?? null;
  };

  let week: string | null = null;
  if (requested && ISO_DATE.test(requested)) {
    const candidate = mondayOf(requested);
    if (ISO_DATE.test(candidate)) week = await edge({ gte: candidate, lte: addDays(candidate, 6) });
  }
  if (!week && prefer === "upcoming") week = await edge({ gte: mondayOf(today) });
  if (!week) week = await edge({ desc: true });
  if (!week) return null;

  const [prev, next] = await Promise.all([edge({ lt: week, desc: true }), edge({ gte: addDays(week, 7) })]);
  return { week, prev, next };
}
