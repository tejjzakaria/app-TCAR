"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties, type DragEvent } from "react";
import { nlClock } from "@/lib/van-check";
import { Icon, ICONS } from "@/components/Icon";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { DRAG_DRIVER, warnDot } from "./DriverPanel";
import { dayKey } from "./plan";
import type { PlanDay, PlanShift, PlanningData } from "./types";
import { depotName, isSerious, shiftWarnings, shortName, type Lookup } from "./warnings";

/** Drag data for a planned shift moved to another cell. */
const DRAG_SHIFT = "application/x-tc-shift";

/**
 * The week as a grid: a row per depot, a column per day. Each cell shows how
 * many drivers are planned against how many are needed, the planned drivers,
 * and a + to plan one more. Drivers can be dragged between cells.
 */
export function Board({
  data,
  look,
  days,
  onDay,
  onAdd,
  onShift,
  onDropDriver,
  onMoveShift,
}: {
  data: PlanningData;
  look: Lookup;
  days: Map<string, PlanDay>;
  onDay: (depotId: string, day: string) => void;
  onAdd: (depotId: string, day: string) => void;
  onShift: (shift: PlanShift) => void;
  onDropDriver: (driverId: string, depotId: string, day: string) => void;
  onMoveShift: (shift: PlanShift, depotId: string, day: string) => void;
}) {
  const t = useT("planning");
  const f = useFormat();
  const [over, setOver] = useState<string | null>(null);
  const { week, depots, canEdit } = data;
  // Phones show one day at a time: today in this week, otherwise Monday.
  const [picked, setPicked] = useState<string | null>(null);
  const phoneDay = week.days.find((d) => d.iso === picked) ?? week.days.find((d) => d.iso === week.today) ?? week.days[0];

  // Live status for today's shifts: the clock ticks every 30 seconds and the
  // board reloads every 2 minutes (while the tab is visible) to pick up clock-ins.
  const router = useRouter();
  const showsToday = week.days.some((d) => d.iso === week.today);
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    if (!showsToday) return;
    const tick = () => setNow(nlClock(new Date()));
    const first = setTimeout(tick, 0);
    const clock = setInterval(tick, 30_000);
    const reload = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 120_000);
    return () => {
      clearTimeout(first);
      clearInterval(clock);
      clearInterval(reload);
    };
  }, [showsToday, router]);
  const byCell = new Map<string, PlanShift[]>();
  for (const s of data.shifts) {
    const k = dayKey(s.depotId, s.day);
    byCell.set(k, [...(byCell.get(k) ?? []), s]);
  }

  const accepts = (e: DragEvent) => canEdit && (e.dataTransfer.types.includes(DRAG_DRIVER) || e.dataTransfer.types.includes(DRAG_SHIFT));
  const drop = (e: DragEvent, depotId: string, day: string) => {
    setOver(null);
    if (!accepts(e)) return;
    e.preventDefault();
    const driverId = e.dataTransfer.getData(DRAG_DRIVER);
    const shiftId = e.dataTransfer.getData(DRAG_SHIFT);
    if (driverId) onDropDriver(driverId, depotId, day);
    else if (shiftId) {
      const s = data.shifts.find((x) => x.id === shiftId);
      if (s && (s.depotId !== depotId || s.day !== day)) onMoveShift(s, depotId, day);
    }
  };

  /** One depot's day: planned/needed, the drivers, and +. Shared by the week grid and the phone day list. */
  const renderCell = (dp: PlanningData["depots"][number], d: PlanningData["week"]["days"][number], inGrid = true) => {
    const k = dayKey(dp.id, d.iso);
    const settings = days.get(k);
    const needed = settings?.needed ?? 0;
    const shifts = (byCell.get(k) ?? []).sort((a, b) => (a.route ?? "~").localeCompare(b.route ?? "~", undefined, { numeric: true }));
    const planned = shifts.length;
    const tone = needed === 0 && planned === 0 ? "none" : planned < needed ? "open" : "full";
    const name = depotName(dp);
    const dayLabel = f.weekdayDay(d.iso);
    const status =
      tone === "none"
        ? t.cell.none
        : planned < needed
          ? t.cell.open(needed - planned)
          : planned > needed
            ? t.cell.over(planned - needed)
            : t.cell.full;
    return (
      <div
        key={k}
        role={inGrid ? "gridcell" : undefined}
        onDragOver={(e) => {
          if (!accepts(e)) return;
          e.preventDefault();
          if (over !== k) setOver(k);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === k ? null : o));
        }}
        onDrop={(e) => drop(e, dp.id, d.iso)}
        style={{
          ...cell,
          ...TONES[tone],
          opacity: d.iso < week.today ? 0.72 : 1,
          outline: over === k ? "2px solid var(--btn)" : undefined,
          outlineOffset: 1,
        }}
      >
        <button type="button" onClick={() => onDay(dp.id, d.iso)} aria-label={t.cell.settings(name, dayLabel)} style={headBtn}>
          <span style={{ font: `700 16px ${F.display}`, color: "var(--text)" }}>
            {planned}/{needed}
          </span>
          <span style={{ fontSize: 11, fontWeight: 600, color: TONES[tone].color, display: "flex", alignItems: "center", gap: 4 }}>
            {settings?.changed && <span aria-label={t.cell.changed} title={t.cell.changed} style={{ ...dot, background: "var(--info)" }} />}
            {status}
          </span>
          {settings?.startsAt && (
            <span style={{ font: `500 11px ${F.mono}`, color: "var(--muted)" }}>
              {settings.startsAt}
              {settings.endsAt ? `–${settings.endsAt}` : ""}
            </span>
          )}
        </button>
        {shifts.map((s) => (
          <Chip key={s.id} shift={s} look={look} canEdit={canEdit} now={s.day === week.today ? now : null} onOpen={() => onShift(s)} />
        ))}
        {canEdit && (
          <button
            type="button"
            onClick={() => onAdd(dp.id, d.iso)}
            aria-label={t.cell.add(name, dayLabel)}
            title={t.cell.add(name, dayLabel)}
            style={addBtn}
          >
            +
          </button>
        )}
      </div>
    );
  };

  const cols = "124px repeat(7, minmax(104px, 1fr))";

  return (
    <section className="glass" aria-label={week.label} style={{ borderRadius: 24, flex: 1, minWidth: 0, padding: 16, overflowX: "auto" }}>
      {/* Phones (globals.css): a day picker and each depot's day under it, instead of the week grid. */}
      <div className="pb-day" style={{ flexDirection: "column", gap: 12 }}>
        <div role="tablist" aria-label={t.dayPicker} style={{ display: "flex", gap: 4 }}>
          {week.days.map((d) => {
            const sel = d.iso === phoneDay.iso;
            const isToday = d.iso === week.today;
            return (
              <button
                key={d.iso}
                type="button"
                role="tab"
                aria-selected={sel}
                aria-label={f.weekdayDay(d.iso)}
                onClick={() => setPicked(d.iso)}
                style={{
                  flex: "1 0 44px",
                  padding: "6px 0",
                  border: 0,
                  borderRadius: 12,
                  cursor: "pointer",
                  font: "inherit",
                  color: sel ? "#FFFFFF" : "var(--text)",
                  background: sel ? "var(--btn)" : isToday ? "var(--sel)" : "transparent",
                  opacity: d.iso < week.today && !sel ? 0.6 : 1,
                }}
              >
                <span style={{ display: "block", font: `500 10px ${F.mono}`, letterSpacing: ".1em", textTransform: "uppercase" }}>
                  {d.short}
                </span>
                <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{d.n}</span>
              </button>
            );
          })}
        </div>
        {depots.map((dp) => (
          <div key={dp.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "0 4px" }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{dp.city}</span>
              <span style={{ fontSize: 12, color: "var(--muted)" }}>{dp.partner}</span>
            </div>
            {renderCell(dp, phoneDay, false)}
          </div>
        ))}
      </div>

      <div
        role="grid"
        className="pb-grid"
        aria-label={`${week.label} · ${week.range}`}
        style={{ minWidth: 900, display: "grid", gridTemplateColumns: cols, gap: 8 }}
      >
        <div role="row" style={{ display: "contents" }}>
          <div role="columnheader" style={{ fontSize: 12, color: "var(--muted)", padding: "6px 4px", alignSelf: "end" }}>
            {t.depot}
          </div>
          {week.days.map((d) => {
            const isToday = d.iso === week.today;
            return (
              <div
                key={d.iso}
                role="columnheader"
                aria-current={isToday ? "date" : undefined}
                style={{
                  textAlign: "center",
                  padding: "6px 0",
                  borderRadius: 12,
                  background: isToday ? "var(--sel)" : undefined,
                  opacity: d.iso < week.today ? 0.6 : 1,
                }}
              >
                <div style={{ font: `500 11px ${F.mono}`, letterSpacing: ".1em", color: "var(--faint)", textTransform: "uppercase" }}>
                  {d.short}
                </div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{d.n}</div>
              </div>
            );
          })}
        </div>

        {depots.map((dp) => (
          <div key={dp.id} role="row" style={{ display: "contents" }}>
            <div
              role="rowheader"
              style={{ display: "flex", flexDirection: "column", justifyContent: "flex-start", padding: "10px 4px", minWidth: 0 }}
            >
              <div style={{ fontSize: 14, fontWeight: 600 }}>{dp.city}</div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>{dp.partner}</div>
            </div>
            {week.days.map((d) => renderCell(dp, d))}
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 18, marginTop: 14, fontSize: 12, color: "var(--muted)", flexWrap: "wrap" }}>
        <Legend swatch={TONES.full}>{t.legend.full}</Legend>
        <Legend swatch={TONES.open}>{t.legend.open}</Legend>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span aria-hidden="true" style={warnDot} /> {t.legend.warning}
        </span>
        {week.publishedAt && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span aria-hidden="true" style={{ ...dot, background: "var(--info)" }} /> {t.legend.changed}
          </span>
        )}
        {showsToday && (
          <>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span aria-hidden="true" style={{ ...dot, background: "var(--ok)" }} /> {t.legend.clockedIn}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span aria-hidden="true" style={{ ...dot, background: "var(--crit)" }} /> {t.legend.late}
            </span>
          </>
        )}
      </div>
    </section>
  );
}

type Live = { tone: "ok" | "info" | "warn" | "crit"; text: string };

/** Minutes after the planned start before a driver counts as late. */
const LATE_AFTER = 5;
const minutes = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);

/**
 * What the driver app says about a shift: clocked in or out, van check, late.
 * `now` ("HH:MM", Dutch time) only for today's shifts; damage and another van
 * show on any day.
 */
function liveStatus(shift: PlanShift, now: string | null, t: ReturnType<typeof useT<"planning">>["cell"]["live"]): Live[] {
  const out: Live[] = [];
  const c = shift.clock;
  const v = shift.vanCheck;
  if (c?.endsAt) out.push(c.auto ? { tone: "warn", text: t.autoOut(c.endsAt) } : { tone: "ok", text: t.out(c.endsAt) });
  else if (c) {
    out.push({ tone: "ok", text: t.in(c.startsAt) });
    const running = c.breaks?.find((b) => b.end === null);
    if (running) out.push({ tone: "info", text: t.onBreak(running.start) });
  }
  else if (now && shift.status === "planned") {
    const late = shift.startsAt !== null && minutes(now) > minutes(shift.startsAt) + LATE_AFTER;
    if (v?.done) out.push(late ? { tone: "crit", text: t.lateChecked } : { tone: "info", text: t.checked });
    else if (v) out.push(late ? { tone: "crit", text: t.lateChecking } : { tone: "info", text: t.checking });
    else if (late) out.push({ tone: "crit", text: t.late });
  }
  if (v?.damage) out.push({ tone: "crit", text: t.damage });
  if (v && !v.matched) out.push({ tone: "warn", text: t.otherVan });
  return out;
}

/** A planned driver in a cell: short name, route and van. Drag it to move them. */
function Chip({ shift, look, canEdit, now, onOpen }: { shift: PlanShift; look: Lookup; canEdit: boolean; now: string | null; onOpen: () => void }) {
  const t = useT("planning");
  const f = useFormat();
  const driver = look.drivers.get(shift.driverId);
  const van = shift.vehicleId ? look.vehicles.get(shift.vehicleId) : undefined;
  const serious = shiftWarnings(shift, look).some(isSerious);
  const name = driver?.name ?? "—";
  // Confirmed or no-show: settled under Confirm hours, so it no longer moves.
  const settled = shift.status !== "planned";
  const worked = shift.status === "confirmed" ? t.cell.worked(shift.worked ? f.num(shift.worked.hours, 2) : "?") : null;
  const noShow = shift.status === "no_show";
  const movable = canEdit && !settled;
  const live = liveStatus(shift, now, t.cell.live);
  return (
    <button
      type="button"
      draggable={movable}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_SHIFT, shift.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={onOpen}
      aria-label={[
        t.cell.shift(name),
        serious && !settled ? t.cell.warning : null,
        shift.changedSincePublish ? t.cell.changedSince : null,
        worked,
        noShow ? t.cell.noShow : null,
        ...live.map((l) => l.text),
      ]
        .filter(Boolean)
        .join(" · ")}
      title={worked ?? (noShow ? `${name} · ${t.cell.noShow}` : name)}
      style={{ ...chip, cursor: movable ? "grab" : "pointer", opacity: noShow ? 0.7 : 1 }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0 }}>
        {worked && <Icon d={ICONS.check} size={12} strokeWidth={3} style={{ color: "var(--ok)" }} />}
        {serious && !settled && <span aria-hidden="true" style={warnDot} />}
        {shift.changedSincePublish && <span aria-hidden="true" style={{ ...dot, background: "var(--info)" }} />}
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            textDecoration: noShow ? "line-through" : undefined,
          }}
        >
          {shortName(name)}
        </span>
      </span>
      <span style={{ display: "flex", gap: 6, font: `500 10.5px ${F.mono}`, color: "var(--muted)", minWidth: 0 }}>
        <span title={shift.route ?? undefined} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {shift.route ?? t.cell.noRoute}
        </span>
        <span style={{ marginLeft: "auto", flex: "none", color: worked ? "var(--ok)" : noShow ? "var(--crit)" : undefined }}>
          {shift.worked ? `${f.num(shift.worked.hours, 2)}h` : noShow ? t.cell.noShow : (van?.plate ?? t.cell.noVan)}
        </span>
      </span>
      {live.map((l) => (
        <span
          key={l.text}
          style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10.5, fontWeight: 600, color: `var(--${l.tone})`, minWidth: 0 }}
        >
          <span aria-hidden="true" style={{ ...dot, width: 6, height: 6, background: "currentColor" }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.text}</span>
        </span>
      ))}
    </button>
  );
}

function Legend({ swatch, children }: { swatch: CSSProperties; children: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 4, background: swatch.background, border: swatch.border }} />
      {children}
    </span>
  );
}

const TONES: Record<"none" | "open" | "full", CSSProperties> = {
  none: { background: "var(--head)", border: "1px solid var(--row-line)", color: "var(--faint)" },
  open: { background: "var(--warn-bg)", border: "1px solid var(--warn-line)", color: "var(--warn)" },
  full: { background: "var(--ok-bg)", border: "1px solid var(--ok-line)", color: "var(--ok)" },
};

const cell: CSSProperties = {
  minHeight: 96,
  borderRadius: 14,
  padding: 6,
  display: "flex",
  flexDirection: "column",
  gap: 4,
};

const headBtn: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  gap: 1,
  padding: "4px 6px",
  border: 0,
  borderRadius: 10,
  background: "transparent",
  textAlign: "left",
  cursor: "pointer",
  font: "inherit",
};

const chip: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 1,
  width: "100%",
  padding: "5px 7px",
  borderRadius: 9,
  border: "1px solid var(--row-line)",
  background: "var(--sel)",
  color: "var(--text)",
  textAlign: "left",
  font: "inherit",
};

const addBtn: CSSProperties = {
  marginTop: "auto",
  height: 26,
  borderRadius: 8,
  border: "1px dashed var(--line)",
  background: "transparent",
  color: "var(--text2)",
  font: `600 15px ${F.body}`,
  cursor: "pointer",
};

const dot: CSSProperties = { width: 7, height: 7, borderRadius: 99, flex: "none", display: "inline-block" };
