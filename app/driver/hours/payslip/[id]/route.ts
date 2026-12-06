/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { loadDriverHours } from "@/lib/supabase/driver-screens";
import { requireDriver } from "@/lib/supabase/driver";

/**
 * Opens one of the driver's own payslips: a signed link for a minute, with a
 * file name. The storage policy only lets a driver read their own folder.
 */
export async function GET(_req: NextRequest, ctx: RouteContext<"/driver/hours/payslip/[id]">) {
  const { id } = await ctx.params;
  const [{ supabase }, hours] = await Promise.all([requireDriver(), loadDriverHours()]);
  const slip = hours.payslips.find((p) => p.id === id);
  if (!slip) redirect("/driver/hours?gone=1");
  const ext = slip.path.slice(slip.path.lastIndexOf("."));
  const { data, error } = await supabase.storage
    .from("payslips")
    .createSignedUrl(slip.path, 60, { download: `payslip-${slip.month.slice(0, 7)}${ext}` });
  if (error || !data?.signedUrl) redirect("/driver/hours?gone=1");
  redirect(data.signedUrl);
}
