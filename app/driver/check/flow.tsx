"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import type { DriverCheck, DriverClock, DriverTodayShift } from "@/lib/supabase/driver";
import { nlClock, showPlate } from "@/lib/van-check";
import { Elapsed } from "../_ui/elapsed";
import { D, Ic } from "../_ui/icons";
import { RefreshAt } from "../_ui/refresh-at";
import { SlideButton } from "../_ui/slide-button";
import { muted } from "../_ui/styles";
import { TimecardCard } from "../_ui/timecard";
import { explain } from "./errors";
import { PhotosStep } from "./photos-step";
import { ScanStep, type VanInfo } from "./scan-step";

export type CheckT = Messages<"driverApp">["check"];
type Step = "scan" | "photos" | "clock";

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

/** The van check (three steps), then the running shift and clocking out. */
export function CheckFlow({ shift, firstName }: { shift: DriverTodayShift; firstName: string }) {
  const t = useT("driverApp").check;
  const [check, setCheck] = useState<DriverCheck | null>(shift.check);
  const [info, setInfo] = useState<VanInfo | null>(null);
  const [local, setClock] = useState<DriverClock | null>(shift.clock);
  // The server's clock once a refresh brings it: it knows when the automatic
  // clock-out is due, or that it happened. Until then what this screen did.
  const clock = shift.clock && (!local || shift.clock.out || !local.out) ? shift.clock : local;
  const [step, setStep] = useState<Step>(() => (!shift.check ? "scan" : !shift.check.completedAt ? "photos" : "clock"));
  // The office changed the van after the check: back to the camera for the new one.
  const [rescan, setRescan] = useState(false);

  if (clock) {
    return (
      <main className="drv-main bare">
        {clock.out ? (
          <ShiftDone shift={shift} clock={clock} firstName={firstName} t={t} />
        ) : (
          <OnShift shift={shift} check={check} clock={clock} firstName={firstName} t={t} onOut={setClock} />
        )}
      </main>
    );
  }

  // The six photos only when the rule asks for them today (Settings → Van check).
  const photos = check ? check.withPhotos : shift.photos.needed;
  const total = photos ? 3 : 2;
  const n = step === "scan" ? 1 : step === "photos" ? 2 : total;
  const back =
    step === "photos" ? () => setStep("scan") : step === "clock" ? () => setStep(check?.withPhotos === false ? "scan" : "photos") : null;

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
          <span key={i} style={{ height: 5, borderRadius: 4, background: i <= n ? "var(--bar)" : "var(--chip)" }} />
        ))}
      </div>

      {step === "scan" && (
        <ScanStep
          shift={shift}
          check={check}
          info={info}
          rescan={rescan}
          t={t}
          onStarted={(c, i) => {
            setCheck(c);
            setInfo(i);
            setRescan(false);
          }}
          onContinue={() => setStep(check && !check.withPhotos && check.completedAt ? "clock" : "photos")}
        />
      )}
      {step === "photos" && check && (
        <PhotosStep
          check={check}
          t={t}
          onChange={(photos) => setCheck((c) => c && { ...c, photos })}
          onDone={(c) => {
            setCheck(c);
            setStep("clock");
          }}
        />
      )}
      {step === "clock" && check && (
        <ClockIn
          shift={shift}
          check={check}
          t={t}
          onIn={setClock}
          onRescan={() => {
            setRescan(true);
            setStep("scan");
          }}
        />
      )}
    </main>
  );
}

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

/** Step 3: the summary, the time now, and the slider that clocks in. */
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
  onIn: (c: DriverClock) => void;
  onRescan: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [vanChanged, setVanChanged] = useState(false);

  const clockIn = async () => {
    setError(null);
    const { data, error: err } = await createDriverBrowserClient().rpc("driver_clock_in", { shift: shift.id });
    if (err) {
      setError(explain(err, t.errors));
      setVanChanged(/planned van changed/i.test(err.message ?? ""));
      return false;
    }
    onIn({ in: data as string, out: null, breakMinutes: null, auto: false, autoAt: null });
    router.refresh();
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
          title={t.sumVan(showPlate(check.plate))}
          sub={check.matched ? t.sumVanMatched(shift.route) : t.sumVanOther}
          warn={!check.matched}
        />
        {check.withPhotos ? (
          <>
            <SumRow title={t.sumPhotos} sub={t.sumPhotosSub} />
            <SumRow
              title={check.damage ? t.sumDamage : t.sumNoDamage}
              sub={check.damage ? (check.damageNote ?? "") : t.sumPhotosSub}
              warn={Boolean(check.damage)}
            />
          </>
        ) : (
          <SumRow title={t.sumNoPhotos} sub={t.sumNoPhotosSub} />
        )}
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
          <SlideButton
            label={t.slideClockIn}
            releaseLabel={t.releaseClockIn}
            busyLabel={t.clockingIn}
            hint={t.slideHint}
            icon={D.power}
            onComplete={clockIn}
          />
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
  // The break the driver picked; until then the usual one for the time worked.
  const [picked, setPicked] = useState<number | null>(null);
  const [other, setOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const usual = useUsualBreak(clock.in);
  const pause = other.trim() ? Number(other.trim()) : (picked ?? usual);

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
    const r = data as { in: string; out: string; break_minutes: number; auto?: boolean };
    onOut({ in: r.in, out: r.out, breakMinutes: r.break_minutes, auto: r.auto ?? false, autoAt: null });
    router.refresh();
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
      <div className="glass" style={{ borderRadius: 24, padding: 18, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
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

      <section className="glass" style={{ borderRadius: 24, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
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
            <div role="radiogroup" aria-label={t.breakTitle} style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 6 }}>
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

/** The usual break for the time since clocking in, kept current every half minute. */
function useUsualBreak(since: string) {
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
  return minutes === null ? 0 : usualBreak(minutes);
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
function ShiftDone({ shift, clock, firstName, t }: { shift: DriverTodayShift; clock: DriverClock; firstName: string; t: CheckT }) {
  const minutes = Math.max(0, Math.round((new Date(clock.out!).getTime() - new Date(clock.in).getTime()) / 60000) - (clock.breakMinutes ?? 0));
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
      <div className="glass" style={{ borderRadius: 24, padding: 18, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
        <Stat label={t.clockedIn}>{nlClock(clock.in)}</Stat>
        <Stat label={t.clockedOut}>{nlClock(clock.out!)}</Stat>
        <Stat label={t.breakLabel}>{`${clock.breakMinutes ?? 0} ${t.minutes}`}</Stat>
        <Stat label={t.route}>{shift.route ?? shift.district}</Stat>
      </div>
      {shift.timecard.needed && (
        <TimecardCard
          shiftId={shift.id}
          sentAt={shift.timecard.at}
          replaceable={false}
          after
        />
      )}
      <Link href="/driver" className="drv-cta press" style={{ marginTop: "auto" }}>
        {t.backToToday}
      </Link>
    </>
  );
}
