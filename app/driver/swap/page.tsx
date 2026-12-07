/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { mondayOf } from "@/lib/dates";
import { swapOpen } from "@/lib/driver-requests";
import { getT } from "@/lib/i18n/server";
import { loadDriverWeek, requireDriver } from "@/lib/supabase/driver";
import { loadDriverSwaps, loadSwapColleagues } from "@/lib/supabase/driver-screens";
import { DriverSkeleton } from "../_ui/skeleton";
import { SwapFlow } from "./swap-flow";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).swap.pageTitle };
}

/** Swap: offer one shift to a free colleague, or follow the offer already made. */
export default function DriverSwapPage({ searchParams }: PageProps<"/driver/swap">) {
  return (
    <Suspense fallback={<DriverSkeleton cards={[44, 110, 320]} bare />}>
      <Swap searchParams={searchParams} />
    </Suspense>
  );
}

async function Swap({ searchParams }: Pick<PageProps<"/driver/swap">, "searchParams">) {
  const [{ me }, sp] = await Promise.all([requireDriver(), searchParams]);
  const id = typeof sp.shift === "string" && UUID.test(sp.shift) ? sp.shift : null;
  const day = typeof sp.day === "string" && ISO_DATE.test(sp.day) ? sp.day : me.today;
  const [week, swaps] = await Promise.all([loadDriverWeek(mondayOf(day)), loadDriverSwaps()]);
  const shift = (id && week.shifts.find((s) => s.id === id)) || null;
  const swap = (shift && swaps.find((w) => w.mine && w.shift.id === shift.id && swapOpen(w))) || null;
  const open = !!shift && !shift.cancelled && week.published && shift.day > me.today;
  const colleagues = open && !swap ? await loadSwapColleagues(shift.id) : null;
  return <SwapFlow shift={open ? shift : null} swap={swap} colleagues={colleagues} />;
}
