/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { getT } from "@/lib/i18n/server";
import { requireDriver } from "@/lib/supabase/driver";
import { loadDriverSick } from "@/lib/supabase/driver-screens";
import { DriverSkeleton } from "../_ui/skeleton";
import { SickFlow } from "./sick-flow";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).sick.pageTitle };
}

/** Call in sick: the day, when they expect to be back, a note, and whether to call back. */
export default function DriverSickPage() {
  return (
    <Suspense fallback={<DriverSkeleton cards={[44, 120, 120, 200]} bare />}>
      <Sick />
    </Suspense>
  );
}

async function Sick() {
  const [{ me }, report] = await Promise.all([requireDriver(), loadDriverSick()]);
  return <SickFlow today={me.today} firstName={me.firstName} officePhone={me.office?.phone ?? null} sickBefore={me.office?.sickBefore ?? "06:00"} report={report} />;
}
