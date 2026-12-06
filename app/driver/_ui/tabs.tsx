"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useT } from "@/lib/i18n/client";
import { D, Ic } from "./icons";

/**
 * The floating tab bar. More tabs (Hours, Documents) come with their screens.
 * Its labels follow the language cookie, so it waits in its own Suspense
 * behind an empty bar.
 */
export function TabBar() {
  return (
    <Suspense fallback={<div className="drv-tabs" aria-hidden="true" />}>
      <Tabs />
    </Suspense>
  );
}

function Tabs() {
  const t = useT("driverApp").tabs;
  const path = usePathname();
  const tabs = [
    { href: "/driver", label: t.today, d: D.today, on: path === "/driver" },
    { href: "/driver/shifts", label: t.shifts, d: D.shifts, on: path.startsWith("/driver/shifts") },
    { href: "/driver/me", label: t.me, d: D.me, on: path.startsWith("/driver/me") },
  ];
  return (
    <nav aria-label={t.label} className="drv-tabs">
      {tabs.map((tab) => (
        <Link key={tab.href} href={tab.href} aria-current={tab.on ? "page" : undefined}>
          <Ic d={tab.d} size={22} />
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
