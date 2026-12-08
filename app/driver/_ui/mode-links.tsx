"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useShellT } from "@/lib/i18n/client";
import { TAB_PAGES, TEAM_PAGES } from "./tab-links";

/**
 * Two halves of one pill: My work (the driver's own tabs) and Team (the team
 * leader's tabs). Shown on the tab pages except Me. While it shows, the page
 * moves down to make room (.drv:has(.drv-mode) in globals.css).
 */
export function ModeLinks() {
  const { t, tx } = useShellT("team");
  const path = usePathname();
  if (!TAB_PAGES.test(path) || path.startsWith("/driver/me")) return null;
  const team = TEAM_PAGES.test(path);
  return (
    <div className="drv-mode">
      <nav aria-label={t.mode.label} className="glass">
        <Link href="/driver" aria-current={team ? undefined : "page"}>
          {tx((x) => x.mode.work)}
        </Link>
        <Link href="/driver/team" aria-current={team ? "page" : undefined}>
          {tx((x) => x.mode.team)}
        </Link>
      </nav>
    </div>
  );
}
