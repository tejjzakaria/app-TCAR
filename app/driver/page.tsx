/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { addDays } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { getFormat, getT } from "@/lib/i18n/server";
import {
  loadDriverTimecardsMissing,
  loadDriverToday,
  loadDriverWeek,
  requireDriver,
  type DriverShift,
} from "@/lib/supabase/driver";
import { loadDriverSick, loadDriverSwaps } from "@/lib/supabase/driver-screens";
import type { Formatters } from "@/lib/i18n/format";
import type { DriverSick } from "@/lib/driver-sick";
import { e164 } from "@/lib/phone";
import { D, Ic } from "./_ui/icons";
import { InstallCard } from "./_ui/install-card";
import { NotifyCard } from "./_ui/notify-card";
import { PhoneAsk } from "./_ui/phone";
import { ShiftCard } from "./_ui/today-shift";
import { SwapAsks } from "./_ui/swap-ask";
import { TimecardCard } from "./_ui/timecard";
import { nlHour, place } from "./_ui/shift";
import { DriverSkeleton } from "./_ui/skeleton";
import { card, h2, kicker, muted, smallKicker } from "./_ui/styles";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).today.pageTitle };
}

/**
 * Today: what needs the driver's attention, and one card per shift today with
 * the route, the van's plate and that shift's steps. The week, shortcuts and
 * help live in the other tabs.
 */
export default function DriverTodayPage() {
  return (
    <Suspense fallback={<DriverSkeleton />}>
      <Today />
    </Suspense>
  );
}

async function Today() {
  const [{ me }, week, now, sick, swaps, missing, tAll, f] = await Promise.all([
    requireDriver(),
    loadDriverWeek(null),
    loadDriverToday(),
    loadDriverSick(),
    loadDriverSwaps(),
    loadDriverTimecardsMissing(),
    getT("driverApp"),
    getFormat(),
  ]);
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

  // Ask for a phone number when none (or none we can read) is on file, but
  // not while they are between the van check and clocking in.
  const startingShift = now.shifts.some((s) => s.check && !s.clock);
  // Several shifts today: each route card says which one it is.
  const going = todays.filter((s) => !s.cancelled);
  const multi = going.length > 1;
  // The shift still clocked in, if any: the others wait until it is clocked out.
  const open = now.shifts.find((s) => s.clock && !s.clock.out) ?? null;
  const live = new Map(now.shifts.map((s) => [s.id, s]));
  const askPhone = !e164(me.phone) && !startingShift;

  return (
    <main className="drv-main">
      <header style={{ minHeight: 44, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={smallKicker}>{`${f.weekday(today)} ${f.dayMonth(today)}`.toUpperCase()}</div>
        <h1 style={{ margin: "3px 0 0", font: `700 21px ${F.display}`, letterSpacing: "-.02em" }}>{t.greeting(me.firstName, nlHour())}</h1>
      </header>

      <InstallCard />
      <NotifyCard />
      {askPhone && <PhoneAsk driverId={me.id} current={me.phone?.trim() || null} />}

      {me.unreadMessages > 0 && (
        <Link href="/driver/messages" className="glass press" style={{ ...card, flexDirection: "row", alignItems: "center", gap: 12, color: "var(--text)", border: "1px solid var(--ok-line)" }}>
          <span aria-hidden="true" style={{ width: 42, height: 42, borderRadius: 13, flex: "none", display: "grid", placeItems: "center", background: "var(--ok-bg)", color: "var(--ok)" }}>
            <Ic d={D.chat} size={20} />
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 15, fontWeight: 700 }}>{t.newMessages(me.unreadMessages)}</span>
            <span style={{ display: "block", fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.newMessagesBody}</span>
          </span>
          <Ic d={D.right} size={18} />
        </Link>
      )}

      {sick && <SickCard r={sick} t={tAll.sick} f={f} />}

      <SwapAsks swaps={swaps} />

      {/* FedEx shifts of earlier days clocked out without the timecard (today's is under its route). */}
      {missing
        .filter((m) => !live.has(m.id))
        .map((m) => (
          <TimecardCard
            key={m.id}
            shiftId={m.id}
            sentAt={null}
            replaceable={false}
            after
            title={`${tAll.timecard.missingTitle} · ${tAll.timecard.missingFor(f.weekdayDay(m.day), m.route ?? m.district)}`}
          />
        ))}

      {/* Still clocked in on a shift from yesterday (past midnight). */}
      {now.shift && now.shift.day !== today && (
        <ShiftCard s={{ ...now.shift, cancelled: false, changed: false }} live={now.shift} t={t} suggested open={open} />
      )}

      {!week.published ? (
        <section className="glass" style={card}>
          <span style={kicker}>{t.route}</span>
          <p style={muted}>{t.notPublished}</p>
        </section>
      ) : todays.length > 0 ? (
        // One card per shift: the route and van, with that shift's steps inside.
        todays.map((s) => (
          <ShiftCard
            key={s.id}
            s={s}
            live={live.get(s.id)}
            t={t}
            label={multi && !s.cancelled ? t.routeOf(going.indexOf(s) + 1, going.length) : undefined}
            suggested={now.shift?.id === s.id}
            open={open}
          />
        ))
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
    </main>
  );
}

/** "You called in sick" while a sick report covers today or later. */
function SickCard({ r, t, f }: { r: DriverSick; t: Awaited<ReturnType<typeof getT<"driverApp">>>["sick"]; f: Formatters }) {
  return (
    <Link href="/driver/sick" className="glass press" style={{ ...card, flexDirection: "row", alignItems: "center", gap: 12, color: "var(--text)", border: "1px solid var(--crit-line)" }}>
      <span aria-hidden="true" style={{ width: 42, height: 42, borderRadius: 13, flex: "none", display: "grid", placeItems: "center", background: "var(--crit-bg)", color: "var(--crit)" }}>
        <Ic d={D.thermo} size={20} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 700 }}>{t.cardTitle}</div>
        <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.cardBody(f.weekdayDay(r.startsOn), t.backs[r.back])}</div>
      </div>
      <Ic d={D.right} size={18} />
    </Link>
  );
}
