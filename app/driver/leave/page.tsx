/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { getT } from "@/lib/i18n/server";
import { requireDriver } from "@/lib/supabase/driver";
import { loadDriverLeave } from "@/lib/supabase/driver-screens";
import { DriverSkeleton } from "../_ui/skeleton";
import { LeaveFlow } from "./leave-flow";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).leave.pageTitle };
}

/** Leave: hours left, a new request, and the requests so far. */
export default function DriverLeavePage() {
  return (
    <Suspense fallback={<DriverSkeleton cards={[44, 90, 300, 160]} bare />}>
      <Leave />
    </Suspense>
  );
}

async function Leave() {
  const [{ me }, leave] = await Promise.all([requireDriver(), loadDriverLeave()]);
  return <LeaveFlow today={me.today} leave={leave} />;
}
