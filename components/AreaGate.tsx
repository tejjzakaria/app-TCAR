/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import type { ReactNode } from "react";
import { NoAccess } from "@/components/ListKit";
import { AREAS, type AreaKey } from "@/lib/access";
import { requireAccess } from "@/lib/supabase/server";

/**
 * Shows the page only to people with at least View in its area (set per
 * person in Settings → Team); everyone else sees why it is empty.
 */
export async function AreaGate({
  area,
  eyebrow,
  heading,
  icon,
  children,
}: {
  area: AreaKey;
  eyebrow: string;
  heading: string;
  icon: string;
  children: ReactNode;
}) {
  const { allowed } = await requireAccess(area);
  if (allowed) return children;
  const label = AREAS.find((a) => a.key === area)?.label ?? heading;
  return (
    <NoAccess eyebrow={eyebrow} heading={heading} icon={icon} title={`You have no access to ${label}`}>
      Someone with full access can give you access in Settings → Team.
    </NoAccess>
  );
}
