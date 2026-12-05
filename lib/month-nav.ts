/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { getT } from "@/lib/i18n/server";
import { monthsBetween } from "@/lib/months";
import type { requireUser } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];

/**
 * The months a table has rows in (from its first to its last date, newest
 * first) and the month to show: the requested one when it is in range, else
 * the latest (with `defaultWhereSet` filled in, when given). Null when the table is empty or not readable.
 */
export async function resolveMonth(
  supabase: Supabase,
  table: "partner_work" | "bank_transactions",
  column: "work_date" | "booked_on",
  requested: string | null,
  /** Default to the latest month where this column has a value (e.g. "amount"). */
  defaultWhereSet?: string,
): Promise<{ month: string; months: string[] } | null> {
  const edge = async (ascending: boolean, notNull?: string) => {
    let q = supabase.from(table).select(column);
    if (notNull) q = q.not(notNull, "is", null);
    const { data, error } = await q.order(column, { ascending }).limit(1);
    if (error) throw new Error((await getT(table === "partner_work" ? "partnerWork" : "bank")).couldNotLoadMonths(error.message));
    return ((data as unknown as Record<string, string>[] | null)?.[0]?.[column] ?? null) as string | null;
  };
  const [first, last, lastSet] = await Promise.all([edge(true), edge(false), defaultWhereSet ? edge(false, defaultWhereSet) : null]);
  if (!first || !last) return null;
  const months = monthsBetween(first, last);
  const fallback = lastSet ? lastSet.slice(0, 7) : months[0];
  return { month: requested && months.includes(requested) ? requested : fallback, months };
}
