/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireDriver } from "@/lib/supabase/driver";
import { loadDriverFines } from "@/lib/supabase/driver-fines";

/**
 * Opens the PDF (or photo) of one of the driver's own fines: a signed link for
 * a minute. The storage policy only lets a driver read the files of their own fines.
 */
export async function GET(_req: NextRequest, ctx: RouteContext<"/driver/fines/[id]/file">) {
  const { id } = await ctx.params;
  const [{ supabase }, fines] = await Promise.all([requireDriver(), loadDriverFines()]);
  const fine = fines?.find((f) => f.id === id);
  if (!fine?.filePath) redirect("/driver/fines?gone=1");
  // Opened in the phone's viewer rather than downloaded.
  const { data, error } = await supabase.storage.from("driver-documents").createSignedUrl(fine.filePath, 60);
  if (error || !data?.signedUrl) redirect("/driver/fines?gone=1");
  redirect(data.signedUrl);
}
