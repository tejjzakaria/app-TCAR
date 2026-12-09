/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { getT } from "@/lib/i18n/server";
import { loadTeamRequests, requireVoorman } from "@/lib/supabase/driver-team";
import { DriverSkeleton } from "../../_ui/skeleton";
import { pageTitle, smallKicker } from "../../_ui/styles";
import { RequestList } from "./request-list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("team")).requests.pageTitle };
}

/** What waits on a team leader: their team's leave requests and the swaps at their depots. */
export default function TeamRequestsPage() {
  return (
    <Suspense fallback={<DriverSkeleton cards={[56, 160, 160]} />}>
      <Requests />
    </Suspense>
  );
}

async function Requests() {
  const [{ role }, requests, t] = await Promise.all([requireVoorman(), loadTeamRequests(), getT("team")]);
  const n = requests.leave.length + requests.swaps.length;
  return (
    <main className="drv-main">
      <header>
        <div style={smallKicker}>{t.requests.count(n).toUpperCase()}</div>
        <h1 style={pageTitle}>{t.requests.pageTitle}</h1>
      </header>
      <RequestList requests={requests} depots={role.depots} />
    </main>
  );
}
