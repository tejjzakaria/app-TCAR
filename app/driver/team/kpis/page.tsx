/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getFormat, getT } from "@/lib/i18n/server";
import { loadTeamKpis, requireVoorman } from "@/lib/supabase/driver-team";
import { DriverSkeleton } from "../../_ui/skeleton";
import { card, chip, muted, pageTitle, smallKicker } from "../../_ui/styles";
import { KpiBoard } from "./kpi-board";

/** The periods to pick from, in weeks. */
const PERIODS = [4, 12] as const;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("team")).kpis.pageTitle };
}

/** How a team leader's depots did over the last 4 or 12 full weeks: totals, a weekly trend and each driver. */
export default function TeamKpisPage({ searchParams }: PageProps<"/driver/team/kpis">) {
  return (
    <Suspense fallback={<DriverSkeleton cards={[56, 48, 150, 120, 300]} />}>
      <Kpis searchParams={searchParams} />
    </Suspense>
  );
}

async function Kpis({ searchParams }: Pick<PageProps<"/driver/team/kpis">, "searchParams">) {
  const [{ role }, sp, t, f] = await Promise.all([requireVoorman(), searchParams, getT("team"), getFormat()]);
  const weeks = sp.weeks === "12" ? 12 : 4;
  const kpis = await loadTeamKpis(weeks);
  const tk = t.kpis;

  return (
    <main className="drv-main">
      <header>
        <div style={smallKicker}>{(kpis ? tk.range(f.dayMonth(kpis.from), f.dayMonth(kpis.to)) : t.role).toUpperCase()}</div>
        <h1 style={pageTitle}>{tk.pageTitle}</h1>
      </header>

      <nav aria-label={tk.period} style={{ display: "flex", gap: 8 }}>
        {PERIODS.map((w) => (
          <Link
            key={w}
            href={w === 4 ? "/driver/team/kpis" : `/driver/team/kpis?weeks=${w}`}
            aria-current={w === weeks ? "page" : undefined}
            className="press"
            scroll={false}
            style={{ ...chip(w === weeks), minHeight: 40, fontSize: 14, textDecoration: "none", display: "inline-flex", alignItems: "center" }}
          >
            {tk.weeks(w)}
          </Link>
        ))}
      </nav>

      {!kpis ? (
        <section className="glass" style={card}>
          <p style={muted}>{tk.notReady}</p>
        </section>
      ) : (
        <KpiBoard key={weeks} kpis={kpis} depots={role.depots} />
      )}
    </main>
  );
}
