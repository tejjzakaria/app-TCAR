/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Suspense } from "react";
import { requireDriver } from "@/lib/supabase/driver";
import { TabLinks } from "./tab-links";

/**
 * The floating tab bar. Its labels follow the language cookie and the
 * Documents tab shows how many documents need the driver, so it waits in its
 * own Suspense behind an empty bar.
 */
export function TabBar() {
  return (
    <Suspense fallback={<div className="drv-tabs" aria-hidden="true" />}>
      <Tabs />
    </Suspense>
  );
}

async function Tabs() {
  const { me } = await requireDriver();
  return <TabLinks docs={me.docsAttention} />;
}
