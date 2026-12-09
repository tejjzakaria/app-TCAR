/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense, type CSSProperties } from "react";
import { addDays } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { getFormat, getT } from "@/lib/i18n/server";
import {
  loadDriverTimecardsMissing,
  loadDriverToday,
  loadDriverWeek,
  requireDriver,
  type DriverShift,
  type DriverTodayShift,
} from "@/lib/supabase/driver";
import { loadDriverSick, loadDriverSwaps } from "@/lib/supabase/driver-screens";
import type { Formatters } from "@/lib/i18n/format";
import type { DriverSick } from "@/lib/driver-sick";
import { e164 } from "@/lib/phone";
import { nlClock, showPlate } from "@/lib/van-check";
import { Elapsed } from "./_ui/elapsed";
import { D, Ic } from "./_ui/icons";
import { HelpCard } from "./_ui/help-card";
import { InstallCard } from "./_ui/install-card";
import { NotifyCard } from "./_ui/notify-card";
import { PhoneAsk } from "./_ui/phone";
import { RefreshAt } from "./_ui/refresh-at";
import { SwapAsks } from "./_ui/swap-ask";
import { TimecardCard } from "./_ui/timecard";
import { nlHour, place } from "./_ui/shift";
import { DriverSkeleton } from "./_ui/skeleton";
import { badge, card, h2, kicker, muted, smallKicker, tile, tileLabel, tileValue } from "./_ui/styles";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).today.pageTitle };
}

/** Today: the driver's route for today and their week at a glance. */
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

  const days = Array.from({ length: 7 }, (_, i) => addDays(week.weekStart, i));
  // Ask for a phone number when none (or none we can read) is on file, but
  // not while they are between the van check and clocking in.
  const startingShift = Boolean(now.shift?.check && !now.shift.clock);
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
        .filter((m) => m.id !== now.shift?.id)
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
      {now.shift && now.shift.day !== today && <ShiftCard s={now.shift} t={t} />}

      {!week.published ? (
        <section className="glass" style={card}>
          <span style={kicker}>{t.route}</span>
          <p style={muted}>{t.notPublished}</p>
        </section>
      ) : todays.length > 0 ? (
        todays.map((s) => (
          <Fragment key={s.id}>
            <RouteCard s={s} t={t} />
            {now.shift?.id === s.id && <ShiftCard s={now.shift} t={t} />}
          </Fragment>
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

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        <QuickTile href="/driver/sick" d={D.thermo} tone="crit" title={tAll.sick.tile} sub={sick ? tAll.sick.tileSent : tAll.sick.tileSub} />
        <QuickTile
          href="/driver/documents"
          d={D.doc}
          tone={me.docsAttention ? "warn" : "ok"}
          title={tAll.tabs.docs}
          sub={me.docsAttention ? tAll.today.docsNeed(me.docsAttention) : tAll.today.docsOk}
          alert={me.docsAttention > 0}
        />
        <QuickTile href="/driver/leave" d={D.sun} tone="info" title={tAll.shifts.leave} sub={tAll.shifts.leaveSub} />
        <QuickTile href="/driver/shifts" d={D.swap} tone="ok" title={tAll.swap.tile} sub={tAll.swap.tileSub} />
      </div>

      <HelpCard
        phone={me.office?.phone}
        whatsappNumber={me.office?.whatsapp}
        title={t.help}
        body={t.helpBody(me.office?.name ?? "Team Cargo")}
        whatsapp={t.whatsapp}
        call={t.call}
      />
    </main>
  );
}

/** A square shortcut under the week: Call in sick, Documents, Leave, Swap. */
function QuickTile({ href, d, tone, title, sub, alert }: { href: string; d: string; tone: "crit" | "warn" | "ok" | "info"; title: string; sub: string; alert?: boolean }) {
  return (
    <Link href={href} className="glass press" style={{ borderRadius: 22, padding: 14, display: "flex", flexDirection: "column", gap: 10, color: "var(--text)" }}>
      <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, display: "grid", placeItems: "center", background: `var(--${tone}-bg)`, color: `var(--${tone})` }}>
        <Ic d={d} size={19} />
      </span>
      <span style={{ fontSize: 15, fontWeight: 700 }}>{title}</span>
      <span style={{ fontSize: 12, color: alert ? "var(--warn)" : "var(--muted)", fontWeight: alert ? 700 : 500, marginTop: -6 }}>{sub}</span>
    </Link>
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
              <div style={{ font: `700 15px ${F.mono}`, marginTop: 4 }}>{showPlate(s.vehicle)}</div>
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

/** The van check and the clock for today's shift: the steps, the running timer, or done. */
function ShiftCard({ s, t }: { s: DriverTodayShift; t: TodayT }) {
  if (s.clock?.out) {
    return (
      <>
        <section className="glass" style={{ ...card, flexDirection: "row", alignItems: "center", gap: 12 }}>
          <span aria-hidden="true" style={{ ...stepIcon, background: "#D4F25A", color: "#1B2A06" }}>
            <Ic d={D.check} size={18} style={{ strokeWidth: 2.6 }} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ ...h2, fontSize: 16 }}>{t.doneTitle}</h2>
            <p style={{ ...muted, fontSize: 13 }}>{t.doneBody(nlClock(s.clock.in), nlClock(s.clock.out), s.clock.breakMinutes ?? 0)}</p>
            {s.clock.auto && <p style={{ margin: "4px 0 0", fontSize: 13, fontWeight: 600, color: "var(--warn)" }}>{t.autoDone}</p>}
          </div>
        </section>
        {/* Clocked out without the FedEx timecard: send it now. */}
        {s.timecard.needed && !s.timecard.at && <TimecardCard shiftId={s.id} sentAt={null} replaceable={false} after />}
      </>
    );
  }

  if (s.clock) {
    return (
      <section className="glass" style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span style={kicker}>{t.onShift}</span>
          <span style={{ ...badge, background: "var(--ok-bg)", color: "var(--ok)" }}>
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--dot, #00A651)" }} />
            {t.clockedInAt(nlClock(s.clock.in))}
          </span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
          <div style={tile}>
            <div style={tileLabel}>{t.timeOnShift}</div>
            <div style={{ font: `700 20px ${F.mono}`, marginTop: 2 }}>
              <Elapsed since={s.clock.in} />
            </div>
          </div>
          <div style={tile}>
            <div style={tileLabel}>{t.plannedFinish}</div>
            <div style={tileValue}>{s.endsAt ?? "–"}</div>
          </div>
        </div>
        {s.clock.autoAt && (
          <p style={{ ...muted, fontSize: 13, margin: 0 }}>
            {t.autoAt(nlClock(s.clock.autoAt))}
            <RefreshAt at={s.clock.autoAt} />
          </p>
        )}
        {s.timecard.needed && !s.timecard.at && (
          <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--warn)" }}>{t.timecardBeforeOut}</p>
        )}
        <Link href="/driver/check" className="drv-cta press">
          {t.clockOut}
          <Ic d={D.arrow} size={18} />
        </Link>
      </section>
    );
  }

  const c = s.check;
  const photos = c?.photos.length ?? 0;
  // The six photos only when the rule asks for them today (Settings → Van check).
  const withPhotos = c ? c.withPhotos : s.photos.needed;
  const reason = c ? c.photosReason : s.photos.reason;
  const steps = [
    { title: t.stepScan, sub: c ? t.scanned(showPlate(c.plate)) : t.stepScanSub, done: Boolean(c), d: D.scan },
    ...(withPhotos
      ? [
          {
            title: t.stepPhotos,
            sub: c?.completedAt ? t.photosTaken(6) : photos ? t.photosTaken(photos) : reason ? t.photosWhy[reason] : t.stepPhotosSub,
            done: Boolean(c?.completedAt),
            d: D.camera,
          },
        ]
      : []),
    { title: t.stepClock, sub: t.stepClockSub, done: false, d: D.clock },
  ];
  const current = steps.findIndex((x) => !x.done);
  return (
    <section className="glass" style={card}>
      <div>
        <h2 style={h2}>{t.beforeTitle}</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 3 }}>{withPhotos ? t.beforeBody : t.beforeBodyQr}</p>
      </div>
      <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
        {steps.map((x, i) => (
          <li key={x.title} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 16, background: "var(--field)" }}>
            <span
              aria-hidden="true"
              style={{
                ...stepIcon,
                background: x.done ? "#D4F25A" : i === current ? "#063A1F" : "var(--chip)",
                color: x.done ? "#1B2A06" : i === current ? "#D4F25A" : "var(--text2)",
              }}
            >
              <Ic d={x.done ? D.check : x.d} size={18} style={x.done ? { strokeWidth: 2.6 } : undefined} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{x.title}</div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>{x.sub}</div>
            </div>
            <span style={{ font: `500 11px ${F.mono}`, color: "var(--muted)" }}>{`0${i + 1}`}</span>
          </li>
        ))}
      </ol>
      <Link href="/driver/check" className="drv-cta press">
        {current === steps.length - 1 ? t.goClockIn : c ? t.continueCheck : t.startCheck}
        <Ic d={D.arrow} size={18} />
      </Link>
    </section>
  );
}

const stepIcon: CSSProperties = { width: 36, height: 36, borderRadius: 12, flex: "none", display: "grid", placeItems: "center" };
