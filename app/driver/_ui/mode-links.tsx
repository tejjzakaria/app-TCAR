"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { DRIVER_WORK_COOKIE, DRIVER_WORK_MAX_AGE } from "@/lib/driver-team";
import { useShellT } from "@/lib/i18n/client";
import { TAB_PAGES, TEAM_PAGES } from "./tab-links";

/**
 * Two halves of one pill: Team (the team leader's tabs) first, then My work
 * (the driver's own tabs). A team leader opens the app on Team (proxy.ts);
 * tapping My work keeps a reload there for a while. Shown on the tab pages except Me. While it shows, the page
 * moves down to make room (.drv:has(.drv-mode) in globals.css).
 */
export function ModeLinks() {
  const { t, tx } = useShellT("team");
  const path = usePathname();
  if (!TAB_PAGES.test(path) || path.startsWith("/driver/me")) return null;
  const team = TEAM_PAGES.test(path);
  return (
    <div className="drv-mode" key={path}>
      <nav aria-label={t.mode.label} className="glass">
        <Link href="/driver/team" aria-current={team ? "page" : undefined} onClick={() => setWork(false)}>
          {tx((x) => x.mode.team)}
        </Link>
        <Link href="/driver" aria-current={team ? undefined : "page"} onClick={() => setWork(true)}>
          {tx((x) => x.mode.work)}
        </Link>
      </nav>
    </div>
  );
}

/** Remembers for a while that the team leader chose My work, so a reload stays there (proxy.ts). */
function setWork(on: boolean) {
  document.cookie = `${DRIVER_WORK_COOKIE}=${on ? "1" : ""}; path=/driver; max-age=${on ? DRIVER_WORK_MAX_AGE : 0}; samesite=lax`;
}
