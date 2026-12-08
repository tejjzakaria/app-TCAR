/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A driver's profile photo: the selfie the office accepted. Everyone who can
 * see Drivers may open it (storage policy "Drivers: open profile photos"). The
 * URL carries the file name, so browsers keep it until a new selfie is accepted.
 */
export async function GET(_req: NextRequest, ctx: RouteContext<"/drivers/[id]/photo">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return new Response(null, { status: 404 });
  const { supabase } = await requireUser();
  const { data: doc } = await supabase
    .from("driver_documents")
    .select("file_path")
    .eq("driver_id", id)
    .eq("doc_type", "Selfie")
    .eq("uploaded", true)
    .not("file_path", "is", null)
    .limit(1)
    .maybeSingle();
  const path = (doc as { file_path: string } | null)?.file_path;
  if (!path) return new Response(null, { status: 404 });
  const { data, error } = await supabase.storage.from("driver-documents").download(path);
  if (error || !data) return new Response(null, { status: 404 });
  return new Response(data, {
    headers: { "Content-Type": data.type || "image/jpeg", "Cache-Control": "private, max-age=604800, immutable" },
  });
}
