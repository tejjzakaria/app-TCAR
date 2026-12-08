/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { NextRequest } from "next/server";
import { requireAccess } from "@/lib/supabase/server";
import { loadPlanning } from "../data";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * One week of the Planning board as JSON (`?w=YYYY-MM-DD`, any day of the
 * week). The board loads the weeks around the one shown with it, so the week
 * arrows answer at once. A GET, so several weeks load side by side without
 * waiting on each other or on what is being saved.
 */
export async function GET(req: NextRequest) {
  const w = req.nextUrl.searchParams.get("w");
  if (!w || !ISO_DATE.test(w)) return Response.json({ error: "week" }, { status: 400 });
  const { allowed } = await requireAccess("planning");
  if (!allowed) return Response.json({ error: "access" }, { status: 403 });
  try {
    const data = await loadPlanning(w, null);
    return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "load" }, { status: 500 });
  }
}
