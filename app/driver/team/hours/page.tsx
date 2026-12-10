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
import { loadTeamHours, requireVoorman } from "@/lib/supabase/driver-team";
import { D, Ic } from "../../_ui/icons";
import { DriverSkeleton } from "../../_ui/skeleton";
import { card, muted, pageTitle, smallKicker } from "../../_ui/styles";
import { HoursList } from "./hours-list";

/** How far back a team leader can approve, in days (the database allows 42). */
const BACK = 42;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("team")).hours.pageTitle };
}

/** A team leader approves their depots' hours, one day at a time: final, no office step after. */
export default function TeamHoursPage({ searchParams }: PageProps<"/driver/team/hours">) {
  return (
    <Suspense fallback={<DriverSkeleton cards={[56, 60, 56, 300]} />}>
      <Hours searchParams={searchParams} />
    </Suspense>
  );
}

async function Hours({ searchParams }: Pick<PageProps<"/driver/team/hours">, "searchParams">) {
  const [{ me, role }, sp, t, f] = await Promise.all([requireVoorman(), searchParams, getT("team"), getFormat()]);
  const th = t.hours;
  const asked = typeof sp.day === "string" && ISO_DATE.test(sp.day) ? sp.day : me.today;
  const offset = Math.max(-BACK, Math.min(0, daysBetween(me.today, asked)));
  const day = addDays(me.today, offset);
  const hours = await loadTeamHours(day);
  const href = (o: number) => (o === 0 ? "/driver/team/hours" : `/driver/team/hours?day=${addDays(me.today, o)}`);
  const label = offset === 0 ? th.today : offset === -1 ? th.yesterday : capFirst(f.weekdayDay(day));

  return (
    <main className="drv-main">
      <header>
        <div style={smallKicker}>{t.role.toUpperCase()}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Link href="/driver/team" aria-label={t.board.pageTitle} className="glass press" style={{ width: 44, height: 44, borderRadius: 14, display: "grid", placeItems: "center", color: "var(--text)", flex: "none" }}>
            <Ic d={D.left} size={20} />
          </Link>
          <h1 style={pageTitle}>{th.pageTitle}</h1>
        </div>
      </header>

      <p style={{ ...muted, margin: "0 4px" }}>{th.intro}</p>

      <nav className="glass" aria-label={label} style={{ borderRadius: 20, padding: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <DayLink href={offset > -BACK ? href(offset - 1) : null} label={t.board.prev} d={D.left} />
        <div style={{ textAlign: "center", minWidth: 0 }} aria-live="polite">
          <div style={{ font: `700 16px ${F.display}` }}>{label}</div>
          {offset < -1 && <div style={{ fontSize: 12, color: "var(--muted)" }}>{f.date(day)}</div>}
        </div>
        <DayLink href={offset < 0 ? href(offset + 1) : null} label={t.board.next} d={D.right} />
      </nav>

      {!hours ? (
        <section className="glass" style={card}>
          <p style={muted}>{th.notReady}</p>
        </section>
      ) : (
        <HoursList key={day} hours={hours} depots={role.depots} />
      )}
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
