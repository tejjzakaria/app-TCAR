/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Suspense } from "react";
import { getDriver } from "@/lib/supabase/driver";
import { PushSync } from "./push";
import { TabLinks } from "./tab-links";

/**
 * The floating tab bar, in the driver layout so it stays put while pages
 * change: only the page under it loads. It shows on the five tab pages only.
 * Until the driver is known it draws the same tabs without the Documents
 * count, so nothing flickers.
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
  return (
    <>
      <PushSync />
      <TabLinks docs={d.me.docsAttention} />
    </>
  );
}
