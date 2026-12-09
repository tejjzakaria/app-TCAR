"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useMemo, useState, type CSSProperties } from "react";
import { addDays, initials } from "@/lib/dates";
import { depotName, shiftState, type ShiftState, type TeamDepot, type TeamShift, type TeamWeek } from "@/lib/driver-team";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { nlClock, showPlate } from "@/lib/van-check";
import { D, Ic } from "../_ui/icons";
import { avatar, badge, chip } from "../_ui/styles";
import { DepotTag } from "./depot-tag";
import { STATE_LOOK } from "./looks";
import { DoneLine, Sheet, SheetHead } from "./sheet-parts";
import { ShiftForm } from "./shift-form";
import { ShiftSheet } from "./shift-sheet";

const GONE: ShiftState[] = ["sick", "leave", "cancelled", "noShow"];

/**
 * The Board below the week switch: a day strip, the depots (when more than
 * one), four counts for the day and its shifts. Tapping a shift opens it.
 */
export function Board({ week, depots, startDay, me }: { week: TeamWeek; depots: TeamDepot[]; startDay: string; me: string }) {
  const t = useT("team").board;
  const f = useFormat();
  const [day, setDay] = useState(startDay);
  const [depot, setDepot] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week.weekStart, i)), [week.weekStart]);
  const inDepot = (s: TeamShift) => !depot || s.depotId === depot;
  const shown = week.shifts.filter((s) => s.day === day && inDepot(s));
  const states = new Map(shown.map((s) => [s.id, shiftState(s, week.today, week.now)]));
  const count = (...which: ShiftState[]) => shown.filter((s) => which.includes(states.get(s.id)!)).length;
  const open = week.shifts.find((s) => s.id === openId) ?? null;
  const byId = new Map(depots.map((d) => [d.id, d]));
  // Shifts can be added and moved to today or later in this week.
  const openDays = days.filter((d) => d >= week.today);

  // With every depot shown and more than one, the shifts go under their depot.
  const groups =
    !depot && depots.length > 1
      ? depots.map((d) => ({ depot: d, shifts: shown.filter((s) => s.depotId === d.id) })).filter((g) => g.shifts.length > 0)
      : [{ depot: null as TeamDepot | null, shifts: shown }];

  return (
    <>
      <div role="tablist" aria-label={t.days} className="glass" style={{ borderRadius: 20, padding: 6, display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 4 }}>
        {days.map((d) => {
          const on = d === day;
          const isToday = d === week.today;
          const n = week.shifts.filter((s) => s.day === d && inDepot(s) && s.status !== "cancelled").length;
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={on}
              aria-label={`${f.weekdayDay(d)} · ${n}`}
              onClick={() => setDay(d)}
              className="press"
              style={{
                minHeight: 58,
                padding: "6px 0",
                borderRadius: 14,
                border: isToday && !on ? "1.5px solid #063A1F" : "1.5px solid transparent",
                background: on ? "#063A1F" : "transparent",
                color: on ? "#FFFFFF" : "var(--text)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 1,
                cursor: "pointer",
              }}
            >
              <span style={{ font: `500 10px ${F.mono}`, letterSpacing: ".06em", opacity: 0.8 }}>{f.weekday(d).toUpperCase()}</span>
              <span style={{ font: `700 17px ${F.display}` }}>{+d.slice(8, 10)}</span>
              <span style={{ fontSize: 10, fontWeight: 700, color: on ? "#D4F25A" : n ? "var(--green)" : "var(--faint)" }}>{n}</span>
            </button>
          );
        })}
      </div>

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

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
        {(
          [
            [shown.length - count(...GONE), t.tiles.planned, "var(--text)"],
            [count("working"), t.tiles.onRoad, "var(--ok)"],
            [count("late", "missed"), t.tiles.late, "var(--crit)"],
            [count("sick", "leave", "noShow"), t.tiles.absent, "var(--warn)"],
          ] as const
        ).map(([n, label, tone]) => (
          <div key={label} className="glass" style={{ borderRadius: 18, padding: "10px 10px 9px", minWidth: 0 }}>
            <div style={{ font: `700 20px ${F.display}`, color: n > 0 ? tone : "var(--text)" }}>{n}</div>
            <div style={{ fontSize: 11.5, color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</div>
          </div>
        ))}
      </div>

      {openDays.includes(day) && (
        <button type="button" className="drv-btn2 press" onClick={() => setAdding(true)} style={{ borderStyle: "dashed" }}>
          <Ic d={D.plus} size={18} />
          {t.addShift}
        </button>
      )}

      {shown.length === 0 ? (
        <section className="glass" style={{ borderRadius: 24, padding: 18 }}>
          <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>{t.nothing}</p>
        </section>
      ) : (
        groups.map((g) => (
          <section key={g.depot?.id ?? "all"} aria-label={g.depot ? depotName(g.depot) : undefined} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {g.depot && (
              <h2 style={{ margin: "4px 6px 0", font: `500 11px ${F.mono}`, letterSpacing: ".12em", color: "var(--muted)" }}>
                <DepotTag depot={g.depot} size={12} upper />
              </h2>
            )}
            <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
              {g.shifts.map((s) => (
                <li key={s.id}>
                  <ShiftRow s={s} state={states.get(s.id)!} onOpen={() => setOpenId(s.id)} />
                </li>
              ))}
            </ol>
          </section>
        ))
      )}

      {open && (
        <ShiftSheet
          key={open.id}
          shift={open}
          state={shiftState(open, week.today, week.now)}
          today={week.today}
          depot={byId.get(open.depotId) ?? null}
          depots={depots}
          days={openDays}
          me={me}
          onClose={() => setOpenId(null)}
        />
      )}

      {adding && <AddShift day={day} depot={depot} depots={depots} days={openDays} times={usualTimes(week.shifts, day, depot)} onClose={() => setAdding(false)} />}
    </>
  );
}

/** One shift: who, when, route and van, and a badge for where it stands. */
function ShiftRow({ s, state, onOpen }: { s: TeamShift; state: ShiftState; onOpen: () => void }) {
  const t = useT("team").board;
  const look = STATE_LOOK[state];
  const gone = GONE.includes(state);
  const strike: CSSProperties | undefined = gone ? { textDecoration: "line-through" } : undefined;
  const time = s.startsAt ? (s.endsAt ? `${s.startsAt} – ${s.endsAt}` : s.startsAt) : t.noTime;
  const label = state === "working" && s.clock ? `${t.states.working} · ${t.since(nlClock(s.clock.in))}` : t.states[state];
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t.open(s.driver)}
      className="glass press"
      style={{
        width: "100%",
        borderRadius: 20,
        padding: "12px 14px",
        border: "1px solid var(--glass-line)",
        display: "flex",
        alignItems: "center",
        gap: 12,
        color: "var(--text)",
        textAlign: "left",
        font: "inherit",
        cursor: "pointer",
        opacity: gone ? 0.65 : 1,
      }}
    >
      <span aria-hidden="true" style={{ ...avatar(40), font: `700 13px ${F.display}` }}>
        {initials(s.driver) || "?"}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", ...strike }}>{s.driver}</span>
          {s.mine && <span style={{ fontSize: 12, fontWeight: 700, color: "var(--green)", flex: "none" }}>{t.you}</span>}
        </span>
        <span style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 2, font: `500 12px ${F.mono}`, color: "var(--text2)" }}>
          <span>{time}</span>
          {s.route && <span>{t.route(s.route)}</span>}
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: s.vehicle ? "var(--text2)" : "var(--warn)" }}>
            <Ic d={D.van} size={13} />
            {s.vehicle ? showPlate(s.vehicle) : t.noVan}
          </span>
        </span>
      </span>
      <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 5, flex: "none", maxWidth: "42%" }}>
        <span style={{ ...badge, fontSize: 11, padding: "4px 9px", background: look.bg, color: look.fg, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
        {s.check?.damage && <span style={{ ...badge, fontSize: 11, padding: "3px 8px", background: "var(--warn-bg)", color: "var(--warn)" }}>{t.damage}</span>}
        {s.check && !s.check.matched && !s.check.damage && (
          <span style={{ ...badge, fontSize: 11, padding: "3px 8px", background: "var(--warn-bg)", color: "var(--warn)" }}>{t.otherVan}</span>
        )}
      </span>
    </button>
  );
}

/** A new shift, in its own sheet: the form, then a line that it is done. */
function AddShift({
  day,
  depot,
  depots,
  days,
  times,
  onClose,
}: {
  day: string;
  depot: string | null;
  depots: TeamDepot[];
  days: string[];
  times: { start: string; end: string } | null;
  onClose: () => void;
}) {
  const tAll = useT("team");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  return (
    <Sheet labelledBy="team-sheet-title" busy={busy} onClose={onClose}>
      {(close) =>
        done ? (
          <>
            <SheetHead id="team-sheet-title" title={tAll.form.titleAdd} busy={false} backLabel={tAll.vans.back} closeLabel={tAll.sheet.close} onClose={close} />
            <DoneLine text={done} />
            <p style={{ margin: "0 4px", fontSize: 13, color: "var(--muted)" }}>{tAll.form.vanAfter}</p>
            <button type="button" className="drv-btn2 press" onClick={close}>
              {tAll.sheet.close}
            </button>
          </>
        ) : (
          <ShiftForm shift={null} startDay={day} startDepot={depot} days={days} depots={depots} times={times} onBusy={setBusy} onSaved={setDone} onClose={close} />
        )
      }
    </Sheet>
  );
}

/** The start and end most shifts have on that day (at that depot), to start a new one with. */
function usualTimes(shifts: TeamShift[], day: string, depot: string | null): { start: string; end: string } | null {
  const same = shifts.filter((s) => s.day === day && (!depot || s.depotId === depot) && s.startsAt && s.status !== "cancelled");
  if (same.length === 0) return null;
  const counts = new Map<string, number>();
  for (const s of same) {
    const k = `${s.startsAt}|${s.endsAt ?? ""}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const [start, end] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0].split("|");
  return { start, end };
}
