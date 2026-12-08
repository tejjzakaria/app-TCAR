/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Suspense } from "react";
import { getDriver } from "@/lib/supabase/driver";
import { countTeamRequests, getTeamRole } from "@/lib/supabase/driver-team";
import { PushSync } from "./push";
import { TabLinks } from "./tab-links";

/**
 * The floating tab bar, in the driver layout so it stays put while pages
 * change: only the page under it loads. It shows on the five tab pages only.
 * Until the driver is known it draws the same tabs without the Documents
 * count, so nothing flickers. On the Team side the Requests tab counts what
 * waits on the team leader.
 */
export function TabBar() {
  return (
    <Suspense fallback={<TabLinks docs={0} />}>
      <Tabs />
    </Suspense>
  );
}

async function Tabs() {
  const d = await getDriver();
  if (d.state !== "ok") return null;
  // Only a team leader has requests waiting (the Team side's badge).
  const requests = (await getTeamRole()) ? await countTeamRequests() : 0;
  return (
    <>
      <PushSync />
      <TabLinks docs={d.me.docsAttention} requests={requests} />
    </>
  );
}
