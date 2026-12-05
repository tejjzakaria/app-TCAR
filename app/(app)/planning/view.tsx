"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Icon, ICONS } from "@/components/Icon";
import { CountUp } from "@/components/CountUp";
import { Topbar } from "@/components/Topbar";
import { EmptyState } from "@/components/EmptyState";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { Formatters } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { markShiftFilled, restoreShiftFilled } from "./actions";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type Day = { iso: string; d: string; n: number };

/** Per depot, per weekday: [shifts needed, shifts filled]. */
export type Depot = {
  id: string;
  name: string;
  area: string;
  w: [number, number][];
};

/** An open shift; `key` is `<depot id>-<day index>` into the depot's week. */
export type OpenShift = {
  key: string;
  depotId: string;
  day: string;
  depot: string;
  when: string;
  need: number;
  fill: number;
};

export type PlanningData = {
  week: { monday: string; label: string; range: string } | null;
  prevWeek: string | null;
  nextWeek: string | null;
  days: Day[];
  depots: Depot[];
  openShifts: OpenShift[];
};

const CUBE = (
  <svg viewBox="0 0 28 28" aria-hidden="true" style={{ width: 28, height: 28, flex: "none" }}>
    <path d="M14 2L26 9L14 16L2 9Z" fill="#37B34A" />
    <path d="M2 9L14 16V27L2 20Z" fill="#006838" />
    <path d="M26 9L14 16V27L26 20Z" fill="#009345" />
  </svg>
);

const glassPanel: CSSProperties = {
  borderRadius: 24,
  background: "var(--glass)",
  border: "1px solid var(--glass-line)",
  backdropFilter: "blur(28px) saturate(1.6)",
  WebkitBackdropFilter: "blur(28px) saturate(1.6)",
  boxShadow: "var(--glass-sh)",
};

const weekBtn: CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  cursor: "pointer",
  display: "grid",
  placeItems: "center",
};

const weekBtnOff: CSSProperties = { opacity: 0.4, cursor: "default" };

type Cell = {
  num: string;
  label: string;
  icon: string;
  bg: string;
  line: string;
  fg: string;
  numFg: string;
  tip: string;
};

/**
 * Roster cells for the week. Shifts listed in `shifts` (the open shifts when the
 * page opened) show their local state: fully filled when marked done, else the
 * filled count they started with.
 */
function buildRoster(depots: Depot[], shifts: OpenShift[], done: Record<string, boolean>, t: Messages<"planning">, fmt: Formatters) {
  // Day i of the week (0 = Monday) as "Mon" / "ma".
  const dayName = (i: number) => fmt.dayShort((i + 1) % 7);
  const local = new Map(shifts.map((o) => [o.key, o]));
  let totalNeeded = 0;
  let openTotal = 0;
  const gapOf: Record<string, number> = {};
  const grid = depots.map((dp) => ({
    id: dp.id,
    name: dp.name,
    area: dp.area,
    cells: dp.w.map(([need, served], i): Cell => {
      const key = `${dp.id}-${i}`;
      const o = local.get(key);
      const fill = o ? Math.min(o.fill, need) : served;
      const f = done[key] ? need : fill;
      const gap = need - f;
      gapOf[key] = o ? o.need - o.fill : need - fill;
      totalNeeded += need;
      openTotal += gap;
      if (need === 0)
        return {
          num: "—",
          label: t.cell.noShifts,
          icon: "",
          bg: "var(--head)",
          line: "var(--row-line)",
          fg: "var(--faint)",
          numFg: "var(--faint)",
          tip: t.cell.tipNone(dp.name, dayName(i)),
        };
      if (gap > 0)
        return {
          num: `${f}/${need}`,
          label: t.cell.open(gap),
          icon: "!",
          bg: "var(--warn-bg)",
          line: "var(--warn-line)",
          fg: "var(--warn)",
          numFg: "var(--text)",
          tip: t.cell.tipOpen(dp.name, dayName(i), f, need),
        };
      return {
        num: `${f}/${need}`,
        label: t.cell.covered,
        icon: "✓",
        bg: "var(--ok-bg)",
        line: "var(--ok-line)",
        fg: "var(--ok)",
        numFg: "var(--text)",
        tip: t.cell.tipFull(dp.name, dayName(i), need),
      };
    }),
  }));
  const coverPct = totalNeeded > 0 ? `${Math.round(((totalNeeded - openTotal) / totalNeeded) * 100)}%` : "—";
  return { grid, gapOf, totalNeeded, openTotal, coverPct };
}

// ── View ──────────────────────────────────────────────────────────────────

export function PlanningView({ week, prevWeek, nextWeek, days, depots, openShifts }: PlanningData) {
  const t = useT("planning");
  const tc = useT("common");
  const page = useT("pages").app.planning;
  const fmt = useFormat();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  // The open shifts as the page opened, so marked ones stay listed (with Undo)
  // after the server data refreshes. The view is keyed by week, so this resets.
  const [shifts] = useState(openShifts);
  const { grid, gapOf, totalNeeded, openTotal, coverPct } = buildRoster(depots, shifts, done, t, fmt);

  const setShift = (o: OpenShift, filled: boolean) => {
    setDone((s) => ({ ...s, [o.key]: filled }));
    setError(null);
    startTransition(async () => {
      const res = await (filled ? markShiftFilled(o.depotId, o.day) : restoreShiftFilled(o.depotId, o.day, o.fill)).catch(() => ({
        ok: false as const,
        error: t.unreachable,
      }));
      if (!res.ok) {
        setDone((s) => ({ ...s, [o.key]: !filled }));
        setError(res.error);
      }
    });
  };
  const goTo = (monday: string | null) => {
    if (monday) router.push(`/planning?week=${monday}`);
  };

  const tiles = [
    { value: totalNeeded, label: t.tiles.needed },
    { value: openTotal, label: t.tiles.open },
    { value: coverPct, label: t.tiles.covered },
  ];

  return (
    <>
      <Topbar eyebrow={page.eyebrow} heading={page.heading} />

      <div
        className="tiles"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {tiles.map((tile) => (
          <div
            key={tile.label}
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
                <CountUp value={tile.value} />
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{tile.label}</div>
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
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            className="btn2"
            aria-label={t.prevWeek}
            disabled={!prevWeek}
            onClick={() => goTo(prevWeek)}
            style={{ ...weekBtn, ...(prevWeek ? null : weekBtnOff) }}
          >
            <Icon d="M15 18l-6-6 6-6" />
          </button>
          <div style={{ padding: "0 10px", color: "var(--text)" }}>
            <div style={{ font: `700 17px ${F.display}` }}>{week ? week.label : t.noRoster}</div>
            <div style={{ fontSize: 13, color: "var(--muted)" }}>{week ? week.range : t.noWeeks}</div>
          </div>
          <button
            type="button"
            className="btn2"
            aria-label={t.nextWeek}
            disabled={!nextWeek}
            onClick={() => goTo(nextWeek)}
            style={{ ...weekBtn, ...(nextWeek ? null : weekBtnOff) }}
          >
            <Icon d="M9 18l6-6-6-6" />
          </button>
        </div>
      </div>

      <div className="wrap" style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        {/* Weekly roster grid */}
        <section
          style={{
            ...glassPanel,
            flex: 1,
            minWidth: 0,
            padding: 18,
            overflowX: "auto",
          }}
        >
          <div
            style={{
              minWidth: 760,
              display: "grid",
              gridTemplateColumns: "170px repeat(7, minmax(0, 1fr))",
              gap: 8,
            }}
          >
            <div
              style={{
                fontSize: 12,
                color: "var(--muted)",
                padding: "6px 4px",
              }}
            >
              {t.depot}
            </div>
            {days.map((dy) => (
              <div key={dy.iso} style={{ textAlign: "center", padding: "6px 0" }}>
                <div
                  style={{
                    font: `500 11px ${F.mono}`,
                    letterSpacing: ".1em",
                    color: "var(--faint)",
                  }}
                >
                  {dy.d}
                </div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{dy.n}</div>
              </div>
            ))}
            {grid.map((row) => [
              <div
                key={row.id}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  padding: "0 4px",
                }}
              >
                <div style={{ fontSize: 14, fontWeight: 600 }}>{row.name}</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>{row.area}</div>
              </div>,
              ...row.cells.map((c, i) => (
                <div
                  key={`${row.id}-${i}`}
                  title={c.tip}
                  style={{
                    height: 88,
                    borderRadius: 14,
                    padding: 10,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    background: c.bg,
                    border: `1px solid ${c.line}`,
                  }}
                >
                  <div style={{ font: `700 16px ${F.display}`, color: c.numFg }}>{c.num}</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: c.fg }}>
                    <span aria-hidden="true">{c.icon}</span> {c.label}
                  </div>
                </div>
              )),
            ])}
          </div>
          {(!week || grid.length === 0) && (
            <EmptyState icon={ICONS.planning} title={week ? t.empty.noDepotsTitle : t.empty.noRosterTitle}>
              {week ? t.empty.noDepotsBody : t.empty.noRosterBody}
            </EmptyState>
          )}
          <div
            style={{
              display: "flex",
              gap: 18,
              marginTop: 14,
              fontSize: 12,
              color: "var(--muted)",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 4,
                  background: "var(--ok-bg)",
                  border: "1px solid var(--ok-line)",
                }}
              />
              ✓ {t.legend.full}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 4,
                  background: "var(--warn-bg)",
                  border: "1px solid var(--warn-line)",
                }}
              />
              ! {t.legend.open}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 4,
                  background: "var(--head)",
                  border: "1px solid var(--row-line)",
                }}
              />
              {t.legend.none}
            </span>
          </div>
        </section>

        {/* Open shifts */}
        <aside
          className="panel"
          style={{
            ...glassPanel,
            width: 320,
            flex: "none",
            padding: 20,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t.openShifts}</h2>
          <p
            style={{
              margin: "0 0 4px",
              fontSize: 13,
              lineHeight: 1.45,
              color: "var(--muted)",
            }}
          >
            {t.openIntro}
          </p>
          {error && (
            <p
              role="alert"
              style={{
                margin: 0,
                fontSize: 13,
                fontWeight: 600,
                color: "var(--crit)",
              }}
            >
              {error}
            </p>
          )}
          {shifts.length === 0 && (
            <EmptyState compact icon={ICONS.check} title={t.noOpenTitle}>
              {t.noOpenBody}
            </EmptyState>
          )}
          {shifts.map((o) => {
            const isDone = !!done[o.key];
            const n = gapOf[o.key];
            const count = isDone ? t.filledCount(n) : t.openCount(n);
            return (
              <div
                key={o.key}
                style={{
                  borderRadius: 14,
                  border: "1px solid var(--row-line)",
                  padding: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  background: isDone ? "var(--sel-row)" : "var(--sel)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{o.depot}</div>
                    <div style={{ fontSize: 13, color: "var(--muted)" }}>{o.when}</div>
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: isDone ? "var(--ok)" : "var(--warn)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {count}
                  </span>
                </div>
                {isDone ? (
                  <div
                    role="status"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: 13,
                      fontWeight: 600,
                      color: "var(--ok)",
                    }}
                  >
                    ✓ {t.assigned}
                    <button
                      type="button"
                      onClick={() => setShift(o, false)}
                      style={{
                        border: 0,
                        background: "transparent",
                        font: `600 13px ${F.body}`,
                        color: "var(--text2)",
                        textDecoration: "underline",
                        cursor: "pointer",
                        minHeight: 32,
                      }}
                    >
                      {tc.undo}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn1"
                    onClick={() => setShift(o, true)}
                    style={{
                      height: 40,
                      border: 0,
                      borderRadius: 10,
                      background: "var(--btn)",
                      color: "#FFFFFF",
                      font: `600 13px ${F.body}`,
                      cursor: "pointer",
                    }}
                  >
                    {t.assign}
                  </button>
                )}
              </div>
            );
          })}
        </aside>
      </div>
    </>
  );
}
