/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import { isoWeek, weekRangeLabel } from "@/app/(app)/planning/week";
import { addDays, capFirst, daysBetween, mondayOf } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { getFormat, getT } from "@/lib/i18n/server";
import { swapOpen, type DriverSwap } from "@/lib/driver-requests";
import { loadDriverWeek, requireDriver, type DriverShift } from "@/lib/supabase/driver";
import { loadDriverSwaps } from "@/lib/supabase/driver-screens";
import { D, Ic } from "../_ui/icons";
import { place, plannedHours, timeRange } from "../_ui/shift";
import { DriverSkeleton } from "../_ui/skeleton";
import { SwapAsks } from "../_ui/swap-ask";
import { badge, card, muted, pageTitle, smallKicker } from "../_ui/styles";
import { showPlate } from "@/lib/van-check";

/** How far back and ahead a driver can page, in weeks. */
const BACK = 4;
const AHEAD = 4;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).shifts.pageTitle };
}

/** Shifts: one week at a time, this week first. */
export default function DriverShiftsPage({ searchParams }: PageProps<"/driver/shifts">) {
  return (
    <Suspense fallback={<DriverSkeleton cards={[56, 60, 72, 300]} />}>
      <Shifts searchParams={searchParams} />
    </Suspense>
  );
}

async function Shifts({ searchParams }: Pick<PageProps<"/driver/shifts">, "searchParams">) {
  const [{ me }, sp, tAll, f] = await Promise.all([requireDriver(), searchParams, getT("driverApp"), getFormat()]);
  const t = tAll.shifts;
  const thisMonday = mondayOf(me.today);
  const asked = typeof sp.week === "string" && ISO_DATE.test(sp.week) ? mondayOf(sp.week) : thisMonday;
  const offset = Math.max(-BACK, Math.min(AHEAD, Math.round(daysBetween(thisMonday, asked) / 7)));
  const monday = addDays(thisMonday, offset * 7);
  const [week, swaps] = await Promise.all([loadDriverWeek(monday), loadDriverSwaps()]);

  const going = week.shifts.filter((s) => !s.cancelled);
  const workDays = new Set(going.map((s) => s.day)).size;
  const depots = new Set(going.map((s) => `${s.partner}|${s.depot}`)).size;
  const hours = plannedHours(week.shifts);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const label = offset === 0 ? t.thisWeek : offset === 1 ? t.nextWeek : t.week(isoWeek(monday));
  const href = (o: number) => (o === 0 ? "/driver/shifts" : `/driver/shifts?week=${addDays(thisMonday, o * 7)}`);

  return (
    <main className="drv-main">
      <header>
        <div style={smallKicker}>{me.fullName.toUpperCase()}</div>
        <h1 style={pageTitle}>{t.pageTitle}</h1>
      </header>

      <SwapAsks swaps={swaps} />

      <nav className="glass" aria-label={label} style={{ borderRadius: 20, padding: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <WeekLink href={offset > -BACK ? href(offset - 1) : null} label={t.prev} d={D.left} />
        <div style={{ textAlign: "center", minWidth: 0 }} aria-live="polite">
          <div style={{ font: `700 16px ${F.display}` }}>{label}</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            {offset === 0 || offset === 1 ? `${t.week(isoWeek(monday))} · ` : ""}
            {weekRangeLabel(monday, f)}
          </div>
        </div>
        <WeekLink href={offset < AHEAD ? href(offset + 1) : null} label={t.next} d={D.right} />
      </nav>

      {!week.published ? (
        <section className="glass" style={card}>
          <p style={muted}>{t.notPublished}</p>
        </section>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
            {[
              [f.num(hours, 1), t.hours],
              [String(workDays), t.days(workDays)],
              [String(depots), t.depots(depots)],
            ].map(([value, text]) => (
              <div key={text} className="glass" style={{ borderRadius: 18, padding: 12, minWidth: 0 }}>
                <div style={{ font: `700 20px ${F.display}` }}>{value}</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>{text}</div>
              </div>
            ))}
          </div>

          {week.shifts.length === 0 ? (
            <section className="glass" style={card}>
              <p style={muted}>{t.nothing}</p>
            </section>
          ) : (
            <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
              {days.flatMap((day) => {
                const onDay = week.shifts.filter((s) => s.day === day);
                if (onDay.length === 0) return [<DayRow key={day} day={day} today={week.today} f={f} t={t} />];
                return onDay.map((s) => (
                  <DayRow key={s.id} day={day} today={week.today} shift={s} swap={swapFor(swaps, s.id)} f={f} t={t} />
                ));
              })}
            </ol>
          )}
        </>
      )}

      <Link href="/driver/leave" className="glass press" style={{ ...card, flexDirection: "row", alignItems: "center", gap: 12, color: "var(--text)" }}>
        <span aria-hidden="true" style={{ width: 42, height: 42, borderRadius: 13, flex: "none", display: "grid", placeItems: "center", background: "var(--info-bg)", color: "var(--info)" }}>
          <Ic d={D.sun} size={20} />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 15, fontWeight: 700 }}>{t.leave}</span>
          <span style={{ display: "block", fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.leaveSub}</span>
        </span>
        <Ic d={D.right} size={18} />
      </Link>
    </main>
  );
}

/** The swap to show under a shift: the newest one, unless it was taken back. */
function swapFor(swaps: DriverSwap[], shiftId: string): DriverSwap | undefined {
  const w = swaps.find((x) => x.shift.id === shiftId);
  if (!w || w.status === "withdrawn") return undefined;
  // A colleague's open request has its own card at the top.
  if (!w.mine && w.status !== "approved") return undefined;
  return w;
}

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

type ShiftsT = Awaited<ReturnType<typeof getT<"driverApp">>>["shifts"];
type Fmt = Awaited<ReturnType<typeof getFormat>>;

/** One day: its shift (time, where, route and van), or a quiet "Day off". */
function DayRow({ day, today, shift: s, swap, f, t }: { day: string; today: string; shift?: DriverShift; swap?: DriverSwap; f: Fmt; t: ShiftsT }) {
  const isToday = day === today;
  const past = day < today;
  const canSwap = !!s && !s.cancelled && day > today && !(swap?.mine && swapOpen(swap));
  const swapLine = swap ? t.swapState[swap.status](swap.mine ? swap.toName : swap.fromName) : null;
  const swapTone = swap?.status === "approved" ? "var(--ok)" : swap && swapOpen(swap) ? "var(--info)" : "var(--crit)";
  const tag = s?.cancelled
    ? { text: t.cancelled, bg: "var(--crit-bg)", fg: "var(--crit)" }
    : isToday && s
      ? { text: t.today, bg: "#063A1F", fg: "#D4F25A" }
      : s?.changed
        ? { text: t.changed, bg: "var(--info-bg)", fg: "var(--info)" }
        : null;
  const line: CSSProperties | undefined = s?.cancelled ? { textDecoration: "line-through" } : undefined;
  return (
    <li
      className="glass"
      aria-current={isToday ? "date" : undefined}
      style={{ borderRadius: 20, padding: "12px 14px", display: "flex", alignItems: "center", gap: 14, opacity: !s || past ? 0.6 : 1 }}
    >
      <div
        style={{
          width: 50,
          flex: "none",
          textAlign: "center",
          padding: "6px 0",
          borderRadius: 14,
          background: isToday ? "#063A1F" : "var(--field)",
          color: isToday ? "#FFFFFF" : "var(--text)",
        }}
      >
        <div style={{ font: `500 10px ${F.mono}`, letterSpacing: ".08em" }}>{f.weekday(day).toUpperCase()}</div>
        <div style={{ font: `700 18px ${F.display}` }}>{+day.slice(8, 10)}</div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        {s ? (
          <>
            <div style={{ fontSize: 15, fontWeight: 700, ...line }}>{timeRange(s) ?? t.noTime}</div>
            <div style={{ fontSize: 13, color: "var(--muted)", ...line }}>{capFirst(place(s))}</div>
            {!s.cancelled && (s.route || s.vehicle) && (
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 2, font: `500 12px ${F.mono}`, color: "var(--text2)" }}>
                {s.route && (
                  <span>
                    {t.route} {s.route}
                  </span>
                )}
                {s.vehicle && (
                  <span>
                    {t.van} {showPlate(s.vehicle)}
                  </span>
                )}
              </div>
            )}
            {swapLine && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, fontSize: 12, fontWeight: 700, color: swapTone }}>
                <Ic d={D.swap} size={14} />
                <span style={{ minWidth: 0 }}>{swapLine}</span>
              </div>
            )}
          </>
        ) : (
          <>
            <div style={{ fontSize: 15, fontWeight: 700 }}>{t.dayOff}</div>
            <div style={{ fontSize: 13, color: "var(--muted)" }}>{t.rest}</div>
          </>
        )}
      </div>
      {(tag || canSwap) && (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, flex: "none" }}>
          {tag && <span style={{ ...badge, fontSize: 11, padding: "4px 9px", background: tag.bg, color: tag.fg }}>{tag.text}</span>}
          {canSwap && s && (
            <Link
              href={`/driver/swap?shift=${s.id}&day=${s.day}`}
              aria-label={t.swapLabel(f.weekdayDay(day))}
              className="press"
              style={{
                minHeight: 36,
                padding: "0 12px",
                borderRadius: 12,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "var(--field)",
                border: "1px solid var(--line)",
                color: "var(--text)",
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              <Ic d={D.swap} size={15} />
              {t.swap}
            </Link>
          )}
        </div>
      )}
    </li>
  );
}
