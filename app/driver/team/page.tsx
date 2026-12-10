/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import { isoWeek, weekRangeLabel } from "@/app/(app)/planning/week";
import { addDays, daysBetween, mondayOf } from "@/lib/dates";
import { depotName } from "@/lib/driver-team";
import { F } from "@/lib/fonts";
import { getFormat, getT } from "@/lib/i18n/server";
import { loadTeamWeek, requireVoorman } from "@/lib/supabase/driver-team";
import { D, Ic } from "../_ui/icons";
import { DriverSkeleton } from "../_ui/skeleton";
import { pageTitle, smallKicker } from "../_ui/styles";
import { Board } from "./board";
import { DepotTag } from "./depot-tag";

/** How far back and ahead a team leader can page, in weeks. */
const BACK = 4;
const AHEAD = 4;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("team")).board.pageTitle };
}

/** The Board: a team leader's depots, one week at a time (published or not yet), today first. */
export default function TeamBoardPage({ searchParams }: PageProps<"/driver/team">) {
  return (
    <Suspense fallback={<DriverSkeleton cards={[56, 60, 64, 72, 300]} />}>
      <TeamBoard searchParams={searchParams} />
    </Suspense>
  );
}

async function TeamBoard({ searchParams }: Pick<PageProps<"/driver/team">, "searchParams">) {
  const [{ me, role }, sp, t, f] = await Promise.all([requireVoorman(), searchParams, getT("team"), getFormat()]);
  const tb = t.board;
  const thisMonday = mondayOf(me.today);
  const asked = typeof sp.week === "string" && ISO_DATE.test(sp.week) ? mondayOf(sp.week) : thisMonday;
  const offset = Math.max(-BACK, Math.min(AHEAD, Math.round(daysBetween(thisMonday, asked) / 7)));
  const monday = addDays(thisMonday, offset * 7);
  const week = await loadTeamWeek(monday);

  // Today in this week, else its Monday; a ?day= in the week wins.
  const wantDay = typeof sp.day === "string" && ISO_DATE.test(sp.day) ? sp.day : null;
  const inWeek = (d: string) => d >= monday && d <= addDays(monday, 6);
  const startDay = wantDay && inWeek(wantDay) ? wantDay : inWeek(week.today) ? week.today : monday;

  const label = offset === 0 ? tb.thisWeek : offset === 1 ? tb.nextWeek : offset === -1 ? tb.lastWeek : tb.week(isoWeek(monday));
  const href = (o: number) => (o === 0 ? "/driver/team" : `/driver/team?week=${addDays(thisMonday, o * 7)}`);

  return (
    <main className="drv-main">
      <header>
        <div aria-label={`${t.role} · ${role.depots.map(depotName).join(", ")}`} style={{ ...smallKicker, display: "flex", alignItems: "center", gap: 8, overflow: "hidden", whiteSpace: "nowrap" }}>
          <span aria-hidden="true">{`${t.role.toUpperCase()} ·`}</span>
          {role.depots.map((d) => (
            <span key={d.id} aria-hidden="true" style={{ display: "inline-flex", minWidth: 0 }}>
              <DepotTag depot={d} size={11} upper />
            </span>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <h1 style={pageTitle}>{tb.pageTitle}</h1>
          <div style={{ display: "flex", gap: 8, flex: "none" }}>
            <Link href="/driver/team/hours" aria-label={tb.hours} className="glass press" style={headBtn}>
              <Ic d={D.clock} size={20} />
            </Link>
            <Link href="/driver/team/alerts" aria-label={t.alerts.pageTitle} className="glass press" style={headBtn}>
              <Ic d={D.bell} size={20} />
            </Link>
          </div>
        </div>
      </header>

      <nav className="glass" aria-label={label} style={{ borderRadius: 20, padding: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <WeekLink href={offset > -BACK ? href(offset - 1) : null} label={tb.prev} d={D.left} />
        <div style={{ textAlign: "center", minWidth: 0 }} aria-live="polite">
          <div style={{ font: `700 16px ${F.display}` }}>{label}</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            {Math.abs(offset) <= 1 ? `${tb.week(isoWeek(monday))} · ` : ""}
            {weekRangeLabel(monday, f)}
          </div>
        </div>
        <WeekLink href={offset < AHEAD ? href(offset + 1) : null} label={tb.next} d={D.right} />
      </nav>

      {!week.published && (
        <p role="note" style={{ margin: 0, padding: "10px 14px", borderRadius: 16, background: "var(--warn-bg)", color: "var(--warn)", fontSize: 14, fontWeight: 600, lineHeight: 1.45 }}>
          {tb.draft}
        </p>
      )}
      {/* Keyed by week, so another week starts on its own day. */}
      <Board key={monday} week={week} depots={role.depots} startDay={startDay} me={me.id} />
    </main>
  );
}

const headBtn: CSSProperties = { width: 44, height: 44, borderRadius: 14, display: "grid", placeItems: "center", color: "var(--text)", flex: "none" };

function WeekLink({ href, label, d }: { href: string | null; label: string; d: string }) {
  const look: CSSProperties = {
    width: 44,
    height: 44,
    borderRadius: 14,
    background: "var(--field)",
    color: "var(--text)",
    display: "grid",
    placeItems: "center",
    flex: "none",
  };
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
