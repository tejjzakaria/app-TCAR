"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useRef, useState } from "react";

type Props = {
  /** The final value, e.g. 412, "€ 506.500", "94%", "10 days", "4 of 5" (numbers in Dutch notation, as num() and eur() write them). */
  value: string | number;
  /** Animation length in ms. */
  duration?: number;
  /** Wait before counting, in ms (lets the card's entrance play first). */
  delay?: number;
};

// First number in the string, in Dutch notation: "." groups thousands ("1.234"), "," marks decimals ("12,5").
const NUM = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/;

/** The value as text; a plain number gets a decimal comma, like everything num() writes. */
const asText = (value: string | number) => (typeof value === "number" ? String(value).replace(".", ",") : value);

function parse(value: string | number) {
  const text = asText(value);
  const m = text.match(NUM);
  if (!m || m.index === undefined) return null;
  const raw = m[0];
  const decimals = raw.includes(",") ? raw.split(",")[1].length : 0;
  return {
    before: text.slice(0, m.index),
    after: text.slice(m.index + raw.length),
    target: parseFloat(raw.replace(/\./g, "").replace(",", ".")),
    decimals,
    grouped: raw.includes("."),
  };
}

function format(n: number, decimals: number, grouped: boolean) {
  const [int, dec] = n.toFixed(decimals).split(".");
  const whole = grouped ? int.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : int;
  return dec ? `${whole},${dec}` : whole;
}

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

/**
 * Counts up to `value` when it first appears, and tweens between values when it
 * changes. Screen readers get the final value only.
 */
export function CountUp({ value, duration = 1400, delay = 250 }: Props) {
  const parsed = parse(value);
  const [shown, setShown] = useState<number | null>(null);
  const from = useRef(0);

  useEffect(() => {
    if (!parsed) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      from.current = parsed.target;
      return;
    }
    const start = from.current;
    const end = parsed.target;
    const wait = start === 0 ? delay : 0;
    let raf = 0;
    let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now;
      const p = Math.min(Math.max(now - t0 - wait, 0) / duration, 1);
      const v = start + (end - start) * easeOutExpo(p);
      from.current = v;
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // Re-run only when the numeric target changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed?.target]);

  if (!parsed) return <>{value}</>;

  const display = shown === null ? asText(value) : `${parsed.before}${format(shown, parsed.decimals, parsed.grouped)}${parsed.after}`;

  return (
    <>
      <span aria-hidden="true" style={{ fontVariantNumeric: "tabular-nums" }}>
        {display}
      </span>
      <span className="sr-only-tc">{asText(value)}</span>
    </>
  );
}
