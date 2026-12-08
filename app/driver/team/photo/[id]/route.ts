/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { getDriver } from "@/lib/supabase/driver";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A team driver's profile photo, for their team leader. The database only
 * gives the path for a driver of the leader's depots (voorman_team_photo), and
 * the storage policy only opens such a photo. The URL carries the file name,
 * so the phone keeps the picture until a new selfie is accepted.
 */
export async function GET(_req: Request, ctx: RouteContext<"/driver/team/photo/[id]">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return new Response(null, { status: 404 });
  const d = await getDriver();
  if (d.state !== "ok") return new Response(null, { status: 404 });
  const { data: path, error } = await d.supabase.rpc("voorman_team_photo", { driver: id });
  if (error || typeof path !== "string") return new Response(null, { status: 404 });
  const { data, error: dlError } = await d.supabase.storage.from("driver-documents").download(path);
  if (dlError || !data) return new Response(null, { status: 404 });
  return new Response(data, {
    headers: {
      "Content-Type": data.type || "image/jpeg",
      "Cache-Control": "private, max-age=604800, immutable",
    },
  });
}
