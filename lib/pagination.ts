/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** The choices in a table's "Rows per page" (shared by server and browser code). */
export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;

/** A page size from a URL or storage, when it is one of the choices. */
export function pageSizeFrom(v: unknown): number | null {
  const n = Number(v);
  return (PAGE_SIZES as readonly number[]).includes(n) ? n : null;
}
