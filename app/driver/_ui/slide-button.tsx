"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, useState, useSyncExternalStore, type MouseEvent, type PointerEvent } from "react";
import { F } from "@/lib/fonts";
import { D, Ic } from "./icons";

const HEIGHT = 64;
const KNOB = 54;
const PAD = 5;
/** Let go past this part of the way (0–1) and it counts. */
const DONE_AT = 0.85;
/** A quick throw (px per ms) counts from halfway. */
const FLICK_SPEED = 0.8;
const FLICK_FROM = 0.5;
/** Press and hold without moving: the knob walks to the end in this time. */
const HOLD_AFTER = 200;
const HOLD_MS = 1000;
/** How far a finger may wander before a press becomes a drag. */
const SLOP = 8;
/** Snap back with a little overshoot, like a spring. */
const SPRING = "cubic-bezier(.34,1.45,.64,1)";
const SNAP_MS = 420;

type Phase = "idle" | "drag" | "hold" | "busy" | "done";
type Gesture = {
  id: number;
  x0: number;
  from: number;
  moved: boolean;
  lastX: number;
  lastT: number;
  speed: number;
  holdStart?: ReturnType<typeof setTimeout>;
  holdEnd?: ReturnType<typeof setTimeout>;
};

const motionQuery = "(prefers-reduced-motion: reduce)";
function useReducedMotion() {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(motionQuery);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia(motionQuery).matches,
    () => false,
  );
}

/**
 * Slide to confirm, for actions that must not happen by an accidental tap
 * (clocking in and out).
 *
 * - Drag the knob (or anywhere on the track) to the end. Past 85 % it lights up
 *   and says "release"; a quick throw counts from halfway. Let go early and it
 *   springs back.
 * - Press and hold without moving: the knob walks to the end in a second, for
 *   anyone who cannot drag. Let go before it gets there and it comes back.
 * - A tap only nudges the knob and shows how it works.
 * - Keyboard and screen reader users press Enter or Space on the knob.
 *
 * The drag paints the knob straight to the page (no React render per move), so
 * it follows the finger on older phones too. With reduced motion there is no
 * spring, shake or nudge. `onComplete` returns false when the action failed:
 * the slider shakes and the knob comes back.
 */
export function SlideButton({
  label,
  busyLabel,
  releaseLabel,
  hint,
  icon = D.arrow,
  disabled,
  onComplete,
}: {
  label: string;
  busyLabel: string;
  /** Shown once the knob is far enough: "Release to clock in". */
  releaseLabel: string;
  /** Shown after a tap: "Slide to the end, or press and hold". */
  hint: string;
  icon?: string;
  disabled?: boolean;
  onComplete: () => Promise<boolean>;
}) {
  const track = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLButtonElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const width = useRef(0);
  const pos = useRef(0);
  const gesture = useRef<Gesture | null>(null);
  const alive = useRef(true);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>("idle");
  const [armed, setArmed] = useState(false);
  const armedNow = useRef(false);
  const [hinted, setHinted] = useState(false);
  const reduce = useReducedMotion();
  const hintId = useId();

  const locked = disabled || phase === "busy" || phase === "done";
  const room = () => {
    // Before the first resize report (just mounted, or a page in the background): measure.
    if (!width.current) width.current = track.current?.clientWidth ?? 0;
    return Math.max(1, width.current - KNOB - PAD * 2);
  };

  /** Moves the knob, the fill behind it and the label's fade to `x`. */
  const paint = (x: number, ms = 0, easing = "linear") => {
    pos.current = x;
    const p = Math.min(1, Math.max(0, x / room()));
    const k = knob.current;
    const f = fill.current;
    const l = text.current;
    if (!k || !f || !l) return;
    const tr = (prop: string) => (ms ? `${prop} ${ms}ms ${easing}` : "none");
    k.style.transition = tr("transform");
    k.style.transform = `translate3d(${x}px,0,0)`;
    f.style.transition = ms ? `${tr("transform")}, ${tr("opacity")}` : "none";
    f.style.transform = `translate3d(${x - room()}px,0,0)`;
    f.style.opacity = String(0.35 + p * 0.65);
    l.style.transition = tr("opacity");
    l.style.opacity = String(Math.max(0, 1 - p * 1.6));
  };

  const snapBack = () => paint(0, reduce ? 0 : SNAP_MS, SPRING);

  // Keep the travel right as the screen turns, and stay at the end while busy.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      width.current = el.clientWidth;
      paint(gesture.current ? Math.min(pos.current, room()) : pos.current > 0 ? room() : 0);
    });
    ro.observe(el);
    return () => ro.disconnect();
    // paint and room only read refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimeout(hintTimer.current);
      const g = gesture.current;
      if (g) {
        clearTimeout(g.holdStart);
        clearTimeout(g.holdEnd);
      }
    };
  }, []);

  const arm = (on: boolean) => {
    if (on === armedNow.current) return;
    armedNow.current = on;
    setArmed(on);
    // A short buzz where phones allow it (Android; iPhone has no vibration API).
    if (on && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(10);
  };

  const complete = async () => {
    gesture.current = null;
    arm(true);
    setPhase("busy");
    paint(room(), reduce ? 0 : 160, "ease-out");
    const ok = await onComplete().catch(() => false);
    if (!alive.current) return;
    if (ok) {
      setPhase("done");
      return;
    }
    setPhase("idle");
    arm(false);
    if (!reduce) {
      track.current?.animate(
        [
          { transform: "translateX(0)" },
          { transform: "translateX(-8px)" },
          { transform: "translateX(7px)" },
          { transform: "translateX(-4px)" },
          { transform: "translateX(0)" },
        ],
        { duration: 360, easing: "ease-out" },
      );
    }
    snapBack();
  };

  const showHint = () => {
    setHinted(true);
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHinted(false), 2600);
    if (!reduce) {
      knob.current?.animate(
        [{ transform: "translate3d(0,0,0)" }, { transform: "translate3d(30px,0,0)", offset: 0.35 }, { transform: "translate3d(0,0,0)" }],
        { duration: 560, easing: SPRING },
      );
    }
  };

  const stopHold = (g: Gesture) => {
    clearTimeout(g.holdStart);
    clearTimeout(g.holdEnd);
  };

  /** Where the knob is on screen right now, also halfway through a transition. */
  const shownX = () => {
    const k = knob.current;
    if (!k) return pos.current;
    const m = new DOMMatrixReadOnly(getComputedStyle(k).transform);
    return m.m41;
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (locked || gesture.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    width.current = e.currentTarget.clientWidth;
    try {
      // Keep getting the moves when the finger leaves the track.
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone (a very quick tap): the events still come here.
    }
    const g: Gesture = { id: e.pointerId, x0: e.clientX, from: pos.current, moved: false, lastX: e.clientX, lastT: e.timeStamp, speed: 0 };
    g.holdStart = setTimeout(() => {
      if (gesture.current !== g || g.moved) return;
      setPhase("hold");
      paint(room(), HOLD_MS, "cubic-bezier(.4,0,.6,1)");
      g.holdEnd = setTimeout(() => {
        if (gesture.current === g) void complete();
      }, HOLD_MS);
    }, HOLD_AFTER);
    gesture.current = g;
  };

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x0;
    if (!g.moved) {
      if (Math.abs(dx) < SLOP) return;
      g.moved = true;
      stopHold(g);
      // A hold that had started: carry on dragging from where the knob is now.
      // Otherwise from the press, so the knob stays under the finger.
      if (phase === "hold") {
        g.from = shownX();
        g.x0 = e.clientX;
      }
      setPhase("drag");
    }
    const x = Math.max(0, Math.min(room(), g.from + e.clientX - g.x0));
    const dt = Math.max(1, e.timeStamp - g.lastT);
    g.speed = 0.7 * ((e.clientX - g.lastX) / dt) + 0.3 * g.speed;
    g.lastX = e.clientX;
    g.lastT = e.timeStamp;
    paint(x);
    arm(x / room() >= DONE_AT);
  };

  const up = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    stopHold(g);
    gesture.current = null;
    const p = pos.current / room();
    if (!g.moved) {
      // Let go during the hold, or a plain tap.
      setPhase("idle");
      if (phase === "hold") snapBack();
      else showHint();
      return;
    }
    if (p >= DONE_AT || (p >= FLICK_FROM && g.speed > FLICK_SPEED)) {
      void complete();
      return;
    }
    setPhase("idle");
    arm(false);
    snapBack();
  };

  const cancel = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    stopHold(g);
    gesture.current = null;
    setPhase("idle");
    arm(false);
    snapBack();
  };

  // Enter or Space (and a screen reader's activate) come as a click without a
  // pointer: detail 0. Real taps are handled by the pointer events above.
  const click = (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0 && !locked) void complete();
  };

  const busy = phase === "busy" || phase === "done";
  const lit = armed || busy;
  const status = busy ? busyLabel : armed ? releaseLabel : hinted ? hint : "";

  return (
    <div
      ref={track}
      className="drv-slide"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: "relative",
        height: HEIGHT,
        borderRadius: HEIGHT / 2,
        overflow: "hidden",
        background: "rgba(212,242,90,.18)",
        border: "1px solid rgba(212,242,90,.55)",
        backdropFilter: "blur(20px)",
        WebkitBackdropFilter: "blur(20px)",
        opacity: disabled ? 0.6 : 1,
        cursor: locked ? "default" : phase === "drag" ? "grabbing" : "grab",
        userSelect: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
        WebkitTapHighlightColor: "transparent",
        touchAction: "none",
      }}
    >
      {/* The part already slid over fills in behind the knob. */}
      <span
        ref={fill}
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: HEIGHT / 2,
          background: "#D4F25A",
          opacity: 0.35,
          transform: `translate3d(calc(-100% + ${KNOB + PAD * 2}px),0,0)`,
          willChange: "transform",
          pointerEvents: "none",
        }}
      />
      {/* "Slide to clock in", fading out as the knob moves. */}
      <span
        ref={text}
        aria-hidden="true"
        className={phase === "idle" && !hinted && !reduce ? "drv-shine" : undefined}
        style={{ ...labelBox, color: "var(--text)", font: `600 ${hinted ? 14 : 16}px/1.15 ${F.body}` }}
      >
        {hinted ? hint : label}
      </span>
      {/* "Release to clock in", then "Clocking in…", on the lit track. */}
      <span aria-hidden="true" style={{ ...labelBox, color: "#1B2A06", opacity: lit ? 1 : 0, transition: reduce ? "none" : "opacity .15s" }}>
        {busy ? busyLabel : releaseLabel}
      </span>
      <button
        ref={knob}
        type="button"
        className="drv-slide-knob"
        aria-label={label}
        aria-describedby={hintId}
        aria-busy={busy}
        aria-disabled={locked || undefined}
        disabled={disabled}
        onClick={click}
        style={{
          position: "absolute",
          top: PAD,
          left: PAD,
          width: KNOB,
          height: KNOB,
          borderRadius: "50%",
          border: 0,
          padding: 0,
          cursor: "inherit",
          display: "grid",
          placeItems: "center",
          background: "#D4F25A",
          color: "#1B2A06",
          boxShadow: phase === "drag" || phase === "hold" ? "0 10px 26px -8px rgba(0,0,0,.55)" : "0 8px 20px -8px rgba(0,0,0,.45)",
          transform: "translate3d(0,0,0)",
          willChange: "transform",
          touchAction: "none",
        }}
      >
        {phase === "busy" ? (
          <span className="drv-spin" style={{ width: 20, height: 20 }} />
        ) : (
          <Ic d={lit ? D.check : icon} size={24} style={{ strokeWidth: lit ? 2.6 : 2.2 }} />
        )}
      </button>
      <span id={hintId} className="sr-only-tc">
        {hint}
      </span>
      <span aria-live="polite" className="sr-only-tc">
        {status}
      </span>
    </div>
  );
}

const labelBox = {
  position: "absolute",
  inset: 0,
  paddingLeft: KNOB + PAD * 2,
  paddingRight: 16,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  textAlign: "center",
  font: `600 16px/1.15 ${F.body}`,
  pointerEvents: "none",
} as const;
