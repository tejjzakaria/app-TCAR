"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useShellT } from "@/lib/i18n/client";
import { D, Ic } from "./icons";

/** The pages with the tab bar and the profile button; the others (sign-in, sick, van check, messages) are full screen. */
export const TAB_PAGES = /^\/driver(?:\/(?:shifts|hours|documents|fines|me)(?:\/|$)|\/?$)/;

/**
 * The five tabs. `docs` is how many documents need the driver (a red dot with
 * the number). Me is not a tab: it opens from the profile button at the top right.
 */
export function TabLinks({ docs }: { docs: number }) {
  // Shell texts: the bar is drawn in the page's prerendered shell, before the
  // request's language is known (both languages until hydrated, CSS shows one).
  const { t: m, tx } = useShellT("driverApp");
  const t = m.tabs;
  const path = usePathname();
  if (!TAB_PAGES.test(path)) return null;
  const tabs = [
    { href: "/driver", label: tx((x) => x.tabs.today), d: D.today, on: path === "/driver" || path.startsWith("/driver/sick") },
    { href: "/driver/shifts", label: tx((x) => x.tabs.shifts), d: D.shifts, on: path.startsWith("/driver/shifts") },
    { href: "/driver/hours", label: tx((x) => x.tabs.hours), d: D.clock, on: path.startsWith("/driver/hours") },
    { href: "/driver/documents", label: tx((x) => x.tabs.docs), d: D.doc, on: path.startsWith("/driver/documents"), badge: docs },
    { href: "/driver/fines", label: tx((x) => x.tabs.fines), d: D.fine, on: path.startsWith("/driver/fines") },
  ];
  return (
    <nav aria-label={t.label} className="drv-tabs">
      {tabs.map((tab) => (
        <Link key={tab.href} href={tab.href} aria-current={tab.on ? "page" : undefined}>
          <span style={{ position: "relative", display: "inline-flex" }}>
            <Ic d={tab.d} size={22} />
            {tab.badge ? (
              <span
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: -4,
                  right: -8,
                  minWidth: 16,
                  height: 16,
                  padding: "0 4px",
                  borderRadius: 99,
                  background: "var(--crit)",
                  color: "#fff",
                  font: "700 10px/16px system-ui, sans-serif",
                  textAlign: "center",
                }}
              >
                {tab.badge}
              </span>
            ) : null}
          </span>
          {tab.label}
          {tab.badge ? <span className="sr-only-tc">{` (${tab.badge})`}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
