"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, type CSSProperties } from "react";
import { Checkbox, Segmented } from "@/components/Choice";
import { Select } from "@/components/Select";
import { addDays } from "@/lib/dates";
import { useFormat, useT } from "@/lib/i18n/client";
import { copyDay, type CopyOptions } from "./actions";
import { btn1, btn2, label, PlanDialog } from "./Dialog";
import { run } from "./plan";
import type { PlanDay, PlanDepot, PlanShift, PlanWeek } from "./types";
import { depotName } from "./warnings";

/** The most days one copy may go to (the server allows as many). */
export const MAX_TARGETS = 31;
const WEEKLY = [2, 3, 4, 6, 8];

/**
 * Days to copy to: the other days of the week (one by one or all at once),
 * quick picks (rest of the week, Monday to Friday, next week, the same
 * weekday for several weeks) and any other day typed in, past days included.
 */
export function DayTargets({
  week,
  from,
  targets,
  onChange,
}: {
  week: PlanWeek;
  /** The day copied from; it cannot be a target. */
  from: string;
  targets: string[];
  onChange: (targets: string[]) => void;
}) {
  const t = useT("planning");
  const f = useFormat();
  const [otherDay, setOtherDay] = useState("");
  const [weeks, setWeeks] = useState("4");
  const weekDays = week.days.map((w) => w.iso).filter((iso) => iso !== from);
  const wholeWeek = weekDays.every((iso) => targets.includes(iso));
  const toggle = (iso: string) => onChange(targets.includes(iso) ? targets.filter((d) => d !== iso) : [...targets, iso].sort());
  /** Adds days (never the day copied from); days already picked stay. */
  const add = (days: string[]) => onChange([...new Set([...targets, ...days.filter((d) => d !== from)])].sort());
  const addOther = () => {
    if (otherDay && otherDay !== from && !targets.includes(otherDay)) toggle(otherDay);
    setOtherDay("");
  };
  const beyondWeek = targets.filter((d) => !week.days.some((w) => w.iso === d));
  const nextMonday = addDays(week.monday, 7);
  /** "Monday" / "maandag" */
  const weekday = f.dayName(new Date(`${from}T12:00:00Z`).getUTCDay());

  const quick: { key: string; label: string; days: string[] }[] = [
    { key: "rest", label: t.copy.restOfWeek, days: weekDays.filter((d) => d > from) },
    { key: "workdays", label: t.copy.workdays, days: week.days.slice(0, 5).map((w) => w.iso) },
    { key: "nextSame", label: t.copy.nextWeekSame(weekday), days: [addDays(from, 7)] },
    { key: "nextWeek", label: t.copy.wholeNextWeek, days: Array.from({ length: 7 }, (_, i) => addDays(nextMonday, i)) },
  ];

  return (
    <>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 12, color: "var(--muted)", marginRight: 2 }}>{t.copy.thisWeek}</span>
        {week.days
          .filter((w) => w.iso !== from)
          .map((w) => (
            <button
              key={w.iso}
              type="button"
              onClick={() => toggle(w.iso)}
              aria-pressed={targets.includes(w.iso)}
              aria-label={f.weekdayDay(w.iso)}
              style={chip(targets.includes(w.iso))}
            >
              {w.short} {w.n}
            </button>
          ))}
        <button
          type="button"
          onClick={() =>
            onChange(wholeWeek ? targets.filter((d) => !weekDays.includes(d)) : [...new Set([...targets, ...weekDays])].sort())
          }
          aria-pressed={wholeWeek}
          style={{ ...chip(false), borderStyle: "dashed" }}
        >
          {wholeWeek ? t.copy.noneOfWeek : t.copy.wholeWeek}
        </button>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 12, color: "var(--muted)", marginRight: 2 }}>{t.copy.quick}</span>
        {quick
          .filter((q) => q.days.some((d) => d !== from))
          .map((q) => (
            <button key={q.key} type="button" onClick={() => add(q.days)} style={{ ...chip(false), borderStyle: "dashed" }}>
              + {q.label}
            </button>
          ))}
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 12, color: "var(--muted)", marginRight: 2 }}>{t.copy.weekly(weekday)}</span>
        <Select
          ariaLabel={t.copy.weeklyCount}
          value={weeks}
          onChange={setWeeks}
          options={WEEKLY.map((n) => ({ value: String(n), label: t.copy.weeks(n) }))}
          height={34}
          width={130}
        />
        <button
          type="button"
          className="btn2"
          onClick={() => add(Array.from({ length: Number(weeks) }, (_, i) => addDays(from, 7 * (i + 1))))}
          style={{ ...btn2, height: 34, padding: "0 12px" }}
        >
          {t.copy.add}
        </button>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <input
          className="fld"
          type="date"
          aria-label={t.copy.otherDay}
          value={otherDay}
          onChange={(e) => setOtherDay(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addOther();
            }
          }}
          style={{ width: 170, height: 34 }}
        />
        <button type="button" className="btn2" onClick={addOther} disabled={!otherDay} style={{ ...btn2, height: 34, padding: "0 12px" }}>
          {t.copy.add}
        </button>
        {beyondWeek.map((d) => (
          <button key={d} type="button" onClick={() => toggle(d)} aria-label={t.copy.remove(f.weekdayDay(d))} style={chip(true)}>
            {f.weekdayDay(d)} ×
          </button>
        ))}
        {targets.length > 1 && (
          <button
            type="button"
            onClick={() => onChange([])}
            style={{
              border: 0,
              background: "none",
              color: "var(--muted)",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              padding: "0 4px",
            }}
          >
            {t.copy.clear}
          </button>
        )}
      </div>
    </>
  );
}

/** "Every depot" in the depot choice. */
export const EVERY = "*";

/** What a copy takes along, as the copy dialogs ask it. */
export type CopyChoice = { days: boolean; drivers: boolean; vans: boolean; routes: boolean; mode: "add" | "replace" };
export const FULL_COPY: CopyChoice = { days: true, drivers: true, vans: true, routes: true, mode: "add" };

export const copyOptions = (c: CopyChoice): CopyOptions => ({
  days: c.days,
  drivers: c.drivers,
  vans: c.vans,
  routes: c.routes,
  replace: c.drivers && c.mode === "replace",
});

/**
 * The choices both copy dialogs share: what goes along (drivers needed and
 * times, the drivers with their vans and routes) and whether the drivers
 * already planned on the days copied to stay or are replaced.
 */
export function CopyWhat({
  choice,
  onChange,
  driversLabel,
}: {
  choice: CopyChoice;
  onChange: (choice: CopyChoice) => void;
  driversLabel: string;
}) {
  const t = useT("planning");
  const set = (patch: Partial<CopyChoice>) => onChange({ ...choice, ...patch });
  return (
    <>
      <div style={{ ...label, gap: 10 }}>
        <span>{t.copy.what}</span>
        <Checkbox checked={choice.days} onChange={(days) => set({ days })} label={t.copy.whatDays} />
        <Checkbox checked={choice.drivers} onChange={(drivers) => set({ drivers })} label={driversLabel} />
        {choice.drivers && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingLeft: 30 }}>
            <Checkbox checked={choice.vans} onChange={(vans) => set({ vans })} label={t.copy.whatVans} hint={t.copy.whatVansHint} />
            <Checkbox checked={choice.routes} onChange={(routes) => set({ routes })} label={t.copy.whatRoutes} />
          </div>
        )}
      </div>

      {choice.drivers && (
        <div style={{ ...label, gap: 8 }}>
          <span>{t.copy.existing}</span>
          <Segmented
            label={t.copy.existing}
            value={choice.mode}
            onChange={(v) => set({ mode: v === "replace" ? "replace" : "add" })}
            options={[
              { value: "add", label: t.copy.keepExisting },
              { value: "replace", label: t.copy.replaceExisting },
            ]}
            height={38}
          />
          <span style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)", lineHeight: 1.45 }}>
            {choice.mode === "replace" ? t.copy.replaceHint : t.copy.keepHint}
          </span>
        </div>
      )}
    </>
  );
}

/**
 * Copies one day of the week to as many other days as picked, for one depot
 * or every depot on the board. Choose what goes along (drivers needed and
 * times, the planned drivers, their vans and routes) and whether the drivers
 * already planned on those days stay or are replaced.
 */
export function CopyDayDialog({
  week,
  depots,
  depotId,
  days,
  shifts,
  onClose,
  onDone,
}: {
  week: PlanWeek;
  /** The depots on the board. */
  depots: PlanDepot[];
  /** The depot shown on the board, or null for all of them. */
  depotId: string | null;
  /** The board's days and shifts, to show what the day copied from holds. */
  days: PlanDay[];
  shifts: PlanShift[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const t = useT("planning");
  const tc = useT("common");
  const f = useFormat();
  const [from, setFrom] = useState(() => (week.days.some((d) => d.iso === week.today) ? week.today : week.monday));
  const [depot, setDepot] = useState(depotId ?? (depots.length === 1 ? depots[0].id : EVERY));
  const [targets, setTargets] = useState<string[]>([]);
  const [choice, setChoice] = useState<CopyChoice>(FULL_COPY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ids = depot === EVERY ? depots.map((d) => d.id) : [depot];
  const onFrom = new Set(ids);
  const needed = days.filter((d) => d.day === from && onFrom.has(d.depotId)).reduce((n, d) => n + d.needed, 0);
  const planned = shifts.filter((s) => s.day === from && onFrom.has(s.depotId)).length;
  const nothing = !choice.days && !choice.drivers;
  const tooMany = targets.length > MAX_TARGETS;
  const blocked = busy || targets.length === 0 || nothing || tooMany;

  const copy = async () => {
    if (targets.length === 0) return setError(t.copy.pick);
    if (nothing) return setError(t.copy.pickWhat);
    if (tooMany) return setError(t.copy.tooMany(MAX_TARGETS));
    setBusy(true);
    const res = await run(() => copyDay(from, targets, ids, copyOptions(choice)), t.unreachable);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone(choice.drivers ? t.copy.done(res.added, res.alreadyPlanned, res.unavailable, res.replaced) : t.copy.doneDays(targets.length));
  };

  return (
    <PlanDialog
      title={t.copy.dialogTitle}
      subtitle={t.copy.introOptions}
      width={600}
      busy={busy}
      error={error ?? (tooMany ? t.copy.tooMany(MAX_TARGETS) : null)}
      onClose={onClose}
      onSubmit={() => void copy()}
      footer={
        <>
          <button type="button" className="btn2" onClick={onClose} disabled={busy} style={btn2}>
            {tc.cancel}
          </button>
          <button type="submit" className="btn1" disabled={blocked} style={{ ...btn1, opacity: blocked ? 0.6 : 1 }}>
            {busy ? t.copy.copying : t.copy.button(targets.length)}
          </button>
        </>
      }
    >
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <div style={label}>
            <span>{t.copy.from}</span>
            <Select
              ariaLabel={t.copy.from}
              value={from}
              onChange={(v) => {
                setError(null);
                setFrom(v);
                setTargets((cur) => cur.filter((d) => d !== v));
              }}
              options={week.days.map((d) => ({ value: d.iso, label: f.weekdayDay(d.iso) }))}
            />
          </div>
          {depotId === null && depots.length > 1 && (
            <div style={label}>
              <span>{t.copy.depot}</span>
              <Select
                ariaLabel={t.copy.depot}
                value={depot}
                onChange={setDepot}
                options={[
                  { value: EVERY, label: t.copy.everyDepot(depots.length) },
                  ...depots.map((d) => ({ value: d.id, label: depotName(d), group: d.partner })),
                ]}
              />
            </div>
          )}
        </div>
        <p style={{ margin: "-6px 0 0", fontSize: 13, color: "var(--muted)" }}>{t.copy.holds(f.weekdayDay(from), needed, planned)}</p>

        <CopyWhat choice={choice} onChange={setChoice} driversLabel={t.copy.whatDrivers(planned)} />

        <div style={{ ...label, gap: 8 }}>
          <span>
            {t.copy.to}
            {targets.length > 0 && <span style={{ fontWeight: 400, color: "var(--muted)" }}> · {t.copy.picked(targets.length)}</span>}
          </span>
          <DayTargets
            week={week}
            from={from}
            targets={targets}
            onChange={(next) => {
              setError(null);
              setTargets(next);
            }}
          />
        </div>
      </fieldset>
    </PlanDialog>
  );
}

export const chip = (on: boolean): CSSProperties => ({
  height: 30,
  padding: "0 10px",
  borderRadius: 8,
  border: "1px solid var(--line)",
  background: on ? "var(--btn)" : "var(--field)",
  color: on ? "#FFFFFF" : "var(--text2)",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
});
