"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { eur, num } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { Bucket, Unit } from "./types";

// Small, dependency-free charts for the dashboard. Colours come from the theme
// tokens (--c1…--c6, --c-prev), so light and dark each get their own steps.

// ── Numbers ───────────────────────────────────────────────────────────────

/** Number formatters with the language's hour suffix (`h`: "h" / "u"). */
function units(h: string) {
  /** Full value: "€ 12.480", "1.204 h", "3.420". */
  const fmt = (v: number, unit: Unit) => (unit === "eur" ? eur(v) : unit === "hours" ? `${num(v)} ${h}` : num(v));

  /** For big headline numbers: full up to a million, then "€ 1,78M". */
  const headline = (v: number, unit: Unit) => {
    if (Math.abs(v) < 1e6) return fmt(v, unit);
    const body = `${num(Math.abs(v) / 1e6, 2, 2)}M`;
    const sign = v < 0 ? "−" : "";
    return unit === "eur" ? `${sign}€ ${body}` : unit === "hours" ? `${sign}${body} ${h}` : `${sign}${body}`;
  };

  /** Short value for axes: "€12k", "1,2k h", "840". */
  const short = (v: number, unit: Unit) => {
    const a = Math.abs(v);
    const body = a >= 1e6 ? `${num(a / 1e6, 1)}M` : a >= 1e4 ? `${num(a / 1e3)}k` : a >= 1e3 ? `${num(a / 1e3, 1)}k` : num(a);
    const sign = v < 0 ? "−" : "";
    return unit === "eur" ? `${sign}€${body}` : unit === "hours" ? `${sign}${body} ${h}` : `${sign}${body}`;
  };

  return { fmt, headline, short };
}

/** `fmt`, `headline` and `short` in the current language. */
export function useUnits() {
  const h = useT("dashboard").charts.hour;
  return useMemo(() => units(h), [h]);
}

/** 1, 2 or 5 times a power of ten, at least `x`. */
function niceStep(x: number) {
  const p = 10 ** Math.floor(Math.log10(x));
  const f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/**
 * A rounded top for an axis that starts at zero: the lowest top reached with
 * 2 to `most` steps of 1, 2, 2.5 or 5 times a power of ten.
 */
function scale(max: number, most = 5) {
  if (max <= 0) return { max: most, intervals: most };
  const p = 10 ** Math.floor(Math.log10(max / most));
  let best = { max: Infinity, intervals: most };
  for (const m of [1, 2, 2.5, 5, 10, 20]) {
    const step = m * p;
    const intervals = Math.max(2, Math.ceil(max / step - 1e-9));
    if (intervals <= most && step * intervals < best.max) best = { max: step * intervals, intervals };
  }
  return best;
}

// ── Shared pieces ─────────────────────────────────────────────────────────

const axis: CSSProperties = { font: `400 11px ${F.mono}`, color: "var(--faint)", whiteSpace: "nowrap" };

/** Every k-th label, so at most `most` labels show under the chart. */
const labelEvery = (n: number, most = 8) => Math.max(1, Math.ceil(n / most));

export function Swatch({ color, dashed, round }: { color: string; dashed?: boolean; round?: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: dashed ? 14 : 10,
        height: dashed ? 0 : 10,
        flex: "none",
        borderRadius: round ? "50%" : 3,
        background: dashed ? "transparent" : color,
        borderTop: dashed ? `2px dashed ${color}` : undefined,
      }}
    />
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", fontSize: 12, color: "var(--muted)" }}>
      {items.map((it) => (
        <span key={it.label} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Swatch color={it.color} dashed={it.dashed} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

/** Floating card with the hovered column's figures. */
function Tip({ at, n, children }: { at: number; n: number; children: ReactNode }) {
  const x = ((at + 0.5) / n) * 100;
  const shift = x < 18 ? "-12%" : x > 82 ? "-88%" : "-50%";
  return (
    <div
      role="status"
      style={{
        position: "absolute",
        left: `${x}%`,
        top: -6,
        transform: `translate(${shift}, -100%)`,
        zIndex: 5,
        pointerEvents: "none",
        minWidth: 150,
        padding: "9px 11px",
        borderRadius: 12,
        background: "var(--menu)",
        border: "1px solid var(--line)",
        boxShadow: "0 12px 30px -12px rgba(0,0,0,.35)",
        fontSize: 12,
        color: "var(--text)",
        display: "flex",
        flexDirection: "column",
        gap: 5,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </div>
  );
}

function TipRow({ color, label, value, dashed }: { color: string; label: string; value: string; dashed?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
      <Swatch color={color} dashed={dashed} />
      <span style={{ color: "var(--muted)", flex: 1 }}>{label}</span>
      <span style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{value}</span>
    </div>
  );
}

function YAxis({ max, unit, intervals = 4 }: { max: number; unit: Unit; intervals?: number }) {
  const { short } = useUnits();
  return (
    <>
      {Array.from({ length: intervals + 1 }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          style={{ position: "absolute", left: 0, right: 0, bottom: `${(i / intervals) * 100}%`, borderTop: "1px solid var(--row-line)" }}
        >
          <span style={{ ...axis, position: "absolute", right: "calc(100% + 8px)", top: -7 }}>{short((max * i) / intervals, unit)}</span>
        </div>
      ))}
    </>
  );
}

function XLabels({ buckets, gutter, most = 8 }: { buckets: Bucket[]; gutter: number; most?: number }) {
  const every = labelEvery(buckets.length, most);
  return (
    // On phones every other label is hidden too (globals.css, .xl), so dates don't run together.
    <div aria-hidden="true" className="xl" style={{ display: "flex", marginLeft: gutter }}>
      {buckets.map((b, i) => (
        <span
          key={i}
          data-odd={(i / every) % 2 === 1 || undefined}
          style={{ ...axis, flex: 1, minWidth: 0, textAlign: "center", visibility: i % every === 0 ? "visible" : "hidden" }}
        >
          {b.short}
        </span>
      ))}
    </div>
  );
}

/** A screen-reader table of what a chart shows. */
function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: string[][] }) {
  return (
    <table className="sr-only-tc">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>{r.map((c, j) => (j === 0 ? <th key={j}>{c}</th> : <td key={j}>{c}</td>))}</tr>
        ))}
      </tbody>
    </table>
  );
}

// ── Sparkline ─────────────────────────────────────────────────────────────

/** A small trend line with a soft fill, for stat tiles. */
export function Spark({ values, color = "var(--bar)", height = 34 }: { values: number[]; color?: string; height?: number }) {
  if (values.length < 2) return <div style={{ height }} />;
  const lo = Math.min(0, ...values);
  const hi = Math.max(...values, lo + 1);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 100, 30 - ((v - lo) / (hi - lo)) * 28]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
  const id = `sp-${values.length}-${Math.round(hi)}-${Math.round(values[values.length - 1])}`;
  return (
    <svg
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="draw"
      style={{ width: "100%", height, display: "block", overflow: "visible" }}
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity={0.22} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line} L100 32 L0 32 Z`} fill={`url(#${id})`} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

// ── Columns against the previous period ───────────────────────────────────

const GUTTER = 44;

/**
 * One column per bucket for this period, and the previous period's buckets as
 * a dashed line on the same axis. Hover a column for both figures.
 */
export function PeriodColumns({
  buckets,
  cur,
  prev,
  unit,
  height = 220,
  color = "var(--c1)",
  name,
  labels = 8,
}: {
  buckets: Bucket[];
  cur: number[];
  prev: number[];
  unit: Unit;
  height?: number;
  color?: string;
  /** What the columns measure, for the tooltip and the screen-reader table. */
  name: string;
  /** Most axis labels under the chart. */
  labels?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const t = useT("dashboard").charts;
  const { fmt } = useUnits();
  const n = buckets.length;
  const { max, intervals } = scale(Math.max(...cur, ...prev, 0));
  const y = (v: number) => 100 - (Math.max(0, v) / max) * 100;
  const prevPath = prev.map((v, i) => `${i ? "L" : "M"}${(((i + 0.5) / n) * 100).toFixed(2)} ${y(v).toFixed(2)}`).join(" ");
  const gap = n > 20 ? 2 : n > 10 ? 6 : 10;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ position: "relative", height, marginLeft: GUTTER }} onMouseLeave={() => setHover(null)}>
        <YAxis max={max} unit={unit} intervals={intervals} />
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "flex-end", gap }}>
          {cur.map((v, i) => (
            <div
              key={i}
              onMouseEnter={() => setHover(i)}
              style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", alignItems: "flex-end", cursor: "default" }}
            >
              <div
                className="grow-y"
                style={{
                  width: "100%",
                  height: `${100 - y(v)}%`,
                  minHeight: v > 0 ? 2 : 0,
                  borderRadius: "4px 4px 0 0",
                  background: color,
                  opacity: hover === null || hover === i ? (buckets[i].partial ? 0.55 : 1) : 0.4,
                  transition: "opacity .15s",
                  ["--i" as string]: Math.min(i, 14),
                }}
              />
            </div>
          ))}
        </div>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="draw"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", pointerEvents: "none" }}
        >
          <path
            d={prevPath}
            fill="none"
            stroke="var(--c-prev)"
            strokeWidth={2}
            strokeDasharray="5 4"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
        {hover !== null && (
          <Tip at={hover} n={n}>
            <div style={{ fontWeight: 600 }}>
              {buckets[hover].label}
              {buckets[hover].partial ? <span style={{ color: "var(--muted)", fontWeight: 400 }}>{t.soFar}</span> : null}
            </div>
            <TipRow color={color} label={name} value={fmt(cur[hover], unit)} />
            <TipRow color="var(--c-prev)" dashed label={t.periodBefore} value={fmt(prev[hover], unit)} />
          </Tip>
        )}
      </div>
      <XLabels buckets={buckets} gutter={GUTTER} most={labels} />
      <DataTable
        caption={name}
        head={[t.period, t.thisPeriod, t.periodBefore]}
        rows={buckets.map((b, i) => [b.label, fmt(cur[i], unit), fmt(prev[i], unit)])}
      />
    </div>
  );
}

// ── Up and down columns ───────────────────────────────────────────────────

/** Two opposite measures per bucket (money in and out, drivers starting and leaving) around one zero line. */
export function SplitColumns({
  buckets,
  up,
  down,
  unit,
  upLabel,
  downLabel,
  netLabel,
  height = 200,
  labels = 8,
}: {
  buckets: Bucket[];
  up: number[];
  down: number[];
  unit: Unit;
  upLabel: string;
  downLabel: string;
  netLabel?: string;
  height?: number;
  labels?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const t = useT("dashboard").charts;
  const { fmt, short } = useUnits();
  const n = buckets.length;
  const maxUp = Math.max(...up, 0);
  const maxDown = Math.max(...down, 0);
  const step = niceStep(Math.max(maxUp + maxDown, 1) / 3);
  const top = Math.max(step, Math.ceil(maxUp / step) * step);
  const bottom = Math.ceil(maxDown / step) * step;
  const range = top + bottom;
  const zero = (bottom / range) * 100; // % from the bottom
  const gap = n > 20 ? 2 : n > 10 ? 5 : 10;
  const ticks = Array.from({ length: Math.round(range / step) + 1 }, (_, i) => -bottom + i * step);
  const dim = (i: number) => (hover === null || hover === i ? 1 : 0.4);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ position: "relative", height, marginLeft: GUTTER }} onMouseLeave={() => setHover(null)}>
        {ticks.map((tk) => (
          <div
            key={tk}
            aria-hidden="true"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: `${((tk + bottom) / range) * 100}%`,
              borderTop: tk === 0 ? "1px solid var(--line-strong)" : "1px solid var(--row-line)",
            }}
          >
            <span style={{ ...axis, position: "absolute", right: "calc(100% + 8px)", top: -7 }}>{short(Math.abs(tk), unit)}</span>
          </div>
        ))}
        <div style={{ position: "absolute", inset: 0, display: "flex", gap }}>
          {buckets.map((b, i) => (
            <div key={i} onMouseEnter={() => setHover(i)} style={{ position: "relative", flex: 1, minWidth: 0, height: "100%" }}>
              <div
                className="grow-y"
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: `calc(${zero}% + 1px)`,
                  height: `${(up[i] / range) * 100}%`,
                  borderRadius: "4px 4px 0 0",
                  background: "var(--c1)",
                  opacity: dim(i) * (b.partial ? 0.55 : 1),
                  transition: "opacity .15s",
                  ["--i" as string]: Math.min(i, 14),
                }}
              />
              <div
                className="grow-y"
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: `calc(${100 - zero}% + 1px)`,
                  height: `${(down[i] / range) * 100}%`,
                  borderRadius: "0 0 4px 4px",
                  background: "var(--c3)",
                  transformOrigin: "center top",
                  opacity: dim(i) * (b.partial ? 0.55 : 1),
                  transition: "opacity .15s",
                  ["--i" as string]: Math.min(i, 14),
                }}
              />
            </div>
          ))}
        </div>
        {hover !== null && (
          <Tip at={hover} n={n}>
            <div style={{ fontWeight: 600 }}>
              {buckets[hover].label}
              {buckets[hover].partial ? <span style={{ color: "var(--muted)", fontWeight: 400 }}>{t.soFar}</span> : null}
            </div>
            <TipRow color="var(--c1)" label={upLabel} value={fmt(up[hover], unit)} />
            <TipRow color="var(--c3)" label={downLabel} value={fmt(down[hover], unit)} />
            <div style={{ borderTop: "1px solid var(--line)", paddingTop: 5, display: "flex", justifyContent: "space-between", gap: 10 }}>
              <span style={{ color: "var(--muted)" }}>{netLabel ?? t.net}</span>
              <span style={{ fontWeight: 600 }}>
                {up[hover] - down[hover] > 0 ? "+" : ""}
                {fmt(up[hover] - down[hover], unit)}
              </span>
            </div>
          </Tip>
        )}
      </div>
      <XLabels buckets={buckets} gutter={GUTTER} most={labels} />
      <DataTable
        caption={t.upAndDown(upLabel, downLabel)}
        head={[t.period, upLabel, downLabel]}
        rows={buckets.map((b, i) => [b.label, fmt(up[i], unit), fmt(down[i], unit)])}
      />
    </div>
  );
}

// ── Weekday columns ───────────────────────────────────────────────────────

/** Average per weekday (`day`: 0 = Sunday); the busiest day is labelled and stands out. */
export function WeekdayColumns({ days, height = 170 }: { days: { day: number; avg: number; total: number }[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const t = useT("dashboard").charts;
  const f = useFormat();
  const max = Math.max(...days.map((d) => d.avg), 0);
  const top = scale(max, 3).max;
  const best = days.findIndex((d) => d.avg === max && max > 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ position: "relative", height, display: "flex", alignItems: "flex-end", gap: 10 }} onMouseLeave={() => setHover(null)}>
        <div aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, bottom: 0, borderTop: "1px solid var(--line-strong)" }} />
        {days.map((d, i) => (
          <div
            key={d.day}
            onMouseEnter={() => setHover(i)}
            style={{
              position: "relative",
              flex: 1,
              height: "100%",
              display: "flex",
              flexDirection: "column",
              justifyContent: "flex-end",
              alignItems: "center",
            }}
          >
            {(i === best || hover === i) && (
              <span style={{ font: `600 12px ${F.body}`, marginBottom: 6, fontVariantNumeric: "tabular-nums" }}>
                {num(d.avg)} {t.hour}
              </span>
            )}
            <div
              className="grow-y"
              style={{
                width: "100%",
                maxWidth: 44,
                height: `${(d.avg / top) * 100}%`,
                minHeight: d.avg > 0 ? 2 : 0,
                borderRadius: "4px 4px 0 0",
                background: i === best ? "var(--c1)" : "color-mix(in srgb, var(--c1) 38%, transparent)",
                outline: hover === i ? "2px solid var(--c1)" : "none",
                outlineOffset: 1,
                ["--i" as string]: i,
              }}
              title={t.weekdayTitle(f.dayName(d.day), num(d.avg), num(d.total))}
            />
          </div>
        ))}
      </div>
      <div aria-hidden="true" style={{ display: "flex", gap: 10 }}>
        {days.map((d, i) => (
          <span
            key={d.day}
            style={{
              ...axis,
              flex: 1,
              textAlign: "center",
              color: i === best ? "var(--text)" : "var(--faint)",
              fontWeight: i === best ? 600 : 400,
            }}
          >
            {f.dayShort(d.day)}
          </span>
        ))}
      </div>
      <DataTable
        caption={t.weekdayCaption}
        head={[t.weekday, t.averageHours, t.hoursInAll]}
        rows={days.map((d) => [f.dayName(d.day), num(d.avg), num(d.total)])}
      />
    </div>
  );
}

// ── Donut ─────────────────────────────────────────────────────────────────

/** Parts of a whole as a ring, with the total (or the hovered part) in the middle. */
export function Donut({
  parts,
  size = 148,
  centerLabel,
}: {
  parts: { label: string; value: number; color: string }[];
  size?: number;
  centerLabel: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const total = parts.reduce((t, p) => t + p.value, 0);
  const r = 42;
  const c = 2 * Math.PI * r;
  const gap = total > 0 && parts.filter((p) => p.value > 0).length > 1 ? 1.6 : 0; // surface gap between parts
  let offset = 0;
  const shown = hover !== null ? parts[hover] : null;
  return (
    <div style={{ position: "relative", width: size, height: size, flex: "none" }} onMouseLeave={() => setHover(null)}>
      <svg viewBox="0 0 100 100" style={{ width: size, height: size, transform: "rotate(-90deg)" }} aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--track)" strokeWidth="12" />
        {total > 0 &&
          parts.map((p, i) => {
            const len = (p.value / total) * c;
            const seg = (
              <circle
                key={p.label}
                cx="50"
                cy="50"
                r={r}
                fill="none"
                stroke={p.color}
                strokeWidth={hover === i ? 14 : 12}
                strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
                strokeDashoffset={-offset}
                onMouseEnter={() => setHover(i)}
                style={{ transition: "stroke-width .15s", cursor: "default" }}
              />
            );
            offset += len;
            return p.value > 0 ? seg : null;
          })}
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none", textAlign: "center" }}>
        <div>
          <div style={{ font: `700 26px ${F.display}`, letterSpacing: "-.03em", lineHeight: 1 }}>{num(shown ? shown.value : total)}</div>
          <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4, maxWidth: size * 0.55 }}>
            {shown ? `${shown.label} · ${num(total ? Math.round((shown.value / total) * 100) : 0)}%` : centerLabel}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Horizontal bars ───────────────────────────────────────────────────────

/** One bar on a shared scale, growing from the left. */
export function Bar({
  value,
  max,
  color = "var(--c1)",
  height = 8,
  index = 0,
}: {
  value: number;
  max: number;
  color?: string;
  height?: number;
  index?: number;
}) {
  return (
    <div style={{ height, borderRadius: 99, background: "var(--track)", overflow: "hidden" }}>
      <div
        className="grow-x"
        style={{
          width: `${max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0}%`,
          height: "100%",
          borderRadius: 99,
          background: color,
          ["--r" as string]: index,
        }}
      />
    </div>
  );
}

/** A whole split into coloured parts with a 2px gap between them. */
export function StackBar({ parts, height = 12 }: { parts: { label: string; value: number; color: string }[]; height?: number }) {
  const total = parts.reduce((t, p) => t + p.value, 0);
  if (total === 0) return <div style={{ height, borderRadius: 99, background: "var(--track)" }} />;
  return (
    <div className="grow-x" style={{ display: "flex", gap: 2, height }}>
      {parts
        .filter((p) => p.value > 0)
        .map((p, i, all) => (
          <div
            key={p.label}
            title={`${p.label}: ${num(p.value)} (${num(Math.round((p.value / total) * 100))}%)`}
            style={{
              flex: p.value,
              minWidth: 3,
              background: p.color,
              borderRadius: `${i === 0 ? 99 : 2}px ${i === all.length - 1 ? 99 : 2}px ${i === all.length - 1 ? 99 : 2}px ${i === 0 ? 99 : 2}px`,
            }}
          />
        ))}
    </div>
  );
}
