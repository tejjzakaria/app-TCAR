"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { addDays, daysBetween, mondayOf } from "@/lib/dates";
import { absenceShare, onTimeShare, onTimeTone, sumKpis, type KpiCounts, type KpiRow, type TeamDepot, type TeamKpis } from "@/lib/driver-team";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { badge, card, chip, field, muted } from "../../_ui/styles";
import { DepotTag } from "../depot-tag";

type Sort = "onTime" | "absence" | "damage" | "fines" | "shifts" | "name";

const TONE: Record<"ok" | "warn" | "crit" | "none", string> = { ok: "var(--ok)", warn: "var(--warn)", crit: "var(--crit)", none: "var(--muted)" };

/** ISO week number of the week starting on `monday` (as planning/week.ts, which is server-only). */
function isoWeek(monday: string) {
  const thursday = addDays(mondayOf(monday), 3);
  return Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
}

const pct = (share: number | null) => (share === null ? "–" : `${Math.round(share * 100)}%`);

/**
 * The KPIs below the period switch: the depots (when more than one), four
 * tiles, on time per week, and every driver, sorted by what needs attention.
 */
export function KpiBoard({ kpis, depots }: { kpis: TeamKpis; depots: TeamDepot[] }) {
  const t = useT("team").kpis;
  const [depot, setDepot] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("onTime");

  const rows = kpis.rows.filter((r) => !depot || r.depotId === depot);
  const total = sumKpis(rows);
  const onTime = onTimeShare(total);
  const absence = absenceShare(total);

  // Every week of the period, also the ones without shifts.
  const weeks = Array.from({ length: kpis.weeks }, (_, i) => addDays(kpis.from, 7 * i));
  const perWeek = weeks.map((w) => ({ week: w, t: sumKpis(rows.filter((r) => r.week === w)) }));

  const drivers = byDriver(rows).sort((a, b) => compare(a, b, sort));

  return (
    <>
      {depots.length > 1 && (
        <div role="group" aria-label={t.depots} style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 2, scrollbarWidth: "none" }}>
          <button type="button" className="press" aria-pressed={!depot} onClick={() => setDepot(null)} style={{ ...chip(!depot), minHeight: 40, fontSize: 14, flex: "none" }}>
            {t.allDepots}
          </button>
          {depots.map((d) => (
            <button
              key={d.id}
              type="button"
              className="press"
              aria-pressed={depot === d.id}
              onClick={() => setDepot(d.id)}
              style={{ ...chip(depot === d.id), minHeight: 40, fontSize: 14, flex: "none", whiteSpace: "nowrap" }}
            >
              <DepotTag depot={d} size={13} />
            </button>
          ))}
        </div>
      )}

      {total.shifts + total.sick === 0 ? (
        <section className="glass" style={card}>
          <p style={muted}>{t.nothing}</p>
        </section>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
            <Tile value={pct(onTime)} label={t.tiles.onTime} sub={t.tiles.onTimeSub(total.onTime, total.timed)} tone={TONE[onTimeTone(onTime)]} />
            <Tile
              value={pct(absence)}
              label={t.tiles.absence}
              sub={t.tiles.absenceSub(total.sick, total.noShow)}
              tone={absence !== null && absence > 0.1 ? "var(--warn)" : "var(--text)"}
            />
            <Tile value={String(total.damage)} label={t.tiles.damage} sub={t.tiles.per100(per100(total.damage, total.shifts))} tone={total.damage ? "var(--warn)" : "var(--text)"} />
            <Tile value={String(total.fines)} label={t.tiles.fines} sub={t.tiles.per100(per100(total.fines, total.shifts))} tone={total.fines ? "var(--warn)" : "var(--text)"} />
          </div>
          <p style={{ ...muted, fontSize: 13, margin: "-2px 6px 0" }}>{t.shiftsLine(total.shifts, drivers.length)}</p>

          <section className="glass" aria-labelledby="kpi-trend" style={{ ...card, display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 id="kpi-trend" style={{ margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".12em", color: "var(--muted)" }}>
              {t.trend.toUpperCase()}
            </h2>
            <div role="list" style={{ display: "grid", gridTemplateColumns: `repeat(${perWeek.length}, minmax(0, 1fr))`, gap: perWeek.length > 6 ? 4 : 8, alignItems: "end", height: 120 }}>
              {perWeek.map(({ week, t: w }) => {
                const share = onTimeShare(w);
                return (
                  <div key={week} role="listitem" aria-label={t.trendWeek(isoWeek(week), pct(share))} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, height: "100%", justifyContent: "flex-end" }}>
                    {perWeek.length <= 6 && <span style={{ fontSize: 11, fontWeight: 700, color: TONE[onTimeTone(share)] }}>{pct(share)}</span>}
                    <span
                      aria-hidden="true"
                      style={{
                        width: "100%",
                        maxWidth: 34,
                        height: share === null ? 4 : `${Math.max(4, share * 80)}px`,
                        borderRadius: 6,
                        background: share === null ? "var(--field)" : TONE[onTimeTone(share)],
                        opacity: share === null ? 1 : 0.85,
                      }}
                    />
                    <span style={{ font: `500 10px ${F.mono}`, color: "var(--muted)" }}>{isoWeek(week)}</span>
                  </div>
                );
              })}
            </div>
            <p style={{ ...muted, fontSize: 12 }}>{t.trendHint}</p>
          </section>

          <section aria-labelledby="kpi-drivers" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, margin: "4px 6px 0" }}>
              <h2 id="kpi-drivers" style={{ margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".12em", color: "var(--muted)" }}>
                {t.drivers.toUpperCase()}
              </h2>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--muted)" }}>
                {t.sortBy}
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} style={{ ...field, height: 36, width: "auto", fontSize: 14, padding: "0 8px" }}>
                  {(["onTime", "absence", "damage", "fines", "shifts", "name"] as const).map((k) => (
                    <option key={k} value={k}>
                      {t.sorts[k]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
              {drivers.map((d) => (
                <li key={d.driverId}>
                  <DriverRow d={d} />
                </li>
              ))}
            </ol>
          </section>
          <p style={{ ...muted, fontSize: 12, margin: "0 6px" }}>{t.explain}</p>
        </>
      )}
    </>
  );
}

type DriverKpis = KpiCounts & { driverId: string; name: string; me: boolean };

function byDriver(rows: KpiRow[]): DriverKpis[] {
  const map = new Map<string, KpiRow[]>();
  for (const r of rows) map.set(r.driverId, [...(map.get(r.driverId) ?? []), r]);
  return [...map.values()].map((list) => ({ driverId: list[0].driverId, name: list[0].name, me: list[0].me, ...sumKpis(list) }));
}

/** Worst first for the KPIs (lowest on time, most absence, damage, fines); most shifts first; names A–Z. */
function compare(a: DriverKpis, b: DriverKpis, sort: Sort): number {
  const byName = a.name.localeCompare(b.name);
  switch (sort) {
    case "onTime":
      return (onTimeShare(a) ?? 2) - (onTimeShare(b) ?? 2) || byName;
    case "absence":
      return (absenceShare(b) ?? -1) - (absenceShare(a) ?? -1) || byName;
    case "damage":
      return b.damage - a.damage || byName;
    case "fines":
      return b.fines - a.fines || byName;
    case "shifts":
      return b.shifts - a.shifts || byName;
    default:
      return byName;
  }
}

const per100 = (n: number, shifts: number) => (shifts ? Math.round((n / shifts) * 1000) / 10 : 0);

function Tile({ value, label, sub, tone }: { value: string; label: string; sub: string; tone: string }) {
  return (
    <div className="glass" style={{ borderRadius: 18, padding: "12px 12px 10px", minWidth: 0 }}>
      <div style={{ font: `700 24px ${F.display}`, color: tone }}>{value}</div>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 11.5, color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</div>
    </div>
  );
}

function DriverRow({ d }: { d: DriverKpis }) {
  const t = useT("team").kpis;
  const onTime = onTimeShare(d);
  const absent = d.sick + d.noShow;
  const tag = (text: string, color: string, background: string) => ({ text, color, background });
  const tags = [
    tag(`${t.short.onTime} ${pct(onTime)}`, TONE[onTimeTone(onTime)], onTimeTone(onTime) === "ok" || onTime === null ? "var(--field)" : `var(--${onTimeTone(onTime)}-bg)`),
    tag(t.short.absent(absent), absent ? "var(--warn)" : "var(--text2)", absent ? "var(--warn-bg)" : "var(--field)"),
    tag(t.short.damage(d.damage), d.damage ? "var(--warn)" : "var(--text2)", d.damage ? "var(--warn-bg)" : "var(--field)"),
    tag(t.short.fines(d.fines), d.fines ? "var(--warn)" : "var(--text2)", d.fines ? "var(--warn-bg)" : "var(--field)"),
  ];
  return (
    <div className="glass" style={{ borderRadius: 20, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
        <span style={{ fontSize: 15, fontWeight: 700, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {d.name}
          {d.me && <span style={{ marginLeft: 6, fontSize: 12, color: "var(--green)" }}>{t.you}</span>}
        </span>
        <span style={{ font: `500 12px ${F.mono}`, color: "var(--text2)", flex: "none" }}>{t.short.shifts(d.shifts)}</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {tags.map(({ text, ...look }) => (
          <span key={text} style={{ ...badge, fontSize: 11.5, padding: "3px 9px", ...look }}>
            {text}
          </span>
        ))}
      </div>
    </div>
  );
}
