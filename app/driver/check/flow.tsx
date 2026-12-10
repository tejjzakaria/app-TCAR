"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import type { DriverBreak, DriverCheck, DriverClock, DriverTodayShift } from "@/lib/supabase/driver";
import { nlClock, showPlate } from "@/lib/van-check";
import { Elapsed } from "../_ui/elapsed";
import { D, Ic } from "../_ui/icons";
import { RefreshAt } from "../_ui/refresh-at";
import { SlideButton } from "../_ui/slide-button";
import { muted } from "../_ui/styles";
import { askedPhotos, asksDamage, asksQr, breakMinutes, openBreak } from "../_ui/steps";
import { TimecardCard } from "../_ui/timecard";
import { DamageStep } from "./damage-step";
import { explain } from "./errors";
import { PhotosStep } from "./photos-step";
import { checkFromResult, ScanStep, type StartResult, type VanInfo } from "./scan-step";

export type CheckT = Messages<"driverApp">["check"];
/** begin: starting the check for the planned van when the QR scan is not asked today. */
type Step = "begin" | "scan" | "photos" | "damage" | "clock";

export const h1: CSSProperties = { margin: 0, font: `700 26px ${F.display}`, letterSpacing: "-.03em" };
export const intro: CSSProperties = { ...muted, marginTop: 6 };
export const errorBox: CSSProperties = {
  margin: 0,
  padding: "10px 12px",
  borderRadius: 14,
  background: "var(--crit-bg)",
  color: "var(--crit)",
  fontSize: 14,
  fontWeight: 600,
};

/**
 * The van check, then clocking in; later the running shift and clocking out.
 * Only the steps today's rules ask (Settings → Van check): the QR scan, the
 * photos, the damage question. Each step moves on to the next by itself.
 */
/** Another of today's shifts, not done yet: offered once this one is clocked out. */
export type NextShift = { id: string; label: string; startsAt: string | null };

export function CheckFlow({ shift, firstName, next = null }: { shift: DriverTodayShift; firstName: string; next?: NextShift | null }) {
  const t = useT("driverApp").check;
  const router = useRouter();
  // A check without the scan for a van the office has since changed is made again (begin).
  const stale = shift.check?.method === "planned" && shift.vehicle !== null && shift.check.plate !== shift.vehicle;
  const [check, setCheck] = useState<DriverCheck | null>(stale ? null : shift.check);
  const [info, setInfo] = useState<VanInfo | null>(null);
  const [local, setClock] = useState<DriverClock | null>(shift.clock);
  // The server's clock once a refresh brings it: it knows when the automatic
  // clock-out is due, or that it happened. Until then what this screen did.
  const clock = shift.clock && (!local || shift.clock.out || !local.out) ? shift.clock : local;

  const nextAfter = useCallback(
    (c: DriverCheck): Step =>
      c.completedAt
        ? "clock"
        : askedPhotos(shift.plan, c).some((k) => !c.photos.includes(k)) || !asksDamage(shift.plan, c)
          ? "photos"
          : "damage",
    [shift.plan],
  );
  const [step, setStep] = useState<Step>(() => {
    const c = stale ? null : shift.check;
    if (!c) return asksQr(shift.plan, null) ? "scan" : "begin";
    return nextAfter(c);
  });
  // The office changed the van after the check: back to the camera for the new one.
  const [rescan, setRescan] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bumped by "Try again" to start the check once more.
  const [attempt, setAttempt] = useState(0);
  // Came back to an earlier step: it does not move on by itself again until something changes there.
  const [cameBack, setCameBack] = useState(false);

  // No QR scan today: the check starts for the planned van by itself.
  useEffect(() => {
    if (step !== "begin" || clock) return;
    let gone = false;
    void (async () => {
      const { data, error: err } = await createDriverBrowserClient().rpc("driver_van_check_begin", { shift: shift.id });
      if (gone) return;
      if (err) {
        if (/Scan the QR/i.test(err.message ?? "") || err.code === "PGRST202") setStep("scan");
        else setError(explain(err, t.errors));
        return;
      }
      const c = checkFromResult(data as StartResult, null);
      setCheck(c);
      setStep(nextAfter(c));
    })();
    return () => {
      gone = true;
    };
  }, [step, clock, shift.id, t.errors, nextAfter, attempt]);

  // Finishes the check: the photos are in, the damage question answered (or not asked).
  const finish = useCallback(
    async (damage: boolean | null, note: string | null) => {
      if (!check || busy) return;
      setBusy(true);
      setError(null);
      const { data, error: err } = await createDriverBrowserClient().rpc("driver_van_check_finish", {
        check_id: check.id,
        damage,
        note: damage ? note : null,
      });
      setBusy(false);
      if (err) return setError(explain(err, t.errors));
      setCheck((c) => c && { ...c, damage, damageNote: damage ? note : null, completedAt: data as string });
      setStep("clock");
    },
    [check, busy, t.errors],
  );

  if (clock) {
    return (
      <main className="drv-main bare">
        {clock.out ? (
          <ShiftDone shift={shift} clock={clock} firstName={firstName} t={t} next={next} />
        ) : (
          <OnShift shift={shift} check={check} clock={clock} firstName={firstName} t={t} onOut={setClock} />
        )}
      </main>
    );
  }

  const kinds = askedPhotos(shift.plan, check);
  const damageAsked = asksDamage(shift.plan, check);
  const qrAsked = check ? check.method === "qr" : asksQr(shift.plan, null);
  const order: Step[] = [
    ...(qrAsked || step === "scan" ? (["scan"] as const) : []),
    ...(kinds.length ? (["photos"] as const) : []),
    ...(damageAsked ? (["damage"] as const) : []),
    "clock",
  ];
  const total = order.length;
  const n = step === "begin" ? 1 : Math.max(1, order.indexOf(step) + 1);
  const prev = step === "begin" ? null : (order[order.indexOf(step) - 1] ?? null);
  const back = prev ? () => (setError(null), setCameBack(true), setStep(prev)) : null;

  return (
    <main className="drv-main bare">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        {back ? (
          <button type="button" aria-label={t.back} onClick={back} className="glass press" style={backBtn}>
            <Ic d={D.left} />
          </button>
        ) : (
          <Link href="/driver" aria-label={t.back} className="glass press" style={backBtn}>
            <Ic d={D.left} />
          </Link>
        )}
        <div style={{ fontSize: 16, fontWeight: 700 }}>{t.title}</div>
        <span style={{ font: `500 11px ${F.mono}`, letterSpacing: ".12em", color: "var(--muted)", width: 44, textAlign: "right" }}>
          {t.step(n, total)}
        </span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))`, gap: 6 }} aria-hidden="true">
        {Array.from({ length: total }, (_, i) => i + 1).map((i) => (
          <span
            key={i}
            style={{ height: 5, borderRadius: 4, background: i <= n ? "var(--bar)" : "var(--chip)", transition: "background 300ms ease" }}
          />
        ))}
      </div>

      {step === "begin" &&
        (error ? (
          <>
            <p role="alert" style={errorBox}>
              {error}
            </p>
            <button type="button" className="drv-cta press" onClick={() => (setError(null), setAttempt((x) => x + 1))}>
              {t.tryAgain}
            </button>
          </>
        ) : (
          <p style={{ ...intro, display: "flex", alignItems: "center", gap: 10, padding: "40px 0", justifyContent: "center" }}>
            <span className="drv-spin" /> {t.startingCheck}
          </p>
        ))}
      {step === "scan" && (
        <ScanStep
          shift={shift}
          check={check}
          info={info}
          rescan={rescan}
          t={t}
          next={check ? nextAfter(check) : null}
          onStarted={(c, i) => {
            setCheck(c);
            setInfo(i);
            setRescan(false);
          }}
          onContinue={() => check && setStep(nextAfter(check))}
        />
      )}
      {step === "photos" && check && (
        <>
          <PhotosStep
            key={check.id}
            check={check}
            kinds={kinds}
            t={t}
            onChange={(photos) => setCheck((c) => c && { ...c, photos })}
            auto={!cameBack}
            onAllTaken={() => (damageAsked ? (setCameBack(false), setStep("damage")) : void finish(null, null))}
          />
          {busy && (
            <p style={{ ...intro, display: "flex", alignItems: "center", gap: 10, justifyContent: "center" }}>
              <span className="drv-spin" /> {t.finishing}
            </p>
          )}
          {error && (
            <>
              <p role="alert" style={errorBox}>
                {error}
              </p>
              {!damageAsked && (
                <button type="button" className="drv-cta press" disabled={busy} onClick={() => void finish(null, null)}>
                  {t.tryAgain}
                </button>
              )}
            </>
          )}
        </>
      )}
      {step === "damage" && check && (
        <DamageStep t={t} initialNote={check.damageNote} busy={busy} error={error} onAnswer={(damage, note) => void finish(damage, note)} />
      )}
      {step === "clock" && check && (
        <ClockIn
          shift={shift}
          check={check}
          t={t}
          onIn={() => router.replace("/driver")}
          onRescan={() => {
            setRescan(true);
            setStep("scan");
          }}
        />
      )}
    </main>
  );
}

const linkBtn: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  width: "100%",
  marginTop: 14,
  padding: "6px 0",
  border: 0,
  background: "transparent",
  color: "var(--green)",
  font: `600 14px ${F.body}`,
  cursor: "pointer",
};

const backBtn: CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 14,
  display: "grid",
  placeItems: "center",
  color: "var(--text)",
  border: "1px solid var(--glass-line)",
  cursor: "pointer",
  padding: 0,
};

/** A line with a round tick (or warning) in the summary cards. */
export function SumRow({ title, sub, warn }: { title: string; sub: string; warn?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <span
        aria-hidden="true"
        style={{
          width: 32,
          height: 32,
          borderRadius: "50%",
          flex: "none",
          display: "grid",
          placeItems: "center",
          background: warn ? "var(--warn-bg)" : "var(--ok-bg)",
          color: warn ? "var(--warn)" : "var(--ok)",
        }}
      >
        <Ic d={warn ? D.warn : D.check} size={16} style={{ strokeWidth: warn ? 2.2 : 2.6 }} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{title}</span>
        <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{sub}</span>
      </span>
    </div>
  );
}

/** The last step: the summary, the time now, and the slider that clocks in. */
function ClockIn({
  shift,
  check,
  t,
  onIn,
  onRescan,
}: {
  shift: DriverTodayShift;
  check: DriverCheck;
  t: CheckT;
  onIn: (at: string) => void;
  onRescan: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [vanChanged, setVanChanged] = useState(false);
  const kinds = askedPhotos(shift.plan, check);

  const clockIn = async () => {
    setError(null);
    const { data, error: err } = await createDriverBrowserClient().rpc("driver_clock_in", { shift: shift.id });
    if (err) {
      setError(explain(err, t.errors));
      setVanChanged(/planned van changed/i.test(err.message ?? ""));
      return false;
    }
    // On to Today: the next step is highlighted, the optional break is at hand.
    onIn(data as string);
    return true;
  };

  return (
    <>
      <div>
        <h1 style={h1}>{t.readyTitle}</h1>
        <p style={intro}>{t.readyBody}</p>
      </div>
      <div className="glass" style={{ borderRadius: 24, padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
        <SumRow
          title={check.method === "planned" ? t.sumVanPlanned(showPlate(check.plate)) : t.sumVan(showPlate(check.plate))}
          sub={check.method === "planned" ? t.sumVanPlannedSub : check.matched ? t.sumVanMatched(shift.route) : t.sumVanOther}
          warn={!check.matched}
        />
        {kinds.length > 0 && <SumRow title={t.sumPhotosN(kinds.length)} sub={t.sumPhotosSub} />}
        {check.items.includes("damage") && (
          <SumRow
            title={check.damage ? t.sumDamage : t.sumNoDamage}
            sub={check.damage ? (check.damageNote ?? "") : t.sumPhotosSub}
            warn={Boolean(check.damage)}
          />
        )}
        {!kinds.length && !check.items.includes("damage") && <SumRow title={t.sumNoPhotos} sub={t.sumNoPhotosSub} />}
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: "12px 0 4px" }}>
        <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.timeNow}</span>
        <NowClock />
        {shift.startsAt && <span style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>{t.startsAt(shift.startsAt)}</span>}
      </div>
      {error && (
        <p role="alert" style={errorBox}>
          {error}
        </p>
      )}
      <div style={{ marginTop: "auto" }}>
        {vanChanged ? (
          <button type="button" className="drv-cta press" onClick={onRescan}>
            <Ic d={D.qr} size={18} />
            {t.scanNewVan}
          </button>
        ) : (
          <>
            <SlideButton
              label={t.slideClockIn}
              releaseLabel={t.releaseClockIn}
              busyLabel={t.clockingIn}
              hint={t.slideHint}
              icon={D.power}
              onComplete={clockIn}
            />
            {/* Before clock-in the driver may still take another van: scanning it asks to switch. */}
            <button type="button" onClick={onRescan} style={linkBtn}>
              <Ic d={D.qr} size={16} />
              {t.otherVanLink}
            </button>
          </>
        )}
      </div>
    </>
  );
}

/** The time now, under "Clock in" (blank until the page has loaded). */
function NowClock() {
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setNow(nlClock(new Date()));
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  return (
    <span style={{ font: `700 44px ${F.display}`, letterSpacing: "-.03em", minHeight: 54 }} suppressHydrationWarning>
      {now ?? ""}
    </span>
  );
}

/** Usual break by Dutch rules: 30 min past 5½ hours, 45 min past 10. */
function usualBreak(minutes: number) {
  return minutes > 600 ? 45 : minutes > 330 ? 30 : 0;
}

/** Clocked in: the running time, the route and van, and clocking out with the break. */
function OnShift({
  shift,
  check,
  clock,
  firstName,
  t,
  onOut,
}: {
  shift: DriverTodayShift;
  check: DriverCheck | null;
  clock: DriverClock;
  firstName: string;
  t: CheckT;
  onOut: (c: DriverClock) => void;
}) {
  const router = useRouter();
  const tc = useT("driverApp").timecard;
  const [changing, setChanging] = useState(false);
  // A FedEx shift: the timecard is sent before the slider clocks out (the database refuses too).
  const [sentHere, setSentHere] = useState<string | null>(null);
  const timecardAt = sentHere ?? shift.timecard.at;
  const blocked = shift.timecard.needed && !timecardAt;
  // The break the driver picked; until then 0 (the break is optional). Only
  // without the break buttons (before migration 20261209170000): the usual one.
  const [picked, setPicked] = useState<number | null>(null);
  const [other, setOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const usual = useUsualBreak(clock.in, shift.earlier);
  // Breaks taken with Start/End break: they are the break (the database counts them).
  const breaks = clock.breaks;
  const recorded = Boolean(breaks?.length);
  const running = openBreak(breaks);
  const nowMs = useNowMs();
  const pause = recorded ? 0 : other.trim() ? Number(other.trim()) : (picked ?? (breaks ? 0 : usual));

  const clockOut = async () => {
    if (blocked) {
      setError(t.errors.timecardFirst);
      return false;
    }
    if (!Number.isInteger(pause) || pause < 0 || pause > 600) {
      setError(t.errors.breakInvalid);
      return false;
    }
    setError(null);
    const { data, error: err } = await createDriverBrowserClient().rpc("driver_clock_out", { shift: shift.id, break_minutes: pause });
    if (err) {
      setError(explain(err, t.errors));
      // Clocked out automatically meanwhile: show that.
      if (/automatically/i.test(err.message ?? "")) router.refresh();
      return false;
    }
    const r = data as { in: string; out: string; break_minutes: number; auto?: boolean; breaks?: DriverBreak[] };
    onOut({ in: r.in, out: r.out, breakMinutes: r.break_minutes, auto: r.auto ?? false, autoAt: null, breaks: r.breaks ?? breaks });
    // Stay on this shift (without ?shift= the page would move on to the next one).
    router.replace(`/driver/check?shift=${shift.id}`);
    return true;
  };

  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 14, padding: "24px 0 8px" }}>
        <span
          aria-hidden="true"
          style={{
            width: 104,
            height: 104,
            borderRadius: "50%",
            display: "grid",
            placeItems: "center",
            background: "#063A1F",
            color: "#D4F25A",
            boxShadow: "0 0 0 12px var(--tint)",
          }}
        >
          <Ic d={D.clock} size={46} style={{ strokeWidth: 2 }} />
        </span>
        <h1 style={{ ...h1, marginTop: 8 }}>{t.clockedTitle}</h1>
        <p style={{ margin: 0, fontSize: 15, color: "var(--muted)" }}>{t.clockedBody(nlClock(clock.in), firstName)}</p>
      </div>
      <div
        className="glass"
        style={{ borderRadius: 24, padding: 18, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}
      >
        <Stat label={t.timeOnShift}>
          <span style={{ font: `700 24px ${F.mono}` }}>
            <Elapsed since={clock.in} />
          </span>
        </Stat>
        <Stat label={t.route}>{shift.route ?? shift.district}</Stat>
        <Stat label={t.van}>
          <span style={{ font: `700 18px ${F.mono}` }}>{check ? showPlate(check.plate) : "–"}</span>
        </Stat>
        <Stat label={t.plannedFinish}>{shift.endsAt ?? "–"}</Stat>
      </div>
      {clock.autoAt && (
        <p style={{ ...muted, fontSize: 13, margin: 0, textAlign: "center" }}>
          {t.autoAt(nlClock(clock.autoAt))}
          <RefreshAt at={clock.autoAt} />
        </p>
      )}

      {shift.timecard.needed && (
        <TimecardCard
          shiftId={shift.id}
          sentAt={timecardAt}
          replaceable
          onSent={(at) => {
            setSentHere(at);
            setError(null);
          }}
        />
      )}

      {recorded && breaks ? (
        <section className="glass" style={{ borderRadius: 24, padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.breakLabel}</div>
            <div style={{ font: `700 18px ${F.display}` }}>{nowMs === null ? "–" : `${breakMinutes(breaks, nowMs)} ${t.minutes}`}</div>
          </div>
          {breaks.map((b) => (
            <div key={b.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
              <span>{`${nlClock(b.start)} – ${b.end ? nlClock(b.end) : t.breakNow}`}</span>
            </div>
          ))}
          <p style={{ ...muted, fontSize: 12, margin: 0 }}>{running ? t.breakEndsAtOut : t.breaksRecorded}</p>
        </section>
      ) : (
        <section className="glass" style={{ borderRadius: 24, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          {breaks && <p style={{ ...muted, fontSize: 13, margin: 0 }}>{t.noBreakRecorded}</p>}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.breakLabel}</div>
              <div style={{ font: `700 18px ${F.display}`, marginTop: 2 }}>{Number.isInteger(pause) ? `${pause} ${t.minutes}` : "–"}</div>
            </div>
            <button
              type="button"
              className="press"
              aria-expanded={changing}
              onClick={() => setChanging(!changing)}
              style={{
                height: 40,
                padding: "0 14px",
                borderRadius: 12,
                border: "1px solid var(--line)",
                background: "var(--field)",
                color: "var(--text)",
                font: `600 14px ${F.body}`,
                cursor: "pointer",
              }}
            >
              {changing ? t.done : t.change}
            </button>
          </div>
          {changing && (
            <>
              <p style={{ ...muted, fontSize: 13 }}>{t.breakBody}</p>
              <div
                role="radiogroup"
                aria-label={t.breakTitle}
                style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 6 }}
              >
                {[0, 15, 30, 45, 60].map((m) => {
                  const on = !other.trim() && pause === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className="press"
                      onClick={() => {
                        setPicked(m);
                        setOther("");
                      }}
                      style={{
                        height: 48,
                        borderRadius: 14,
                        cursor: "pointer",
                        border: on ? "2px solid var(--green)" : "1px solid var(--line)",
                        background: on ? "var(--tint)" : "var(--field)",
                        color: "var(--text)",
                        font: `700 15px ${F.body}`,
                      }}
                    >
                      {m}
                      <span style={{ display: "block", fontSize: 10, fontWeight: 500, color: "var(--muted)" }}>{t.minutes}</span>
                    </button>
                  );
                })}
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, fontWeight: 600 }}>
                {t.otherMinutes}
                <input
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={other}
                  onChange={(e) => setOther(e.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
                  placeholder="–"
                  style={{
                    width: 90,
                    height: 44,
                    padding: "0 12px",
                    borderRadius: 12,
                    border: "1px solid var(--line)",
                    background: "var(--field)",
                    color: "var(--text)",
                    font: `700 16px ${F.mono}`,
                  }}
                />
                <span style={{ color: "var(--muted)", fontWeight: 500 }}>{t.minutes}</span>
              </label>
            </>
          )}
        </section>
      )}

      {error && (
        <p role="alert" style={errorBox}>
          {error}
        </p>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: "auto" }}>
        <SlideButton
          label={blocked ? tc.slideBlocked : t.slideClockOut}
          releaseLabel={t.releaseClockOut}
          busyLabel={t.clockingOut}
          hint={t.slideHint}
          icon={blocked ? D.lock : D.stop}
          disabled={blocked}
          onComplete={clockOut}
        />
        <Link href="/driver" className="drv-btn2 press">
          {t.backToToday}
        </Link>
      </div>
    </>
  );
}

/** The time now, every half minute; null until the page has loaded. */
function useNowMs() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  return now;
}

/**
 * The usual break for the time since clocking in, kept current every half
 * minute. It counts the whole day: time and breaks of today's earlier shifts.
 */
function useUsualBreak(since: string, earlier: DriverTodayShift["earlier"]) {
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setMinutes((Date.now() - new Date(since).getTime()) / 60000);
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [since]);
  return minutes === null ? 0 : Math.max(0, usualBreak(minutes + earlier.workedMinutes) - earlier.breakMinutes);
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{label}</div>
      <div style={{ font: `700 20px ${F.display}`, marginTop: 4, overflowWrap: "anywhere" }}>{children}</div>
    </div>
  );
}

/** Clocked out: what was worked. */
function ShiftDone({ shift, clock, firstName, t, next }: { shift: DriverTodayShift; clock: DriverClock; firstName: string; t: CheckT; next: NextShift | null }) {
  const minutes = Math.max(
    0,
    Math.round((new Date(clock.out!).getTime() - new Date(clock.in).getTime()) / 60000) - (clock.breakMinutes ?? 0),
  );
  const hours = `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 14, padding: "24px 0 8px" }}>
        <span
          aria-hidden="true"
          style={{
            width: 104,
            height: 104,
            borderRadius: "50%",
            display: "grid",
            placeItems: "center",
            background: "#D4F25A",
            color: "#1B2A06",
            boxShadow: "0 0 0 12px rgba(212,242,90,.25)",
          }}
        >
          <Ic d={D.check} size={48} style={{ strokeWidth: 2.6 }} />
        </span>
        <h1 style={{ ...h1, marginTop: 8 }}>{clock.auto ? t.autoDoneTitle : t.doneTitle}</h1>
        <p style={{ margin: 0, fontSize: 15, color: "var(--muted)" }}>
          {clock.auto ? t.autoDoneBody(nlClock(clock.out!)) : t.doneBody(hours, firstName)}
        </p>
      </div>
      <div
        className="glass"
        style={{ borderRadius: 24, padding: 18, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}
      >
        <Stat label={t.clockedIn}>{nlClock(clock.in)}</Stat>
        <Stat label={t.clockedOut}>{nlClock(clock.out!)}</Stat>
        <Stat label={t.breakLabel}>{`${clock.breakMinutes ?? 0} ${t.minutes}`}</Stat>
        <Stat label={t.route}>{shift.route ?? shift.district}</Stat>
      </div>
      {shift.timecard.needed && <TimecardCard shiftId={shift.id} sentAt={shift.timecard.at} replaceable={false} after />}
      {next ? (
        <>
          <div className="glass" style={{ borderRadius: 24, padding: 18, display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.nextTitle}</div>
            <div style={{ font: `700 20px ${F.display}`, overflowWrap: "anywhere" }}>{t.nextBody(next.label, next.startsAt)}</div>
          </div>
          <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
            <Link href={`/driver/check?shift=${next.id}`} className="drv-cta press">
              {t.startNext(next.label)}
              <Ic d={D.arrow} size={18} />
            </Link>
            <Link href="/driver" className="drv-btn2 press">
              {t.backToToday}
            </Link>
          </div>
        </>
      ) : (
        <Link href="/driver" className="drv-cta press" style={{ marginTop: "auto" }}>
          {t.backToToday}
        </Link>
      )}
    </>
  );
}
