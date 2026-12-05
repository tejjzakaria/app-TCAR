/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";

/** Supabase returns at most 1,000 rows per request. */
const PAGE = 1000;

type Page = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;

/**
 * Reads every row of a query, a page at a time. `page` builds the query for
 * one range; give it a stable order so pages don't overlap.
 *
 *   await fetchAll((from, to) => supabase.from("vehicles").select("id").order("id").range(from, to), "vehicles")
 */
export async function fetchAll<T>(page: (from: number, to: number) => Page, what: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(`Could not load ${what}: ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return out;
  }
}

type CountedPage = PromiseLike<{ data: unknown[] | null; error: { message: string } | null; count: number | null }>;

/**
 * Like fetchAll, but reads the first page with an exact count and then the
 * rest at once, for tables of many thousands of rows. Ask for the count in
 * the select and give a stable order:
 *
 *   await fetchAllParallel((from, to) => supabase.from("shifts").select("id", { count: "exact" }).order("id").range(from, to), "shifts")
 */
export async function fetchAllParallel<T>(page: (from: number, to: number) => CountedPage, what: string): Promise<T[]> {
  const first = await page(0, PAGE - 1);
  if (first.error) throw new Error(`Could not load ${what}: ${first.error.message}`);
  const out = (first.data ?? []) as T[];
  const total = first.count ?? out.length;
  if (out.length >= total || out.length < PAGE) return out;
  const starts = Array.from({ length: Math.ceil(total / PAGE) - 1 }, (_, i) => (i + 1) * PAGE);
  const pages = await Promise.all(starts.map((from) => page(from, from + PAGE - 1)));
  for (const p of pages) {
    if (p.error) throw new Error(`Could not load ${what}: ${p.error.message}`);
    out.push(...((p.data ?? []) as T[]));
  }
  return out;
}
