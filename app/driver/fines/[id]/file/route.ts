/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireDriver } from "@/lib/supabase/driver";
import { loadDriverFines } from "@/lib/supabase/driver-fines";

const TYPES: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png" };

/**
 * The PDF (or photo) of one of the driver's own fines. Plain: a signed link
 * for a minute, opened in the phone's viewer. With ?raw=1: the file itself,
 * for the preview in the app. Either way only a fine of the signed-in driver
 * (driver_fines() is theirs only), and the storage policy only lets a driver
 * read the files of their own fines.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/driver/fines/[id]/file">) {
  const { id } = await ctx.params;
  const raw = req.nextUrl.searchParams.get("raw") === "1";
  const [{ supabase }, fines] = await Promise.all([requireDriver(), loadDriverFines()]);
  const fine = fines?.find((f) => f.id === id);
  if (!fine?.filePath) {
    if (raw) return new Response(null, { status: 404 });
    redirect("/driver/fines?gone=1");
  }

  if (raw) {
    const { data, error } = await supabase.storage.from("driver-documents").download(fine.filePath);
    if (error || !data) return new Response(null, { status: 404 });
    const ext = fine.filePath.slice(fine.filePath.lastIndexOf(".") + 1).toLowerCase();
    return new Response(data, {
      headers: {
        "Content-Type": TYPES[ext] ?? "application/octet-stream",
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const { data, error } = await supabase.storage.from("driver-documents").createSignedUrl(fine.filePath, 60);
  if (error || !data?.signedUrl) redirect("/driver/fines?gone=1");
  redirect(data.signedUrl);
}
