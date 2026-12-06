"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { F } from "@/lib/fonts";
import { D, Ic } from "./icons";

const HEIGHT = 64;
const KNOB = 54;
const PAD = 5;
/** How far (0–1) the knob must travel before letting go counts. */
const DONE_AT = 0.88;

/**
 * Slide to confirm, for actions that must not happen by an accidental tap
 * (clocking in and out). Drag the knob to the end; let go early and it springs
 * back. Keyboard and screen reader users press Enter or Space on the knob.
 * `onComplete` returns false when the action failed, and the knob comes back.
 */
export function SlideButton({
  label,
  busyLabel,
  icon = D.arrow,
  disabled,
  onComplete,
}: {
  label: string;
  busyLabel: string;
  icon?: string;
  disabled?: boolean;
  onComplete: () => Promise<boolean>;
}) {
  const track = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; from: number } | null>(null);
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [width, setWidth] = useState(0);

  // How far the knob can travel, kept up to date as the screen turns.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const room = () => Math.max(1, width - KNOB - PAD * 2);
  const progress = Math.min(1, x / room());
  const locked = disabled || busy;

  const finish = async () => {
    setX(room());
    setBusy(true);
    const ok = await onComplete().catch(() => false);
    setBusy(false);
    if (!ok) setX(0);
  };

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (locked) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, from: x };
    setDragging(true);
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    if (!start.current) return;
    setX(Math.max(0, Math.min(room(), start.current.from + e.clientX - start.current.x)));
  };
  const up = () => {
    if (!start.current) return;
    start.current = null;
    setDragging(false);
    if (x / room() >= DONE_AT) void finish();
    else setX(0);
  };
  const key = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (locked || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    void finish();
  };

  return (
    <div
      ref={track}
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
        userSelect: "none",
        WebkitUserSelect: "none",
        touchAction: "pan-y",
      }}
    >
      {/* The part already slid over fills in behind the knob. */}
      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: x + KNOB + PAD * 2,
          borderRadius: HEIGHT / 2,
          background: "#D4F25A",
          opacity: 0.35 + progress * 0.65,
          transition: dragging ? "none" : "width .3s cubic-bezier(.2,.8,.2,1), opacity .3s",
        }}
      />
      <span
        aria-hidden="true"
        className={busy || x > 0 ? undefined : "drv-shine"}
        style={{
          position: "absolute",
          inset: 0,
          paddingLeft: KNOB + PAD * 2,
          paddingRight: 16,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          font: `600 16px ${F.body}`,
          color: busy ? "#1B2A06" : "var(--text)",
          opacity: busy ? 1 : Math.max(0, 1 - progress * 1.6),
          transition: dragging ? "none" : "opacity .3s",
          pointerEvents: "none",
        }}
      >
        {busy ? busyLabel : label}
      </span>
      <button
        type="button"
        aria-label={label}
        aria-busy={busy}
        disabled={locked}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={key}
        style={{
          position: "absolute",
          top: PAD,
          left: PAD,
          width: KNOB,
          height: KNOB,
          borderRadius: "50%",
          border: 0,
          padding: 0,
          cursor: locked ? "default" : dragging ? "grabbing" : "grab",
          display: "grid",
          placeItems: "center",
          background: "#D4F25A",
          color: "#1B2A06",
          boxShadow: "0 8px 20px -8px rgba(0,0,0,.45)",
          transform: `translateX(${x}px)`,
          transition: dragging ? "none" : "transform .3s cubic-bezier(.2,.8,.2,1)",
          touchAction: "none",
        }}
      >
        {busy ? <span className="drv-spin" style={{ width: 20, height: 20 }} /> : <Ic d={icon} size={24} style={{ strokeWidth: 2.2 }} />}
      </button>
    </div>
  );
}
