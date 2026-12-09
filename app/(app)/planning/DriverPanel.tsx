"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useMemo, useState, type CSSProperties, type DragEvent } from "react";
import { Select } from "@/components/Select";
import { SearchBox } from "@/components/SearchBox";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { createLinks } from "./actions";
import { run } from "./plan";
import type { PlanDepot, PlanDriver, PlanningData } from "./types";
import { OTHER_DEPOT, depotName, driverWarnings, isSerious, plannedOn as plannedOnDay, type Lookup } from "./warnings";

/** Drag data for a driver from the panel onto a board cell. */
export const DRAG_DRIVER = "application/x-tc-driver";

type Group = { key: string; title: string; drivers: PlanDriver[] };

/**
 * The drivers for one day of the week, grouped by their answer: available and
 * not planned yet first. Drag a driver onto a cell, or press Plan.
 */
export function DriverPanel({
  data,
  look,
  depots,
  day,
  onDay,
  onPlan,
  onOpen,
  onText,
}: {
  data: PlanningData;
  look: Lookup;
  depots: Map<string, PlanDepot>;
  day: string;
  onDay: (day: string) => void;
  onPlan: (driverId: string, day: string) => void;
  onOpen: (driverId: string) => void;
  /** Text drivers their link (asks first). */
  onText: () => void;
}) {
  const t = useT("planning");
  const f = useFormat();
  const [query, setQuery] = useState("");
  const [making, setMaking] = useState(false);
  const { week } = data;

  // Drivers with a placement this week, plus anyone planned (also without one).
  const inWeek = useMemo(() => {
    const planned = new Set(data.shifts.map((s) => s.driverId));
    return data.drivers.filter((d) => d.placements.length > 0 || planned.has(d.id));
  }, [data.drivers, data.shifts]);

  const groups = useMemo<Group[]>(() => {
    const q = query.trim().toLowerCase();
    const plannedOn = plannedOnDay(look, day);
    const g: Record<string, PlanDriver[]> = { available: [], noAnswer: [], unavailable: [], planned: [] };
    for (const d of inWeek) {
      if (q && !d.name.toLowerCase().includes(q)) continue;
      const a = d.availability[day];
      g[plannedOn.has(d.id) ? "planned" : a === true ? "available" : a === false ? "unavailable" : "noAnswer"].push(d);
    }
    return [
      { key: "available", title: t.panel.available, drivers: g.available },
      { key: "noAnswer", title: t.panel.noAnswer, drivers: g.noAnswer },
      { key: "unavailable", title: t.panel.unavailable, drivers: g.unavailable },
      { key: "planned", title: t.panel.planned, drivers: g.planned },
    ];
  }, [inWeek, query, day, look, t]);
  const plannedAt = useMemo(() => plannedOnDay(look, day), [look, day]);

  // Links: drivers placed this week.
  const placed = inWeek.filter((d) => d.placements.length > 0);
  const answered = placed.filter((d) => d.link?.answeredAt).length;
  const withoutLink = placed.filter((d) => !d.link).map((d) => d.id);
  const makeLinks = async () => {
    setMaking(true);
    const res = await run(() => createLinks(week.monday, withoutLink), t.unreachable);
    setMaking(false);
    toast(res.ok ? { text: t.links.made(res.made) } : { text: res.error, tone: "crit" });
  };

  const onDragStart = (e: DragEvent, id: string) => {
    e.dataTransfer.setData(DRAG_DRIVER, id);
    e.dataTransfer.effectAllowed = "copy";
  };

  return (
    <aside className="panel glass" aria-label={t.panel.title} style={panel}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t.panel.title}</h2>
        <Select
          ariaLabel={t.panel.dayLabel}
          value={day}
          onChange={onDay}
          options={week.days.map((d) => ({ value: d.iso, label: f.weekdayDay(d.iso) }))}
          height={36}
          width={140}
        />
      </div>
      <SearchBox value={query} onChange={setQuery} placeholder={t.panel.search} label={t.panel.search} width="100%" height={40} />

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 14,
          overflowY: "auto",
          minHeight: 0,
          flex: 1,
          margin: "0 -6px",
          padding: "0 6px",
        }}
      >
        {groups.map((g) => (
          <section key={g.key} aria-label={g.title} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <h3
              style={{ margin: 0, display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600, color: "var(--muted)" }}
            >
              {g.title}
              <span style={{ font: `600 12px ${F.mono}` }}>{g.drivers.length}</span>
            </h3>
            {g.drivers.length === 0 && <p style={{ margin: 0, fontSize: 12, color: "var(--faint)" }}>{t.panel.nobody}</p>}
            {g.drivers.map((d) => {
              const serious = driverWarnings(d, day).some((w) => isSerious(w) && w.code !== "unavailable");
              // Planned already: where. They can still get another shift that day (another route).
              const where = plannedAt.get(d.id);
              const sub = where
                ? where.map((id) => (id === OTHER_DEPOT ? t.warnings.otherDepot : depotName(depots.get(id)))).join(", ")
                : d.placements.length
                      ? d.placements.map((p) => `${depotName(depots.get(p.depotId))}${p.route ? ` · ${p.route}` : ""}`).join(", ")
                      : t.panel.notPlaced;
              const canDrag = data.canEdit;
              return (
                <div
                  key={d.id}
                  draggable={canDrag}
                  onDragStart={canDrag ? (e) => onDragStart(e, d.id) : undefined}
                  style={{ ...row, cursor: canDrag ? "grab" : "default", opacity: g.key === "unavailable" ? 0.75 : 1 }}
                >
                  <button type="button" onClick={() => onOpen(d.id)} aria-label={t.panel.week(d.name)} style={nameBtn}>
                    <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, color: "var(--text)" }}>
                      {serious && <span aria-label={t.cell.warning} title={t.cell.warning} style={warnDot} />}
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</span>
                    </span>
                    <span
                      style={{ fontSize: 11, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                    >
                      {sub}
                    </span>
                  </button>
                  {data.canEdit && (
                    <button
                      type="button"
                      onClick={() => onPlan(d.id, day)}
                      aria-label={t.panel.planAt(d.name, f.weekdayDay(day))}
                      style={planBtn}
                    >
                      {t.panel.plan}
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        ))}
        <p style={{ margin: 0, fontSize: 12, color: "var(--faint)", lineHeight: 1.4 }}>{t.panel.placedOnly}</p>
      </div>

      {data.canEdit && (
        <section
          aria-label={t.links.title}
          style={{ borderTop: "1px solid var(--row-line)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 8 }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>{t.links.title}</h3>
            <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.links.answered(answered, placed.length)}</span>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: "var(--muted)", lineHeight: 1.45 }}>{t.links.intro}</p>
          {withoutLink.length > 0 && (
            <button type="button" className="btn2" onClick={() => void makeLinks()} disabled={making} style={linksBtn}>
              {t.links.makeCount(withoutLink.length)}
            </button>
          )}
          <button
            type="button"
            className="btn1"
            onClick={onText}
            style={{ ...linksBtn, border: 0, background: "var(--btn)", color: "#FFFFFF" }}
          >
            {t.sms.textLinks}
          </button>
        </section>
      )}
    </aside>
  );
}

const panel: CSSProperties = {
  width: 320,
  flex: "none",
  padding: 18,
  borderRadius: 24,
  display: "flex",
  flexDirection: "column",
  gap: 12,
  position: "sticky",
  top: 16,
  maxHeight: "calc(100vh - 32px)",
};

const row: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "6px 8px",
  borderRadius: 12,
  background: "var(--sel-row)",
  border: "1px solid var(--row-line)",
};

const nameBtn: CSSProperties = {
  flex: 1,
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  gap: 1,
  border: 0,
  padding: 0,
  background: "transparent",
  textAlign: "left",
  cursor: "pointer",
  font: "inherit",
};

const planBtn: CSSProperties = {
  height: 30,
  padding: "0 12px",
  borderRadius: 9,
  border: 0,
  background: "var(--btn)",
  color: "#FFFFFF",
  font: `600 12px ${F.body}`,
  cursor: "pointer",
  flex: "none",
};

const linksBtn: CSSProperties = {
  height: 38,
  borderRadius: 10,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  font: `600 13px ${F.body}`,
  cursor: "pointer",
};

export const warnDot: CSSProperties = {
  width: 8,
  height: 8,
  borderRadius: 99,
  background: "var(--warn)",
  flex: "none",
  display: "inline-block",
};
