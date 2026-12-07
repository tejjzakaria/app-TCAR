/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { fetchAll } from "@/lib/fetch-all";
import type { requireUser } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof requireUser>>["supabase"];

/** The ids of archived drivers and vehicles. */
export type Archived = { drivers: Set<string>; vehicles: Set<string> };

/**
 * Archived drivers and vehicles, so the tables can leave out everything that
 * belongs to them (their documents, placements, charges, leave, van use). Empty
 * while the database has no archive columns yet (migration 20261208190000).
 */
export async function loadArchived(supabase: Client): Promise<Archived> {
  const read = (table: "drivers" | "vehicles") =>
    fetchAll<{ id: string }>(
      (from, to) => supabase.from(table).select("id").not("archived_at", "is", null).order("id").range(from, to),
      `archived ${table}`,
    ).catch((e: unknown) => {
      if (e instanceof Error && /archived/.test(e.message) && /column|does not exist/i.test(e.message)) return [];
      throw e;
    });
  const [drivers, vehicles] = await Promise.all([read("drivers"), read("vehicles")]);
  return { drivers: new Set(drivers.map((d) => d.id)), vehicles: new Set(vehicles.map((v) => v.id)) };
}
