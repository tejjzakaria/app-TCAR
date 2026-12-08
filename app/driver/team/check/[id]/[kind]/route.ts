/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { getDriver } from "@/lib/supabase/driver";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KIND = /^[a-z_]{2,20}$/;

/**
 * One photo of a van check, for the team leader of the shift's depot. The
 * database only gives the path for a check at the leader's depots
 * (voorman_check_photo), and the storage policy only opens such a photo.
 * A check's photos never change once taken, so the phone may keep them.
 */
export async function GET(_req: Request, ctx: RouteContext<"/driver/team/check/[id]/[kind]">) {
  const { id, kind } = await ctx.params;
  if (!UUID.test(id) || !KIND.test(kind)) return new Response(null, { status: 404 });
  const d = await getDriver();
  if (d.state !== "ok") return new Response(null, { status: 404 });
  const { data: path, error } = await d.supabase.rpc("voorman_check_photo", { check_id: id, kind });
  if (error || typeof path !== "string") return new Response(null, { status: 404 });
  const { data, error: dlError } = await d.supabase.storage.from("van-checks").download(path);
  if (dlError || !data) return new Response(null, { status: 404 });
  return new Response(data, {
    headers: {
      "Content-Type": data.type || "image/jpeg",
      "Cache-Control": "private, max-age=604800, immutable",
    },
  });
}
