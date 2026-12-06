/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import { addDays, initials } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { getFormat, getT } from "@/lib/i18n/server";
import { loadDriverWeek, requireDriver, type DriverShift } from "@/lib/supabase/driver";
import { HelpCard } from "./_ui/help-card";
import { InstallCard } from "./_ui/install-card";
import { nlHour, place } from "./_ui/shift";
import { DriverSkeleton } from "./_ui/skeleton";
import { avatar, badge, card, h2, kicker, muted, smallKicker, tile, tileLabel, tileValue } from "./_ui/styles";
import { TabBar } from "./_ui/tabs";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).today.pageTitle };
}

/** Today: the driver's route for today and their week at a glance. */
export default function DriverTodayPage() {
  return (
    <>
      <Suspense fallback={<DriverSkeleton />}>
        <Today />
      </Suspense>
      <TabBar />
    </>
  );
}

async function Today() {
  const [{ me }, week, tAll, f] = await Promise.all([requireDriver(), loadDriverWeek(null), getT("driverApp"), getFormat()]);
  const t = tAll.today;
  const today = week.today;
  const todays = week.shifts.filter((s) => s.day === today);
  const working = todays.some((s) => !s.cancelled);

  // The next shift, when there is none today: later this week, else next week.
  let next: DriverShift | undefined;
  if (!working) {
    next = week.shifts.find((s) => s.day > today && !s.cancelled);
    if (!next) {
      const following = await loadDriverWeek(addDays(week.weekStart, 7));
      next = following.shifts.find((s) => !s.cancelled);
    }
  }

  const days = Array.from({ length: 7 }, (_, i) => addDays(week.weekStart, i));

  return (
    <main className="drv-main">
      <header style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span aria-hidden="true" style={avatar(46)}>
          {initials(me.fullName) || "TC"}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={smallKicker}>{`${f.weekday(today)} ${f.dayMonth(today)}`.toUpperCase()}</div>
          <h1 style={{ margin: "3px 0 0", font: `700 21px ${F.display}`, letterSpacing: "-.02em" }}>{t.greeting(me.firstName, nlHour())}</h1>
        </div>
      </header>

      <InstallCard />

      {!week.published ? (
        <section className="glass" style={card}>
          <span style={kicker}>{t.route}</span>
          <p style={muted}>{t.notPublished}</p>
        </section>
      ) : todays.length > 0 ? (
        todays.map((s) => <RouteCard key={s.id} s={s} t={t} />)
      ) : (
        <section className="glass" style={card}>
          <span style={kicker}>{t.route}</span>
          <div>
            <h2 style={{ ...h2, font: `700 24px ${F.display}`, letterSpacing: "-.02em" }}>{t.offTitle}</h2>
            <p style={{ ...muted, marginTop: 6 }}>{t.offBody}</p>
          </div>
          {next && (
            <p style={{ margin: 0, padding: "10px 12px", borderRadius: 14, background: "var(--field)", fontSize: 14, fontWeight: 600 }}>
              {t.next(`${f.weekdayDay(next.day)}${next.startsAt ? ` · ${next.startsAt}` : ""} · ${place(next)}`)}
            </p>
          )}
        </section>
      )}

      {/* When today's shifts are all cancelled, still point to the next one. */}
      {week.published && todays.length > 0 && !working && next && (
        <p style={{ ...muted, padding: "0 6px", fontWeight: 600 }}>
          {t.next(`${f.weekdayDay(next.day)}${next.startsAt ? ` · ${next.startsAt}` : ""} · ${place(next)}`)}
        </p>
      )}

      <section className="glass" aria-labelledby="drv-week" style={{ ...card, borderRadius: 26, padding: "16px 14px", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "0 4px" }}>
          <h2 id="drv-week" style={{ ...h2, fontSize: 15 }}>
            {t.week}
          </h2>
          <Link href="/driver/shifts" style={{ fontSize: 13, minHeight: 32, display: "inline-flex", alignItems: "center" }}>
            {t.allShifts}
          </Link>
        </div>
        <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 6 }}>
          {days.map((day) => {
            const shift = week.shifts.find((s) => s.day === day && !s.cancelled);
            const isToday = day === today;
            const off = week.published && !shift;
            const look: CSSProperties = isToday
              ? { background: "#063A1F", color: "#FFFFFF", borderColor: "transparent" }
              : off
                ? { background: "transparent", color: "var(--faint)", borderColor: "var(--line)" }
                : { background: "var(--field)", color: "var(--text)", borderColor: "transparent" };
            return (
              <li
                key={day}
                aria-current={isToday ? "date" : undefined}
                style={{ padding: "8px 0", borderRadius: 14, textAlign: "center", border: "1px solid", minWidth: 0, ...look }}
              >
                <div style={{ font: `500 10px ${F.mono}`, letterSpacing: ".08em", opacity: 0.8 }}>{f.weekday(day).toUpperCase()}</div>
                <div style={{ font: `700 15px ${F.display}`, margin: "3px 0" }}>{+day.slice(8, 10)}</div>
                <div style={{ fontSize: 10, fontWeight: 600 }}>{!week.published ? "–" : shift ? (shift.startsAt ?? "✓") : t.off}</div>
              </li>
            );
          })}
        </ol>
      </section>

      <HelpCard phone={me.office?.phone} title={t.help} body={t.helpBody} whatsapp={t.whatsapp} call={t.call} />
    </main>
  );
}

type TodayT = Awaited<ReturnType<typeof getT<"driverApp">>>["today"];

/** Today's route: the big route number, where, when and which van. */
function RouteCard({ s, t }: { s: DriverShift; t: TodayT }) {
  const strike: CSSProperties | undefined = s.cancelled ? { textDecoration: "line-through", opacity: 0.6 } : undefined;
  return (
    <section className="glass" style={{ ...card, position: "relative", overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span style={kicker}>{t.route}</span>
        {s.cancelled ? (
          <span style={{ ...badge, background: "var(--crit-bg)", color: "var(--crit)" }}>
            <span aria-hidden="true">✕</span>
            {t.cancelled}
          </span>
        ) : (
          s.changed && (
            <span style={{ ...badge, background: "var(--info-bg)", color: "var(--info)" }}>
              <span aria-hidden="true">↻</span>
              {t.changed}
            </span>
          )
        )}
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 10, ...strike }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ font: `700 ${s.route ? 40 : 28}px ${F.display}`, letterSpacing: "-.04em", lineHeight: 1, overflowWrap: "anywhere" }}>
            {s.route ?? place(s)}
          </div>
          <div style={{ fontSize: 14, color: "var(--muted)", marginTop: 6 }}>
            {s.route ? `${place(s)} · ${s.district}` : `${s.district} · ${t.noRoute}`}
          </div>
        </div>
        <svg viewBox="0 0 90 56" aria-hidden="true" style={{ width: 90, height: 56, flex: "none" }}>
          <path d="M6 48C20 46 22 22 40 24S60 40 70 26S80 10 84 8" style={{ fill: "none", stroke: "var(--bar)", strokeWidth: 3, strokeLinecap: "round", strokeDasharray: "2 6" }} />
          <circle cx="6" cy="48" r="5" style={{ fill: "#00773C", stroke: "#D4F25A", strokeWidth: 3 }} />
          <circle cx="84" cy="8" r="5" style={{ fill: "var(--bar)" }} />
        </svg>
      </div>
      {s.cancelled ? (
        <p style={{ ...muted, fontWeight: 600, color: "var(--crit)" }}>{t.cancelledBody}</p>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
          <div style={tile}>
            <div style={tileLabel}>{t.start}</div>
            <div style={tileValue}>{s.startsAt ?? "–"}</div>
          </div>
          <div style={tile}>
            <div style={tileLabel}>{t.end}</div>
            <div style={tileValue}>{s.endsAt ?? "–"}</div>
          </div>
          <div style={tile}>
            <div style={tileLabel}>{t.van}</div>
            {s.vehicle ? (
              <div style={{ font: `700 15px ${F.mono}`, marginTop: 4 }}>{s.vehicle}</div>
            ) : (
              <div style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>{t.vanLater}</div>
            )}
          </div>
          <div style={tile}>
            <div style={tileLabel}>{t.depot}</div>
            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 3, overflowWrap: "anywhere" }}>{s.district}</div>
          </div>
        </div>
      )}
      {s.note && !s.cancelled && <p style={{ ...muted, fontSize: 13 }}>{s.note}</p>}
    </section>
  );
}
