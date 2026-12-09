"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import type { DriverBreak, DriverTodayShift } from "@/lib/supabase/driver";
import { nlClock, showPlate } from "@/lib/van-check";
import { explain } from "../check/errors";
import { Elapsed } from "./elapsed";
import { D, Ic } from "./icons";
import { RefreshAt } from "./refresh-at";
import { askedPhotos, BREAK_AFTER_MIN, breakMinutes, openBreak, shiftSteps, type StepKey, type StepState } from "./steps";
import { card, h2, muted } from "./styles";
import { TimecardCard } from "./timecard";

const ICON: Record<StepKey, string> = {
  qr: D.scan,
  photos: D.camera,
  damage: D.warn,
  clockIn: D.clock,
  break: D.coffee,
  timecard: D.doc,
  clockOut: D.stop,
};

/** The time now, every 20 seconds; null until the page has loaded (no server/client mismatch). */
function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 20_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  return now;
}

/**
 * Today: the steps of the shift as one guided list. The step to do now stands
 * out with its button; done steps are ticked; later ones wait, dimmed. When
 * a step is done the list moves on by itself: the next step is highlighted
 * and scrolled to. The break is optional: while clocked in it can be started
 * (and ended) right here, but the steps never wait for it.
 */
export function ShiftSteps({ shift, title: heading, head }: { shift: DriverTodayShift; title?: string; head?: ReactNode }) {
  const tAll = useT("driverApp");
  const t = tAll.today;
  const router = useRouter();
  const now = useNow();
  // The breaks from a tap here, until the page's data has them (a new array then).
  const [mine, setMine] = useState<{ base: DriverBreak[] | null; breaks: DriverBreak[] } | null>(null);
  const serverBreaks = shift.clock?.breaks ?? null;
  const breaks = mine && mine.base === serverBreaks ? mine.breaks : serverBreaks;
  const [timecardAt, setTimecardAt] = useState<string | null>(null);
  const s: DriverTodayShift = {
    ...shift,
    clock: shift.clock && { ...shift.clock, breaks },
    timecard: { ...shift.timecard, at: shift.timecard.at ?? timecardAt },
  };
  const steps = shiftSteps(s);
  const doneCount = steps.filter((x) => x.state === "done").length;
  const current = steps.find((x) => x.state === "now" || x.state === "running")?.key ?? null;
  const clock = s.clock;
  const running = openBreak(breaks);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Moving on: bring the new current step into view (not on the first render).
  const nowRef = useRef<HTMLLIElement>(null);
  const shown = useRef(current);
  useEffect(() => {
    if (shown.current === current) return;
    shown.current = current;
    nowRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [current]);

  const breakCall = async (fn: "driver_break_start" | "driver_break_end") => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const { data, error: err } = await createDriverBrowserClient().rpc(fn, { shift: s.id });
    setBusy(false);
    if (err) {
      setError(explain(err, tAll.check.errors));
      router.refresh();
      return;
    }
    navigator.vibrate?.(20);
    setMine({ base: serverBreaks, breaks: (data as DriverBreak[]) ?? [] });
    router.refresh();
  };

  const photos = askedPhotos(s.plan, s.check);
  const c = s.check;
  // 5½ hours clocked today (this shift and earlier ones) without any break.
  const breakDue = Boolean(
    clock &&
      !clock.out &&
      !breaks?.length &&
      s.earlier.breakMinutes === 0 &&
      now !== null &&
      now - new Date(clock.in).getTime() + s.earlier.workedMinutes * 60_000 > BREAK_AFTER_MIN * 60_000,
  );
  const breakText = (list: DriverBreak[]) =>
    `${list.map((b) => `${nlClock(b.start)}–${b.end ? nlClock(b.end) : "…"}`).join(", ")} · ${breakMinutes(list, now ?? 0)} ${tAll.check.minutes}`;

  const title: Record<StepKey, string> = {
    qr: t.stepQr,
    photos: t.stepPhotos(photos.length),
    damage: t.stepDamage,
    clockIn: t.stepClockIn,
    break: t.stepBreak,
    timecard: t.stepTimecard,
    clockOut: t.stepClockOut,
  };

  const sub = (key: StepKey, state: StepState): string => {
    switch (key) {
      case "qr":
        return state === "done" && c ? t.scanned(showPlate(c.plate)) : s.plan.qr ? t.why[s.plan.qr] : t.stepQrSub;
      case "photos": {
        const taken = c ? photos.filter((k) => c.photos.includes(k)).length : 0;
        if (state === "done") return t.photosTaken(photos.length, photos.length);
        if (taken) return t.photosTaken(taken, photos.length);
        const names = photos.map((k) => tAll.check.kinds[k]).join(", ");
        const why = photos.map((k) => s.plan[k]).find(Boolean);
        return why ? `${names} · ${t.why[why]}` : names;
      }
      case "damage":
        if (state === "done") return c?.damage ? t.damageReported : c?.damage === false ? t.noDamage : t.checkDone;
        return t.stepDamageSub;
      case "clockIn":
        // No planned times on Today: only what was clocked.
        return clock ? t.clockedInAt(nlClock(clock.in)) : t.stepClockInSub;
      case "break":
        if (running) return t.onBreak(nlClock(running.start));
        if (breaks?.length) return breakText(breaks);
        if (clock?.out) return t.noBreak;
        return breakDue ? t.breakDue : t.stepBreakSub;
      case "timecard":
        return s.timecard.at ? t.timecardSent(nlClock(s.timecard.at)) : t.stepTimecardSub;
      case "clockOut":
        return clock?.out ? nlClock(clock.out) : t.stepClockOutSub;
    }
  };

  // The check screen for this shift (the driver may have more than one today).
  const href = `/driver/check?shift=${s.id}`;
  const go = (to: string, label: string, icon: string = D.arrow) => (
    <Link href={to} className="drv-cta press">
      {label}
      <Ic d={icon} size={18} />
    </Link>
  );

  const action = (key: StepKey, state: StepState): ReactNode => {
    if (state !== "now" && state !== "running" && state !== "optional") return null;
    switch (key) {
      case "qr":
        return go(href, t.goQr, D.qr);
      case "photos":
        return go(href, t.goPhotos, D.camera);
      case "damage":
        return go(href, t.goDamage);
      case "clockIn":
        return go(href, t.goClockIn, D.power);
      case "break":
        return running ? (
          <>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
              <span style={{ fontSize: 13, color: "var(--muted)" }}>{t.breakFor}</span>
              <span style={{ font: `700 26px ${F.mono}` }}>
                <Elapsed since={running.start} />
              </span>
            </div>
            <button type="button" className="drv-cta press" disabled={busy} onClick={() => void breakCall("driver_break_end")}>
              {busy ? <span className="drv-spin" /> : <Ic d={D.play} size={18} />}
              {t.endBreak}
            </button>
          </>
        ) : (
          <>
            {/* Optional: a quieter button than the step to do (unless the break is due). */}
            <button
              type="button"
              className={breakDue ? "drv-cta press" : "press"}
              disabled={busy}
              onClick={() => void breakCall("driver_break_start")}
              style={breakDue ? undefined : optionalBtn}
            >
              {busy ? <span className="drv-spin" /> : <Ic d={D.coffee} size={18} />}
              {t.startBreak}
            </button>
            <p style={{ ...muted, fontSize: 12, margin: 0, textAlign: "center" }}>{t.breakNotRequired}</p>
          </>
        );
      case "timecard":
        return (
          <TimecardCard
            shiftId={s.id}
            sentAt={s.timecard.at}
            replaceable
            onSent={(at) => {
              setTimecardAt(at);
              router.refresh();
            }}
          />
        );
      case "clockOut":
        return go(href, t.goClockOut, D.stop);
    }
  };

  return (
    <section className="glass" style={{ ...card, gap: 14 }} aria-labelledby={head ? undefined : "drv-steps"} aria-label={head ? (heading ?? t.stepsTitle) : undefined}>
      {/* The route and van on top (Today), then the steps in the same card. */}
      {head}
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          {!head && (
            <h2 id="drv-steps" style={h2}>
              {heading ?? t.stepsTitle}
            </h2>
          )}
          <p style={{ ...muted, fontSize: 13, marginTop: head ? 0 : 3 }}>{current ? t.stepsBody : t.stepsAllDone}</p>
        </div>
        <span style={{ font: `600 12px ${F.mono}`, color: "var(--muted)", flex: "none" }}>{t.stepsDone(doneCount, steps.length)}</span>
      </div>
      <div aria-hidden="true" style={{ display: "grid", gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`, gap: 4 }}>
        {steps.map((x) => (
          <span
            key={x.key}
            style={{
              height: 5,
              borderRadius: 4,
              background: x.state === "done" ? "var(--bar)" : x.state === "todo" || x.state === "optional" ? "var(--chip)" : "#D4F25A",
              transition: "background 300ms ease",
            }}
          />
        ))}
      </div>

      {clock && !clock.out && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "10px 12px", borderRadius: 14, background: "var(--field)" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600 }}>
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: running ? "var(--warn)" : "var(--dot, #00A651)" }} />
            {running ? t.onBreakShort : t.onShift}
          </span>
          <span style={{ font: `700 18px ${F.mono}` }}>
            <Elapsed since={clock.in} />
          </span>
        </div>
      )}

      <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
        {steps.map((x, i) => {
          const active = x.state === "now" || x.state === "running";
          const optional = x.state === "optional";
          const done = x.state === "done";
          const warn = x.key === "break" && breakDue && (active || optional);
          const act = action(x.key, x.state);
          // Clocked in: clocking out stays at hand, also before it is the step to do.
          const quickOut = x.key === "clockOut" && x.state === "todo" && clock && !clock.out;
          return (
            <li
              key={x.key}
              ref={active ? nowRef : undefined}
              aria-current={active ? "step" : undefined}
              className={active ? "drv-pop" : undefined}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                padding: active ? "14px 14px 16px" : "10px 12px",
                borderRadius: 18,
                background: active ? "var(--glass)" : "var(--field)",
                border: active || warn ? `2px solid ${warn ? "var(--warn)" : "var(--green)"}` : "2px solid transparent",
                boxShadow: active ? "0 16px 34px -22px rgba(6,58,31,.7)" : undefined,
                opacity: x.state === "todo" ? 0.6 : 1,
                transition: "opacity 300ms ease",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span
                  aria-hidden="true"
                  className={active ? "drv-step-pulse" : undefined}
                  style={{
                    ...stepIcon,
                    width: active ? 42 : 36,
                    height: active ? 42 : 36,
                    background: done ? "#D4F25A" : active ? "#063A1F" : "var(--chip)",
                    color: done ? "#1B2A06" : active ? "#D4F25A" : "var(--text2)",
                  }}
                >
                  <Ic d={done ? D.check : ICON[x.key]} size={active ? 20 : 18} style={done ? { strokeWidth: 2.6 } : undefined} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: active ? 17 : 15, fontWeight: active ? 700 : 600 }}>{title[x.key]}</div>
                  <div style={{ fontSize: 12, color: warn ? "var(--warn)" : "var(--muted)", fontWeight: warn ? 700 : 500, marginTop: 1 }}>
                    {sub(x.key, x.state)}
                  </div>
                </div>
                {active ? (
                  <span style={{ font: `700 10px ${F.mono}`, letterSpacing: ".1em", padding: "4px 8px", borderRadius: 8, background: "#063A1F", color: "#D4F25A" }}>
                    {x.state === "running" ? t.badgeRunning : t.badgeNow}
                  </span>
                ) : optional ? (
                  <span style={{ font: `700 10px ${F.mono}`, letterSpacing: ".1em", padding: "3px 7px", borderRadius: 8, border: "1px solid var(--line)", color: "var(--muted)" }}>
                    {t.badgeOptional}
                  </span>
                ) : quickOut ? (
                  <Link href={href} style={{ fontSize: 13, fontWeight: 600, minHeight: 32, display: "inline-flex", alignItems: "center" }}>
                    {t.goClockOut}
                  </Link>
                ) : (
                  <span style={{ font: `500 11px ${F.mono}`, color: "var(--muted)" }}>{String(i + 1).padStart(2, "0")}</span>
                )}
              </div>
              {act}
              {active && error && (
                <p role="alert" style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--crit)" }}>
                  {error}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {clock && !clock.out && clock.autoAt && (
        <p style={{ ...muted, fontSize: 12, margin: 0 }}>
          {t.autoAt(nlClock(clock.autoAt))}
          <RefreshAt at={clock.autoAt} />
        </p>
      )}
    </section>
  );
}

const stepIcon: CSSProperties = { borderRadius: 12, flex: "none", display: "grid", placeItems: "center" };

/** Start break while it is optional: an outlined button, not the green one. */
const optionalBtn: CSSProperties = {
  height: 46,
  borderRadius: 14,
  border: "1px solid var(--line)",
  background: "var(--glass)",
  color: "var(--text)",
  font: `600 15px ${F.body}`,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  cursor: "pointer",
};
