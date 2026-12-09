/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { F } from "@/lib/fonts";
import type { getT } from "@/lib/i18n/server";
import type { DriverShift, DriverTodayShift } from "@/lib/supabase/driver";
import { nlClock, showPlate } from "@/lib/van-check";
import { D, Ic } from "./icons";
import { place } from "./shift";
import { ShiftSteps } from "./shift-steps";
import { badge, card, kicker, muted } from "./styles";
import { TimecardCard } from "./timecard";

/**
 * The Today screen's card for one shift: the route number and the van's plate
 * on top, then what to do on that shift in the same card (the guided steps,
 * a start button, or what was worked). One card per shift.
 */

export type TodayT = Awaited<ReturnType<typeof getT<"driverApp">>>["today"];

/** The top of a shift's card: which route, the van's plate, and a small line for the depot. */
function RouteHead({ s, t, label }: { s: DriverShift; t: TodayT; label?: string }) {
  const strike: CSSProperties | undefined = s.cancelled ? { textDecoration: "line-through", opacity: 0.6 } : undefined;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span style={kicker}>{label ?? t.route}</span>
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
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, ...strike }}>
        <h2 style={{ margin: 0, minWidth: 0, font: `700 ${s.route ? 38 : 26}px ${F.display}`, letterSpacing: "-.04em", lineHeight: 1, overflowWrap: "anywhere" }}>
          {s.route ?? t.noRoute}
        </h2>
        {s.vehicle ? (
          <span aria-label={`${t.van}: ${showPlate(s.vehicle)}`} style={plate}>
            {showPlate(s.vehicle)}
          </span>
        ) : (
          <span style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)", textAlign: "right" }}>{t.vanLater}</span>
        )}
      </div>
      <div style={{ fontSize: 13, color: "var(--muted)", ...strike }}>{`${place(s)} · ${s.district}`}</div>
      {s.note && !s.cancelled && <p style={{ ...muted, fontSize: 13, padding: "8px 10px", borderRadius: 12, background: "var(--field)" }}>{s.note}</p>}
    </div>
  );
}

/**
 * One shift of today. `live` is its van check and clock (absent for a
 * cancelled shift). While it is the one being worked on (`suggested`) the
 * guided steps sit under the route; another shift not started shows a start
 * button (or waits while one is clocked in); a finished one, what was worked.
 */
export function ShiftCard({
  s,
  live,
  t,
  label,
  suggested,
  open,
}: {
  s: DriverShift;
  live: DriverTodayShift | undefined;
  t: TodayT;
  label?: string;
  suggested: boolean;
  open: DriverTodayShift | null;
}) {
  const head = <RouteHead s={s} t={t} label={label} />;
  const box = (children: ReactNode) => (
    <section className="glass" style={{ ...card, gap: 14 }}>
      {head}
      {children}
    </section>
  );

  if (s.cancelled) return box(<p style={{ ...muted, fontWeight: 600, color: "var(--crit)" }}>{t.cancelledBody}</p>);
  if (!live) return box(null);

  if (live.clock?.out) {
    return (
      <>
        {box(
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 18, background: "var(--field)" }}>
            <span aria-hidden="true" style={{ ...stepIcon, background: "#D4F25A", color: "#1B2A06" }}>
              <Ic d={D.check} size={18} style={{ strokeWidth: 2.6 }} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{t.doneTitle}</div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 1 }}>
                {t.doneBody(nlClock(live.clock.in), nlClock(live.clock.out), live.clock.breakMinutes ?? 0)}
              </div>
              {live.clock.auto && <div style={{ marginTop: 4, fontSize: 12, fontWeight: 600, color: "var(--warn)" }}>{t.autoDone}</div>}
            </div>
          </div>,
        )}
        {/* Clocked out without the FedEx timecard: send it now. */}
        {live.timecard.needed && !live.timecard.at && <TimecardCard shiftId={live.id} sentAt={null} replaceable={false} after />}
      </>
    );
  }

  // Not clocked out yet: the steps as a guided list (van check, clock in, break, timecard, clock out).
  if (suggested || open?.id === live.id) return <ShiftSteps shift={live} title={t.stepsFor(s.route ?? s.district)} head={head} />;

  // Another of today's shifts, not started: it waits for the open one, else it can start now.
  return box(
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 18, background: "var(--field)" }}>
        <span aria-hidden="true" style={{ ...stepIcon, background: "var(--chip)", color: "var(--text2)" }}>
          <Ic d={D.clock} size={18} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{t.laterTitle}</div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 1 }}>
            {open ? t.waitOther(open.route ?? open.district) : t.laterBody}
          </div>
        </div>
      </div>
      {!open && (
        <Link href={`/driver/check?shift=${live.id}`} className="drv-btn2 press">
          {t.startThis}
        </Link>
      )}
    </>,
  );
}

const stepIcon: CSSProperties = { width: 36, height: 36, borderRadius: 12, flex: "none", display: "grid", placeItems: "center" };

/** A Dutch number plate: yellow, black letters. */
const plate: CSSProperties = {
  flex: "none",
  padding: "6px 10px",
  borderRadius: 8,
  background: "#F7C600",
  color: "#111111",
  border: "2px solid #111111",
  font: `700 16px ${F.mono}`,
  letterSpacing: ".04em",
  whiteSpace: "nowrap",
};
