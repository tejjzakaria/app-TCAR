"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useMemo, useState, type CSSProperties } from "react";
import { Icon } from "@/components/Icon";
import { CountUp } from "@/components/CountUp";
import { Topbar } from "@/components/Topbar";
import { Select } from "@/components/Select";
import { F } from "@/lib/fonts";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

/** One month of a series: "Nov", "2026", value. */
export type MonthPoint = { m: string; y: string; v: number };
export type Tile = { value: string; label: string; badge?: string };
export type ReportsData = {
  /** Latest year with report data: "2026 so far". */
  year: string;
  /** Drivers placed per month (months without a value are left out). */
  placed: MonthPoint[];
  /** Average days from application to placement. */
  days: MonthPoint[];
  /** Active drivers at month end. */
  active: MonthPoint[];
  /** Still working after 90 days, highest first. */
  retention: { name: string; v: number }[];
  /** "All partners" followed by every partner name. */
  partners: string[];
  tiles: Tile[];
};

type Tick = { v: number; b: string };
type Range = { lo: number; hi: number };

/** 1, 2 or 5 times a power of ten, at least `x`. */
function niceStep(x: number) {
  const p = 10 ** Math.floor(Math.log10(x));
  const f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/** The design's axis range when every value fits in it; otherwise a rounded range that does. */
function fitRange(values: number[], lo: number, hi: number, intervals: number, fromZero = false): Range {
  if (!values.length) return { lo, hi };
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min >= lo && max <= hi) return { lo, hi };
  const from = fromZero ? 0 : Math.min(min, lo);
  let step = niceStep(Math.max(max - from, 1) / intervals);
  for (let i = 0; i < 30; i++) {
    const start = fromZero ? 0 : Math.floor(from / step) * step;
    if (start + step * intervals >= max) return { lo: start, hi: start + step * intervals };
    step = niceStep(step * 1.01);
  }
  return { lo: from, hi: max };
}

function ticksFor({ lo, hi }: Range, intervals: number): Tick[] {
  return Array.from({ length: intervals + 1 }, (_, i) => ({
    v: Number((lo + ((hi - lo) * i) / intervals).toFixed(6)),
    b: `${(i / intervals) * 100}%`,
  }));
}

/** 6 → "6", 3.7000000001 → "3.7" */
const num = (n: number) => String(Number(n.toFixed(1)));
const daysText = (n: number) => `${num(n)} day${n === 1 ? "" : "s"}`;

type Period = "ytd" | "h2";
type Point = { m: string; x: string; y: string; tip: string };

function line(data: MonthPoint[], { lo, hi }: Range, unit: string) {
  const n = data.length;
  const raw = data.map((d, i) => {
    const x = n === 1 ? 50 : (i / (n - 1)) * 100;
    const y = 100 - ((d.v - lo) / (hi - lo)) * 100;
    return { m: d.m, year: d.y, v: d.v, x, y };
  });
  const pts: Point[] = raw.map((p) => ({
    m: p.m[0],
    x: `${p.x.toFixed(2)}%`,
    y: `${p.y.toFixed(2)}%`,
    tip: `${p.m} ${p.year}: ${num(p.v)}${unit}`,
  }));
  const path = raw.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ");
  return { pts, path };
}

const CUBE = (
  <svg viewBox="0 0 28 28" aria-hidden="true" style={{ width: 28, height: 28, flex: "none" }}>
    <path d="M14 2L26 9L14 16L2 9Z" fill="#37B34A" />
    <path d="M2 9L14 16V27L2 20Z" fill="#006838" />
    <path d="M26 9L14 16V27L26 20Z" fill="#009345" />
  </svg>
);

const card: CSSProperties = {
  borderRadius: 24,
  padding: "20px 22px",
  display: "flex",
  flexDirection: "column",
  gap: 14,
};

const h2: CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600 };
const axisLabel: CSSProperties = {
  font: `400 11px ${F.mono}`,
  color: "var(--faint)",
};
const tickLabel: CSSProperties = {
  position: "absolute",
  left: -28,
  top: -8,
  ...axisLabel,
};

function Ticks({ ticks, left }: { ticks: Tick[]; left: number }) {
  return (
    <>
      {ticks.map((tk) => (
        <div
          key={tk.v}
          style={{
            position: "absolute",
            left,
            right: 0,
            bottom: tk.b,
            borderTop: "1px solid var(--row-line)",
          }}
        >
          <span style={tickLabel}>{tk.v}</span>
        </div>
      ))}
    </>
  );
}

/** Line chart with dots (title tooltips) and the last value labelled. */
function LineChart({
  height,
  ticks,
  pts,
  path,
  lastLabel,
}: {
  height: number;
  ticks: Tick[];
  pts: Point[];
  path: string;
  lastLabel: string;
}) {
  const last = pts[pts.length - 1];
  if (!last) return <Empty height={height} />;
  return (
    <>
      <div style={{ position: "relative", height, marginLeft: 28 }}>
        <Ticks ticks={ticks} left={0} />
        <svg
          key={path}
          className="draw"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            overflow: "visible",
          }}
        >
          <path
            d={path}
            style={{
              fill: "none",
              stroke: "var(--bar)",
              strokeWidth: 2,
              vectorEffect: "non-scaling-stroke",
              strokeLinejoin: "round",
            }}
          />
        </svg>
        {pts.map((p, i) => (
          <div
            key={`${path}-${i}`}
            className="dot"
            title={p.tip}
            style={{
              position: "absolute",
              left: p.x,
              top: p.y,
              width: 10,
              height: 10,
              borderRadius: "50%",
              background: "var(--bar)",
              boxShadow: "0 0 0 2px var(--dot-ring)",
              transform: "translate(-50%, -50%)",
              ["--i" as string]: i,
            }}
          />
        ))}
        <span
          style={{
            position: "absolute",
            right: -4,
            top: last.y,
            transform: "translate(0, -160%)",
            font: `600 12px ${F.body}`,
          }}
        >
          {lastLabel}
        </span>
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginLeft: 28,
        }}
      >
        {pts.map((p, i) => (
          <span
            key={i}
            style={{
              ...axisLabel,
              width: 0,
              display: "flex",
              justifyContent: "center",
            }}
          >
            {p.m}
          </span>
        ))}
      </div>
    </>
  );
}

function Empty({ height }: { height: number }) {
  return (
    <div
      style={{
        height,
        display: "grid",
        placeItems: "center",
        fontSize: 13,
        color: "var(--muted)",
      }}
    >
      No data for this period yet.
    </div>
  );
}

// ── View ──────────────────────────────────────────────────────────────────

export function ReportsView({
  year,
  placed: PLACED,
  days: DAYS,
  active: ACTIVE,
  retention: RETENTION,
  partners: PARTNERS,
  tiles: TILES,
}: ReportsData) {
  const [period, setPeriod] = useState<Period>("ytd");

  // Axis ranges cover every month, so they stay put when the period changes.
  const axes = useMemo(() => {
    const placed = fitRange(
      PLACED.map((p) => p.v),
      0,
      40,
      4,
      true,
    );
    const days = fitRange(
      DAYS.map((p) => p.v),
      8,
      18,
      2,
    );
    const active = fitRange(
      ACTIVE.map((p) => p.v),
      300,
      420,
      2,
    );
    return {
      placed,
      days,
      active,
      ticksPlaced: ticksFor(placed, 4),
      ticksDays: ticksFor(days, 2),
      ticksActive: ticksFor(active, 2),
    };
  }, [PLACED, DAYS, ACTIVE]);

  const v = useMemo(() => {
    const cut = (a: MonthPoint[]) => (period === "ytd" ? a.filter((p) => p.y === year) : a.slice(-6));

    const placedRaw = cut(PLACED);
    const placed = placedRaw.map((p, i) => ({
      key: `${p.y}-${p.m}`,
      m: p.m.toUpperCase(),
      v: p.v,
      h: `${(p.v / axes.placed.hi) * 100}%`,
      last: i === placedRaw.length - 1,
      tip: `${p.m} ${p.y}: ${p.v} drivers placed`,
    }));

    const daysRaw = cut(DAYS);
    const days = line(daysRaw, axes.days, " days on average");

    const actRaw = cut(ACTIVE);
    const act = line(actRaw, axes.active, " active drivers");

    const daysFirst = daysRaw[0]?.v;
    const daysLast = daysRaw[daysRaw.length - 1]?.v;
    const actFirst = actRaw[0]?.v;
    const actLast = actRaw[actRaw.length - 1]?.v;

    return {
      placed,
      placedSum: placed.reduce((t, m) => t + m.v, 0),
      days,
      daysLast,
      daysGain: daysFirst === undefined || daysLast === undefined ? null : daysFirst - daysLast,
      act,
      actLast,
      activeGain: actFirst === undefined || actLast === undefined ? null : actLast - actFirst,
    };
  }, [period, year, PLACED, DAYS, ACTIVE, axes]);

  const periodBtn = (active: boolean): CSSProperties => ({
    height: 36,
    padding: "0 14px",
    border: 0,
    borderRadius: 10,
    cursor: "pointer",
    font: `600 13px ${F.body}`,
    color: "var(--text)",
    background: active ? "var(--sel)" : "transparent",
  });

  return (
    <>
      <Topbar eyebrow="INSIGHTS" heading="Reports" />

      <div
        className="tiles"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {TILES.map((t) => (
          <div
            key={t.label}
            className="glass lift"
            style={{
              borderRadius: 22,
              padding: "14px 18px",
              display: "flex",
              alignItems: "center",
              gap: 14,
            }}
          >
            {CUBE}
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  font: `700 24px ${F.display}`,
                  letterSpacing: "-.03em",
                  color: "var(--text)",
                }}
              >
                <CountUp value={t.value} />
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
                {t.label}
                {t.badge && (
                  <>
                    {" "}
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "1px 7px",
                        borderRadius: 99,
                        background: "#E6F6B0",
                        color: "#2E4304",
                      }}
                    >
                      {t.badge}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <div
            role="group"
            aria-label="Period"
            style={{
              display: "flex",
              gap: 4,
              padding: 4,
              borderRadius: 14,
              background: "var(--chip)",
            }}
          >
            <button type="button" onClick={() => setPeriod("ytd")} aria-pressed={period === "ytd"} style={periodBtn(period === "ytd")}>
              {year} so far
            </button>
            <button type="button" onClick={() => setPeriod("h2")} aria-pressed={period !== "ytd"} style={periodBtn(period !== "ytd")}>
              Last 6 months
            </button>
          </div>
          <Select variant="pill" label="Partner" defaultValue={PARTNERS[0]} options={PARTNERS.map((p) => ({ value: p, label: p }))} />
        </div>
        <button
          type="button"
          className="btn2"
          style={{
            height: 44,
            padding: "0 16px",
            borderRadius: 12,
            border: "1px solid var(--line)",
            background: "var(--field)",
            font: `600 13px ${F.body}`,
            color: "var(--text)",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Icon d="M12 3v12M7 10l5 5 5-5M5 21h14" size={16} />
          Download PDF
        </button>
      </div>

      <div
        className="g2"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {/* Drivers placed per month */}
        <section className="glass" style={card}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
            }}
          >
            <h2 style={h2}>Drivers placed per month</h2>
            <span style={{ font: `700 18px ${F.display}` }}>{v.placedSum} placed</span>
          </div>
          <div style={{ position: "relative", height: 210, paddingLeft: 28 }}>
            <Ticks ticks={axes.ticksPlaced} left={28} />
            <div
              style={{
                position: "absolute",
                left: 28,
                right: 0,
                top: 0,
                bottom: 0,
                display: "flex",
                alignItems: "flex-end",
                gap: 10,
              }}
            >
              {v.placed.map((m, i) => (
                <div
                  key={m.key}
                  title={m.tip}
                  style={{
                    flex: 1,
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "flex-end",
                    alignItems: "center",
                  }}
                >
                  {m.last && <span style={{ font: `600 12px ${F.body}`, marginBottom: 4 }}>{m.v}</span>}
                  <div
                    className="bar grow-y"
                    style={{
                      width: "100%",
                      maxWidth: 32,
                      height: m.h,
                      borderRadius: "4px 4px 0 0",
                      background: "var(--bar)",
                      ["--i" as string]: i,
                    }}
                  />
                </div>
              ))}
            </div>
            {v.placed.length === 0 && (
              <div style={{ position: "absolute", inset: 0 }}>
                <Empty height={210} />
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 10, paddingLeft: 28 }}>
            {v.placed.map((m) => (
              <div key={m.key} style={{ ...axisLabel, flex: 1, textAlign: "center" }}>
                {m.m}
              </div>
            ))}
          </div>
        </section>

        {/* Days from application to placement */}
        <section className="glass" style={card}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
            }}
          >
            <h2 style={h2}>Days from application to placement</h2>
            {v.daysGain !== null && (
              <span
                style={{
                  fontSize: 13,
                  color: v.daysGain >= 0 ? "var(--ok)" : "var(--warn)",
                  fontWeight: 600,
                }}
              >
                {v.daysGain >= 0 ? "Faster" : "Slower"} by {daysText(Math.abs(v.daysGain))}
              </span>
            )}
          </div>
          <LineChart
            height={210}
            ticks={axes.ticksDays}
            pts={v.days.pts}
            path={v.days.path}
            lastLabel={v.daysLast === undefined ? "" : daysText(v.daysLast)}
          />
        </section>

        {/* Still working after 90 days */}
        <section className="glass" style={card}>
          <div>
            <h2 style={h2}>Still working after 90 days</h2>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>Share of drivers placed in {year}, by partner</div>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 14,
              marginTop: 4,
            }}
          >
            {RETENTION.length === 0 && <div style={{ fontSize: 13, color: "var(--muted)" }}>No retention figures yet.</div>}
            {RETENTION.map((r, i) => (
              <div
                key={r.name}
                title={`${r.name}: ${r.v}% still working after 90 days`}
                style={{
                  display: "grid",
                  gridTemplateColumns: "110px minmax(0, 1fr) 44px",
                  alignItems: "center",
                  gap: 12,
                  fontSize: 14,
                }}
              >
                <span style={{ fontWeight: 500 }}>{r.name}</span>
                <div
                  style={{
                    height: 12,
                    borderRadius: 99,
                    background: "var(--chip)",
                  }}
                >
                  <div
                    className="bar grow-x"
                    style={{
                      height: 12,
                      borderRadius: 99,
                      background: "var(--bar)",
                      width: `${r.v}%`,
                      ["--r" as string]: i,
                    }}
                  />
                </div>
                <span
                  style={{
                    fontWeight: 600,
                    textAlign: "right",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {r.v}%
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Active drivers at month end */}
        <section className="glass" style={card}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
            }}
          >
            <h2 style={h2}>Active drivers at month end</h2>
            {v.activeGain !== null && (
              <span
                style={{
                  fontSize: 13,
                  color: v.activeGain >= 0 ? "var(--ok)" : "var(--warn)",
                  fontWeight: 600,
                }}
              >
                {v.activeGain < 0 ? "−" : "+"}
                {Math.abs(v.activeGain)} in this period
              </span>
            )}
          </div>
          <LineChart
            height={170}
            ticks={axes.ticksActive}
            pts={v.act.pts}
            path={v.act.path}
            lastLabel={v.actLast === undefined ? "" : String(v.actLast)}
          />
        </section>
      </div>
    </>
  );
}
