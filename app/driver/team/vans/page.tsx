/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import { addDays, capFirst, daysBetween } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { getFormat, getT } from "@/lib/i18n/server";
import { loadTeamVans, requireVoorman } from "@/lib/supabase/driver-team";
import { D, Ic } from "../../_ui/icons";
import { DriverSkeleton } from "../../_ui/skeleton";
import { pageTitle, smallKicker } from "../../_ui/styles";
import { VanBoard } from "./van-board";

/** How far back and ahead a team leader can look, in days (the team is known from a week back to two ahead). */
const BACK = 7;
const AHEAD = 14;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("team")).fleet.pageTitle };
}

/** The vans of a team leader's depots on a day, and the incidents they reported. */
export default function TeamVansPage({ searchParams }: PageProps<"/driver/team/vans">) {
  return (
    <Suspense fallback={<DriverSkeleton cards={[56, 60, 56, 300]} />}>
      <Vans searchParams={searchParams} />
    </Suspense>
  );
}

async function Vans({ searchParams }: Pick<PageProps<"/driver/team/vans">, "searchParams">) {
  const [{ me, role }, sp, t, f] = await Promise.all([requireVoorman(), searchParams, getT("team"), getFormat()]);
  const asked = typeof sp.day === "string" && ISO_DATE.test(sp.day) ? sp.day : me.today;
  const offset = Math.max(-BACK, Math.min(AHEAD, daysBetween(me.today, asked)));
  const day = addDays(me.today, offset);
  const { vans, incidents } = await loadTeamVans(day);
  const href = (o: number) => (o === 0 ? "/driver/team/vans" : `/driver/team/vans?day=${addDays(me.today, o)}`);
  const label = offset === 0 ? t.fleet.today : capFirst(f.weekdayDay(day));

  return (
    <main className="drv-main">
      <header>
        <div style={smallKicker}>{t.role.toUpperCase()}</div>
        <h1 style={pageTitle}>{t.fleet.pageTitle}</h1>
      </header>

      <nav className="glass" aria-label={label} style={{ borderRadius: 20, padding: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <DayLink href={offset > -BACK ? href(offset - 1) : null} label={t.board.prev} d={D.left} />
        <div style={{ textAlign: "center", minWidth: 0 }} aria-live="polite">
          <div style={{ font: `700 16px ${F.display}` }}>{label}</div>
          {offset !== 0 && <div style={{ fontSize: 12, color: "var(--muted)" }}>{f.date(day)}</div>}
        </div>
        <DayLink href={offset < AHEAD ? href(offset + 1) : null} label={t.board.next} d={D.right} />
      </nav>

      <VanBoard key={day} vans={vans} incidents={incidents} depots={role.depots} me={me.id} today={me.today} />
    </main>
  );
}

function DayLink({ href, label, d }: { href: string | null; label: string; d: string }) {
  const look: CSSProperties = { width: 44, height: 44, borderRadius: 14, background: "var(--field)", color: "var(--text)", display: "grid", placeItems: "center", flex: "none" };
  if (!href)
    return (
      <span aria-hidden="true" style={{ ...look, opacity: 0.35 }}>
        <Ic d={d} />
      </span>
    );
  return (
    <Link href={href} aria-label={label} className="press" style={look} scroll={false}>
      <Ic d={d} />
    </Link>
  );
}
