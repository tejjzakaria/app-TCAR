/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { deleteRows } from "@/lib/tables/server";

/**
 * Commits deletes still waiting out their Undo time when the tab is closed or
 * reloaded (sent with fetch keepalive, which a server action cannot use).
 * Only accepts JSON from the portal's own pages.
 */
export async function POST(request: Request) {
  const t = await getT("table");
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return Response.json({ ok: false, error: t.wrongOrigin }, { status: 403 });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ ok: false }, { status: 415 });

  const body: unknown = await request.json().catch(() => null);
  const jobs = Array.isArray(body) ? body.slice(0, 20) : [];
  const { supabase, user } = await requireUser();
  const results = [];
  for (const job of jobs) {
    const { table, ids } = (job ?? {}) as { table?: unknown; ids?: unknown };
    results.push(typeof table === "string" ? await deleteRows(supabase, user, table, ids) : { ok: false, error: t.invalidRequest });
  }
  return Response.json({ ok: true, results });
}
