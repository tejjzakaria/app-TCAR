/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { getT } from "@/lib/i18n/server";
import { loadTeamAlerts, requireVoorman } from "@/lib/supabase/driver-team";
import { NotificationsSwitch } from "../../me/notifications";
import { DriverSkeleton } from "../../_ui/skeleton";
import { listCard, muted, pageTitle, row, smallKicker } from "../../_ui/styles";
import { AlertSwitches } from "./alert-switches";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("team")).alerts.pageTitle };
}

/** Which team alerts the team leader gets on this phone: sick, late, damage, requests, the weekly summary. */
export default function TeamAlertsPage() {
  return (
    <Suspense fallback={<DriverSkeleton cards={[56, 72, 300]} />}>
      <Alerts />
    </Suspense>
  );
}

async function Alerts() {
  const [, alerts, t] = await Promise.all([requireVoorman(), loadTeamAlerts(), getT("team")]);
  return (
    <main className="drv-main">
      <header>
        <div style={smallKicker}>{t.role.toUpperCase()}</div>
        <h1 style={pageTitle}>{t.alerts.pageTitle}</h1>
      </header>
      <p style={{ ...muted, fontSize: 14, margin: "-4px 6px 0" }}>{t.alerts.intro}</p>
      <section className="glass" style={listCard}>
        <div style={{ ...row(true), display: "block" }}>
          <NotificationsSwitch />
        </div>
      </section>
      {!alerts.ready ? (
        <section className="glass" style={{ borderRadius: 24, padding: 18 }}>
          <p style={muted}>{t.alerts.notReady}</p>
        </section>
      ) : (
        <AlertSwitches initialOff={alerts.off} />
      )}
    </main>
  );
}
