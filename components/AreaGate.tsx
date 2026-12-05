/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import type { ReactNode } from "react";
import { NoAccess } from "@/components/ListKit";
import type { PageKey } from "@/components/PageSkeleton";
import type { AreaKey } from "@/lib/access";
import { getT } from "@/lib/i18n/server";
import { requireAccess } from "@/lib/supabase/server";

/**
 * Shows the page only to people with at least View in its area (set per
 * person in Settings → Team); everyone else sees why it is empty.
 */
export async function AreaGate({ area, page, icon, children }: { area: AreaKey; page: PageKey; icon: string; children: ReactNode }) {
  const { allowed } = await requireAccess(area);
  if (allowed) return children;
  const [t, a] = await Promise.all([getT("pages"), getT("access")]);
  const { eyebrow, heading } = t.app[page];
  return (
    <NoAccess eyebrow={eyebrow} heading={heading} icon={icon} title={t.noAccessTitle(a.areas[area].label)}>
      {t.noAccessBody}
    </NoAccess>
  );
}
