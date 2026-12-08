/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Suspense } from "react";
import { getDriver } from "@/lib/supabase/driver";
import { getTeamRole } from "@/lib/supabase/driver-team";
import { ModeLinks } from "./mode-links";

/**
 * The My work / Team switch at the top left of the tab pages, for a team
 * leader only. In the layout, like the profile button and the tab bar.
 */
export function ModeSwitch() {
  return (
    <Suspense fallback={null}>
      <Mode />
    </Suspense>
  );
}

async function Mode() {
  const [d, role] = await Promise.all([getDriver(), getTeamRole()]);
  if (d.state !== "ok" || d.me.docsDue.length > 0 || !role) return null;
  return <ModeLinks />;
}
