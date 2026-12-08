/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { getDriver } from "@/lib/supabase/driver";
import { loadDriverPhoto } from "@/lib/supabase/driver-fines";

/**
 * The signed-in driver's profile photo (the selfie the office accepted). The
 * URL carries the file name, so the phone keeps the picture until a new selfie
 * is accepted. The storage policy only lets a driver read their own folder.
 */
export async function GET() {
  const d = await getDriver();
  const path = d.state === "ok" ? await loadDriverPhoto() : null;
  if (d.state !== "ok" || !path) return new Response(null, { status: 404 });
  const { data, error } = await d.supabase.storage.from("driver-documents").download(path);
  if (error || !data) return new Response(null, { status: 404 });
  return new Response(data, {
    headers: {
      "Content-Type": data.type || "image/jpeg",
      "Cache-Control": "private, max-age=604800, immutable",
    },
  });
}
