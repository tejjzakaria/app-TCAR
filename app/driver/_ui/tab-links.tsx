"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { D, Ic } from "./icons";
import { PushSync } from "./push";

/** The five tabs. `docs` is how many documents need the driver (a red dot with the number). */
export function TabLinks({ docs }: { docs: number }) {
  const t = useT("driverApp").tabs;
  const path = usePathname();
  const tabs = [
    { href: "/driver", label: t.today, d: D.today, on: path === "/driver" || path.startsWith("/driver/sick") },
    { href: "/driver/shifts", label: t.shifts, d: D.shifts, on: path.startsWith("/driver/shifts") },
    { href: "/driver/hours", label: t.hours, d: D.clock, on: path.startsWith("/driver/hours") },
    { href: "/driver/documents", label: t.docs, d: D.doc, on: path.startsWith("/driver/documents"), badge: docs },
    { href: "/driver/me", label: t.me, d: D.me, on: path.startsWith("/driver/me") },
  ];
  return (
    <nav aria-label={t.label} className="drv-tabs">
      <PushSync />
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
