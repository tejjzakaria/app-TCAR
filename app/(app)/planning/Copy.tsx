"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Checkbox, Segmented } from "@/components/Choice";
import { Select } from "@/components/Select";
import { addDays, dayOfWeek, isoWeek, mondayOf } from "@/lib/dates";
import { useFormat, useT } from "@/lib/i18n/client";
import {
  copyDay,
  copyWeeks,
  previewCopyDay,
  previewCopyWeeks,
  type ActionResult,
  type CopyOptions,
  type CopyPlanResult,
  type CopyWeeksInput,
} from "./actions";
import { btn1, btn2, label, PlanDialog } from "./Dialog";
import { MAX_COPY_BLOCK, MAX_COPY_DAYS, MAX_COPY_WEEKS, run } from "./plan";
import type { PlanDepot, PlanWeek } from "./types";
import { depotName } from "./warnings";

export type CopyTab = "day" | "weeks";

/** "Every depot" in the depot choice. */
const EVERY = "*";
/** Weeks to copy from: this many before the week shown … */
const BACK = 8;
/** … and after it. Weeks to paste to reach further ahead. */
const AHEAD = 12;
const AHEAD_TO = 26;
/** Wait this long after the last change before checking what a copy would do. */
const PREVIEW_DELAY_MS = 300;

/** Monday = 1 … Sunday = 7. */
const isoDay = (iso: string) => dayOfWeek(iso) || 7;
const WORKDAYS = [1, 2, 3, 4, 5];
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
const WEEKEND = [6, 7];

/** How long a repeated day copy runs: weeks, months, or until a date. */
const PERIODS = ["w1", "w2", "w3", "w4", "w6", "m1", "m2", "m3", "m6", "until"] as const;
type Period = (typeof PERIODS)[number];

/** `n` months after `iso`, kept inside the month (31 Jan + 1 month = 28 Feb). */
function addMonths(iso: string, n: number) {
  const y = +iso.slice(0, 4);
  const m = +iso.slice(5, 7) - 1 + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(+iso.slice(8, 10), last))).toISOString().slice(0, 10);
}

/** The last day of a period that starts on `start`, or null when there is none. */
function periodEnd(start: string, period: Period, until: string): string | null {
  if (period === "until") return until && until >= start ? until : null;
  const n = Number(period.slice(1));
  return period[0] === "w" ? addDays(start, 7 * n - 1) : addDays(addMonths(start, n), -1);
}

/** The days from `start` to `end` on the weekdays picked, without the day copied from; stops one past the limit. */
function repeatDays(from: string, start: string, end: string | null, weekdays: number[]) {
  const out: string[] = [];
  if (!end) return out;
  // A far-off end date is cut a little past the limit: enough to tell it is too long.
  const last = [end, addDays(start, 2 * MAX_COPY_DAYS)].reduce((a, b) => (a < b ? a : b));
  for (let d = start; d <= last && out.length <= MAX_COPY_DAYS; d = addDays(d, 1))
    if (d !== from && weekdays.includes(isoDay(d))) out.push(d);
  return out;
}

const overlaps = (p: CopyWeeksInput) => p.to < addDays(p.from, 7 * p.span) && p.from < addDays(p.to, 7 * p.span * p.repeats);

/** Keeps a week copy valid: no more weeks than allowed, and the weeks pasted to never overlap the block. */
function settle(p: CopyWeeksInput): CopyWeeksInput {
  const next = { ...p, repeats: Math.min(p.repeats, Math.floor(MAX_COPY_WEEKS / p.span)) };
  return overlaps(next) ? { ...next, to: addDays(p.from, 7 * p.span) } : next;
}

/** What a copy takes along, as the dialog asks it. */
type CopyChoice = { days: boolean; drivers: boolean; vans: boolean; routes: boolean; mode: "add" | "replace" };

const copyOptions = (c: CopyChoice): CopyOptions => ({
  days: c.days,
  drivers: c.drivers,
  vans: c.vans,
  routes: c.routes,
  replace: c.drivers && c.mode === "replace",
});

/**
 * One place to copy planning, in four steps: from, to, what goes along, and
 * what will happen. "A day" copies one day to other days: repeated over a
 * period on the weekdays picked (Mon–Fri for the next two months), or days
 * picked one by one. "Whole weeks" copies a week, or a block of up to four,
 * once or several times in a row. The check on the right shows, week by week,
 * how many drivers get planned and who is skipped (already planned, away) or
 * goes without a van, before anything is saved.
 */
export function CopyDialog({
  week,
  depots,
  boardDepotId,
  initial,
  onClose,
  onDone,
}: {
  /** The week shown on the board. */
  week: PlanWeek;
  /** The depots on the board. */
  depots: PlanDepot[];
  /** The depot shown on the board, or null for all of them. */
  boardDepotId: string | null;
  /** Opened from a day: that day and depot. */
  initial?: { tab?: CopyTab; from?: string; depotId?: string };
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const t = useT("planning");
  const tc = useT("common");
  const f = useFormat();
  const [tab, setTab] = useState<CopyTab>(initial?.tab ?? "day");
  const [depot, setDepot] = useState(initial?.depotId ?? boardDepotId ?? (depots.length === 1 ? depots[0].id : EVERY));
  const [choice, setChoice] = useState<CopyChoice>({ days: true, drivers: true, vans: true, routes: true, mode: "add" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A day
  const [from, setFrom] = useState(() => initial?.from ?? (week.days.some((d) => d.iso === week.today) ? week.today : week.monday));
  const [mode, setMode] = useState<"repeat" | "pick">("repeat");
  const [weekdays, setWeekdays] = useState<number[]>(WORKDAYS);
  const [start, setStart] = useState(() => addDays(from, 1));
  const [period, setPeriod] = useState<Period>("w1");
  const [until, setUntil] = useState("");
  const [picked, setPicked] = useState<string[]>([]);

  // Whole weeks
  const [plan, setPlan] = useState<CopyWeeksInput>({ from: week.monday, span: 1, to: addDays(week.monday, 7), repeats: 1 });

  const ids = depot === EVERY ? depots.map((d) => d.id) : [depot];
  const nothing = !choice.days && !choice.drivers;
  const repeated = repeatDays(from, start, periodEnd(start, period, until), weekdays);
  const dayTargets = mode === "repeat" ? repeated : picked;
  const tooMany = tab === "day" && dayTargets.length > MAX_COPY_DAYS;
  const weekTargets = Array.from({ length: plan.span * plan.repeats }, (_, i) => addDays(plan.to, 7 * i));
  const target = tab === "day" ? t.copy.days(dayTargets.length) : t.copy.weeks(weekTargets.length);
  const empty = tab === "day" && dayTargets.length === 0;

  const changed =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      setError(null);
      set(v);
    };
  const updatePlan = (patch: Partial<CopyWeeksInput>) => {
    setError(null);
    setPlan((cur) => settle({ ...cur, ...patch }));
  };
  const changeFrom = (v: string) => {
    if (!v) return;
    setError(null);
    setFrom(v);
    // The period starts the day after, unless it already starts later.
    if (start <= v) setStart(addDays(v, 1));
    setPicked((cur) => cur.filter((d) => d !== v));
  };

  // What the copy would do, checked on the server a moment after each change.
  const request = tab === "day" ? { tab, from, to: dayTargets } : { tab, plan };
  const key = JSON.stringify([request, ids, copyOptions(choice)]);
  const skip = nothing || empty || tooMany;
  const unreachable = t.unreachable;
  const [preview, setPreview] = useState<{ key: string; res: ActionResult<CopyPlanResult> } | null>(null);
  useEffect(() => {
    if (skip) return;
    let live = true;
    const timer = setTimeout(async () => {
      const [r, i, o] = JSON.parse(key) as [typeof request, string[], CopyOptions];
      const res = await run(() => (r.tab === "day" ? previewCopyDay(r.from, r.to, i, o) : previewCopyWeeks(r.plan, i, o)), unreachable);
      if (live) setPreview({ key, res });
    }, PREVIEW_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, skip, unreachable]);
  const current = preview?.key === key ? preview.res : null;
  // While checking a change, the last answer stays in view, dimmed.
  const shown = current?.ok ? current : preview?.res.ok ? preview.res : null;
  const checking = !skip && !current;

  const blocked = busy || skip || !current?.ok;
  const copy = async () => {
    if (nothing) return setError(t.copy.pickWhat);
    if (empty) return setError(t.copy.pick);
    if (!current?.ok) return;
    setBusy(true);
    const opts = copyOptions(choice);
    const res = await run(() => (tab === "day" ? copyDay(from, dayTargets, ids, opts) : copyWeeks(plan, ids, opts)), t.unreachable);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone(choice.drivers ? t.copy.done(target, res) : t.copy.doneDays(target));
  };

  const message = error ?? (tooMany ? t.copy.tooMany(MAX_COPY_DAYS) : current && !current.ok ? current.error : null);

  return (
    <PlanDialog
      title={t.copy.title}
      subtitle={t.copy.intro}
      width={980}
      busy={busy}
      error={message}
      onClose={onClose}
      onSubmit={() => void copy()}
      footer={
        <>
          <button type="button" className="btn2" onClick={onClose} disabled={busy} style={btn2}>
            {tc.cancel}
          </button>
          <button type="submit" className="btn1" disabled={blocked} style={{ ...btn1, opacity: blocked ? 0.6 : 1 }}>
            {busy ? t.copy.copying : t.copy.button(target)}
          </button>
        </>
      }
    >
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <div
          style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 400px), 1fr))", gap: 16, alignItems: "start" }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
            <Segmented
              label={t.copy.tabs}
              value={tab}
              onChange={changed((v: string) => setTab(v === "weeks" ? "weeks" : "day"))}
              options={[
                { value: "day", label: t.copy.tabDay },
                { value: "weeks", label: t.copy.tabWeeks },
              ]}
              height={40}
            />

            <Step n={1} title={t.copy.stepFrom}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
                {tab === "day" ? (
                  <label style={label}>
                    {t.copy.day}
                    <input
                      className="fld"
                      type="date"
                      required
                      value={from}
                      onChange={(e) => changeFrom(e.target.value)}
                      style={{ height: 40 }}
                    />
                  </label>
                ) : (
                  <div style={label}>
                    <span>{t.copy.week}</span>
                    <WeekSelect
                      ariaLabel={t.copy.week}
                      value={plan.from}
                      onChange={(v) => updatePlan({ from: v })}
                      mondays={mondays(addDays(week.monday, -7 * BACK), BACK + AHEAD + 1)}
                    />
                  </div>
                )}
                {boardDepotId === null && depots.length > 1 && (
                  <div style={label}>
                    <span>{t.copy.depot}</span>
                    <Select
                      ariaLabel={t.copy.depot}
                      value={depot}
                      onChange={changed(setDepot)}
                      options={[
                        { value: EVERY, label: t.copy.everyDepot(depots.length) },
                        ...depots.map((d) => ({ value: d.id, label: depotName(d), group: d.partner })),
                      ]}
                    />
                  </div>
                )}
              </div>
              {tab === "weeks" && (
                <div style={{ ...label, gap: 8 }}>
                  <span>{t.copy.block}</span>
                  <Segmented
                    label={t.copy.block}
                    value={String(plan.span)}
                    // A longer block moves the paste to right after it.
                    onChange={(v) => updatePlan({ span: Number(v), to: addDays(plan.from, 7 * Number(v)) })}
                    options={Array.from({ length: MAX_COPY_BLOCK }, (_, i) => ({ value: String(i + 1), label: t.copy.weeks(i + 1) }))}
                    height={36}
                  />
                </div>
              )}
              {shown && (
                <div style={{ display: "flex", flexDirection: "column", gap: 2, opacity: checking ? 0.55 : 1 }}>
                  {shown.sources.map((s) => (
                    <p key={s.monday} style={note}>
                      {t.copy.holds(tab === "day" ? f.weekdayDay(from) : t.copy.weekShort(isoWeek(s.monday)), s.needed, s.planned)}
                    </p>
                  ))}
                </div>
              )}
            </Step>

            <Step n={2} title={t.copy.stepTo}>
              {tab === "day" ? (
                <>
                  <Segmented
                    label={t.copy.toMode}
                    value={mode}
                    onChange={changed((v: string) => setMode(v === "pick" ? "pick" : "repeat"))}
                    options={[
                      { value: "repeat", label: t.copy.modeRepeat },
                      { value: "pick", label: t.copy.modePick },
                    ]}
                    height={36}
                  />
                  {mode === "repeat" ? (
                    <RepeatPicker
                      from={from}
                      weekdays={weekdays}
                      onWeekdays={changed(setWeekdays)}
                      start={start}
                      onStart={changed(setStart)}
                      period={period}
                      onPeriod={changed(setPeriod)}
                      until={until}
                      onUntil={changed(setUntil)}
                      days={repeated}
                    />
                  ) : (
                    <DayPicker from={from} targets={picked} onChange={changed(setPicked)} />
                  )}
                </>
              ) : (
                <WeeksPicker plan={plan} onChange={updatePlan} shownMonday={week.monday} targets={weekTargets} />
              )}
            </Step>

            <Step n={3} title={t.copy.stepWhat}>
              <CopyWhat choice={choice} onChange={changed(setChoice)} />
            </Step>
          </div>

          <div style={{ position: "sticky", top: 0, minWidth: 0 }}>
            <Step n={4} title={t.copy.stepCheck} aside={checking ? t.copy.checking : null} live>
              {nothing ? (
                <p style={note}>{t.copy.pickWhat}</p>
              ) : empty ? (
                <p style={note}>{mode === "repeat" ? t.copy.noDays : t.copy.pick}</p>
              ) : tooMany ? (
                <p style={note}>{t.copy.tooMany(MAX_COPY_DAYS)}</p>
              ) : !shown ? (
                <p style={note}>{t.copy.checking}</p>
              ) : (
                <Preview result={shown} choice={choice} target={target} dim={checking} showDays={tab === "day"} />
              )}
            </Step>
          </div>
        </div>
      </fieldset>
    </PlanDialog>
  );
}

const mondays = (first: string, n: number) => Array.from({ length: n }, (_, i) => addDays(first, 7 * i));

/** A numbered step of the dialog. */
function Step({
  n,
  title,
  aside,
  live,
  children,
}: {
  n: number;
  title: string;
  aside?: string | null;
  live?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-live={live ? "polite" : undefined}
      style={{
        border: "1px solid var(--line)",
        borderRadius: 14,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        background: "var(--field)",
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span aria-hidden="true" style={stepNo}>
          {n}
        </span>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, flex: 1 }}>{title}</h3>
        {aside && <span style={{ fontSize: 12, color: "var(--muted)" }}>{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function WeekSelect({
  ariaLabel,
  value,
  onChange,
  mondays,
}: {
  ariaLabel: string;
  value: string;
  onChange: (v: string) => void;
  mondays: string[];
}) {
  const t = useT("planning");
  const f = useFormat();
  return (
    <Select
      ariaLabel={ariaLabel}
      value={value}
      onChange={onChange}
      options={mondays.map((m) => ({ value: m, label: t.copy.weekOption(isoWeek(m), `${f.dayMonth(m)} – ${f.dayMonth(addDays(m, 6))}`) }))}
    />
  );
}

/** Repeat a day over a period: the weekdays it goes to, from when and for how long. */
function RepeatPicker({
  from,
  weekdays,
  onWeekdays,
  start,
  onStart,
  period,
  onPeriod,
  until,
  onUntil,
  days,
}: {
  from: string;
  weekdays: number[];
  onWeekdays: (v: number[]) => void;
  start: string;
  onStart: (v: string) => void;
  period: Period;
  onPeriod: (v: Period) => void;
  until: string;
  onUntil: (v: string) => void;
  /** The days it comes to. */
  days: string[];
}) {
  const t = useT("planning");
  const f = useFormat();
  const same = [isoDay(from)];
  const is = (set: number[]) => set.length === weekdays.length && set.every((d) => weekdays.includes(d));
  const presets = [
    { key: "workdays", label: t.copy.workdays, days: WORKDAYS },
    { key: "every", label: t.copy.everyDay, days: EVERY_DAY },
    { key: "weekend", label: t.copy.weekend, days: WEEKEND },
    { key: "same", label: t.copy.only(f.dayName(isoDay(from) % 7)), days: same },
  ];
  const toggle = (d: number) => onWeekdays(weekdays.includes(d) ? weekdays.filter((w) => w !== d) : [...weekdays, d].sort());
  const periodLabel = (p: Period) =>
    p === "until" ? t.copy.untilDate : p[0] === "w" ? t.copy.periodWeeks(Number(p.slice(1))) : t.copy.periodMonths(Number(p.slice(1)));

  return (
    <>
      <div style={{ ...label, gap: 8 }}>
        <span>{t.copy.on}</span>
        <div role="group" aria-label={t.copy.on} style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {EVERY_DAY.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => toggle(d)}
              aria-pressed={weekdays.includes(d)}
              aria-label={f.dayName(d % 7)}
              style={{ ...chip(weekdays.includes(d)), minWidth: 44, textTransform: "capitalize" }}
            >
              {f.dayShort(d % 7)}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {presets.map((p) => (
            <button key={p.key} type="button" onClick={() => onWeekdays(p.days)} aria-pressed={is(p.days)} style={preset(is(p.days))}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
        <label style={label}>
          {t.copy.start}
          <input
            className="fld"
            type="date"
            required
            value={start}
            onChange={(e) => e.target.value && onStart(e.target.value)}
            style={{ height: 40 }}
          />
        </label>
        <div style={label}>
          <span>{t.copy.period}</span>
          <Select
            ariaLabel={t.copy.period}
            value={period}
            onChange={(v) => onPeriod((PERIODS as readonly string[]).includes(v) ? (v as Period) : "w1")}
            options={PERIODS.map((p) => ({ value: p, label: periodLabel(p) }))}
          />
        </div>
        {period === "until" && (
          <label style={label}>
            {t.copy.until}
            <input className="fld" type="date" min={start} value={until} onChange={(e) => onUntil(e.target.value)} style={{ height: 40 }} />
          </label>
        )}
      </div>

      {days.length > 0 && (
        <p style={{ ...note, color: "var(--text)", fontWeight: 600 }}>
          {t.copy.span(t.copy.days(days.length), f.weekdayDay(days[0]), f.weekdayDay(days.at(-1)!))}
        </p>
      )}
    </>
  );
}

/** Days picked one by one: the days of the week copied from, and any other day. */
function DayPicker({ from, targets, onChange }: { from: string; targets: string[]; onChange: (v: string[]) => void }) {
  const t = useT("planning");
  const f = useFormat();
  const [other, setOther] = useState("");
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(from), i)).filter((d) => d !== from);
  const whole = weekDays.every((d) => targets.includes(d));
  const toggle = (d: string) => onChange(targets.includes(d) ? targets.filter((x) => x !== d) : [...targets, d].sort());
  const addOther = () => {
    if (other && other !== from && !targets.includes(other)) toggle(other);
    setOther("");
  };
  const beyond = targets.filter((d) => !weekDays.includes(d));

  return (
    <>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 12, color: "var(--muted)", marginRight: 2 }}>{t.copy.thisWeek}</span>
        {weekDays.map((d) => (
          <button key={d} type="button" onClick={() => toggle(d)} aria-pressed={targets.includes(d)} style={chip(targets.includes(d))}>
            {f.weekdayDay(d)}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange(whole ? targets.filter((d) => !weekDays.includes(d)) : [...new Set([...targets, ...weekDays])].sort())}
          aria-pressed={whole}
          style={preset(false)}
        >
          {whole ? t.copy.noneOfWeek : t.copy.wholeWeek}
        </button>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <input
          className="fld"
          type="date"
          aria-label={t.copy.otherDay}
          value={other}
          onChange={(e) => setOther(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addOther();
            }
          }}
          style={{ width: 170, height: 34 }}
        />
        <button type="button" className="btn2" onClick={addOther} disabled={!other} style={{ ...btn2, height: 34, padding: "0 12px" }}>
          {t.copy.add}
        </button>
        {beyond.map((d) => (
          <button key={d} type="button" onClick={() => toggle(d)} aria-label={t.copy.remove(f.weekdayDay(d))} style={chip(true)}>
            {f.weekdayDay(d)} ×
          </button>
        ))}
        {targets.length > 1 && (
          <button type="button" onClick={() => onChange([])} style={linkBtn}>
            {t.copy.clear}
          </button>
        )}
      </div>
    </>
  );
}

/** Where a week (or block of weeks) goes: from which week, how often in a row. */
function WeeksPicker({
  plan,
  onChange,
  shownMonday,
  targets,
}: {
  plan: CopyWeeksInput;
  onChange: (patch: Partial<CopyWeeksInput>) => void;
  shownMonday: string;
  targets: string[];
}) {
  const t = useT("planning");
  const f = useFormat();
  const toOptions = mondays(addDays(shownMonday, -7 * BACK), BACK + AHEAD_TO + 1).filter((m) => !overlaps({ ...plan, to: m }));
  const quick = [
    { key: "next", label: t.copy.nextWeek, patch: { span: 1, to: addDays(plan.from, 7), repeats: 1 } },
    { key: "next4", label: t.copy.nextWeeks(4), patch: { span: 1, to: addDays(plan.from, 7), repeats: 4 } },
    { key: "next8", label: t.copy.nextWeeks(8), patch: { span: 1, to: addDays(plan.from, 7), repeats: 8 } },
  ];
  return (
    <>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 12, color: "var(--muted)", marginRight: 2 }}>{t.copy.quick}</span>
        {quick.map((q) => {
          const on = plan.span === q.patch.span && plan.to === q.patch.to && plan.repeats === q.patch.repeats;
          return (
            <button key={q.key} type="button" onClick={() => onChange(q.patch)} aria-pressed={on} style={preset(on)}>
              {q.label}
            </button>
          );
        })}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        <div style={label}>
          <span>{t.copy.pasteFrom}</span>
          <WeekSelect ariaLabel={t.copy.pasteFrom} value={plan.to} onChange={(to) => onChange({ to })} mondays={toOptions} />
        </div>
        <div style={label}>
          <span>{t.copy.repeats}</span>
          <Select
            ariaLabel={t.copy.repeats}
            value={String(plan.repeats)}
            onChange={(v) => onChange({ repeats: Number(v) })}
            options={Array.from({ length: Math.floor(MAX_COPY_WEEKS / plan.span) }, (_, i) => ({
              value: String(i + 1),
              label: t.copy.times(i + 1),
            }))}
          />
        </div>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
        <span style={{ color: "var(--muted)", marginRight: 2 }}>{t.copy.goesTo}</span>
        {targets.map((m) => (
          <span key={m} title={`${f.dayMonth(m)} – ${f.dayMonth(addDays(m, 6))}`} style={tag}>
            {t.copy.weekShort(isoWeek(m))}
          </span>
        ))}
      </div>
    </>
  );
}

/** What goes along, and whether the drivers already planned on the days copied to stay or are replaced. */
function CopyWhat({ choice, onChange }: { choice: CopyChoice; onChange: (choice: CopyChoice) => void }) {
  const t = useT("planning");
  const set = (patch: Partial<CopyChoice>) => onChange({ ...choice, ...patch });
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <Checkbox checked={choice.days} onChange={(days) => set({ days })} label={t.copy.whatDays} />
        <Checkbox checked={choice.drivers} onChange={(drivers) => set({ drivers })} label={t.copy.whatDrivers} />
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
            height={36}
          />
          <span style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)", lineHeight: 1.45 }}>
            {choice.mode === "replace" ? t.copy.replaceHint : t.copy.keepHint}
          </span>
        </div>
      )}
    </>
  );
}

/** What the copy will do: totals, then week by week. */
function Preview({
  result,
  choice,
  target,
  dim,
  showDays,
}: {
  result: CopyPlanResult;
  choice: CopyChoice;
  target: string;
  dim: boolean;
  showDays: boolean;
}) {
  const t = useT("planning");
  const f = useFormat();
  const planned = result.sources.reduce((n, s) => n + s.planned, 0);
  const published = result.weeks.filter((w) => w.published).length;
  const replacing = choice.drivers && choice.mode === "replace";
  const vans = choice.drivers && choice.vans;
  const skipped = result.duplicate + result.unavailable;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, opacity: dim ? 0.55 : 1, transition: "opacity .15s" }}>
      {published > 0 && (
        <p role="note" style={warnBox}>
          {t.copy.publishedWarning(published)}
        </p>
      )}
      {choice.drivers && result.overlap > 0 && (
        <p role="note" style={warnBox}>
          {t.copy.overlapWarning(result.overlap)}
        </p>
      )}
      {!choice.drivers || planned === 0 ? (
        <>
          {choice.drivers && <p style={note}>{t.copy.nothingPlanned}</p>}
          <p style={{ ...note, color: "var(--text)" }}>{t.copy.daysOnly(target)}</p>
        </>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(96px, 1fr))", gap: 8 }}>
            <Tile value={result.added} label={t.copy.tilePlanned} tone="ok" />
            <Tile value={result.extra} label={t.copy.tileExtra} tone={result.overlap ? "warn" : undefined} />
            <Tile value={skipped} label={t.copy.tileSkipped} />
            {vans && <Tile value={result.noVan} label={t.copy.tileNoVan} tone={result.noVan ? "warn" : undefined} />}
          </div>
          <div style={{ overflowX: "auto", maxHeight: 340, overflowY: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr>
                  <th style={th}>{t.copy.colWeek}</th>
                  {showDays && <th style={thNum}>{t.copy.colDays}</th>}
                  <th style={thNum}>{t.copy.colAdded}</th>
                  <th style={thNum}>{t.copy.colExtra}</th>
                  <th style={thNum}>{t.copy.colOverlap}</th>
                  <th style={thNum}>{t.copy.colDuplicate}</th>
                  <th style={thNum}>{t.copy.colAway}</th>
                  {replacing && <th style={thNum}>{t.copy.colReplaced}</th>}
                  {vans && <th style={thNum}>{t.copy.colNoVan}</th>}
                </tr>
              </thead>
              <tbody>
                {result.weeks.map((w) => (
                  <tr key={w.monday}>
                    <td style={td}>
                      <div style={{ fontWeight: 600 }}>{t.copy.weekShort(isoWeek(w.monday))}</div>
                      <div style={{ fontSize: 11, color: w.published ? "var(--ok)" : "var(--muted)" }}>
                        {f.dayMonth(w.monday)} · {w.published ? t.copy.published : t.copy.draft}
                      </div>
                    </td>
                    {showDays && <td style={tdNum}>{w.days}</td>}
                    <td style={{ ...tdNum, fontWeight: 700 }}>{w.added}</td>
                    <td style={tdNum}>{w.extra}</td>
                    <td style={{ ...tdNum, ...(w.overlap ? warnNum : {}) }}>{w.overlap}</td>
                    <td style={tdNum}>{w.duplicate}</td>
                    <td style={{ ...tdNum, ...(w.unavailable ? warnNum : {}) }}>{w.unavailable}</td>
                    {replacing && <td style={tdNum}>{w.replaced}</td>}
                    {vans && <td style={{ ...tdNum, ...(w.noVan ? warnNum : {}) }}>{w.noVan}</td>}
                  </tr>
                ))}
              </tbody>
              {result.weeks.length > 1 && (
                <tfoot>
                  <tr>
                    <td style={{ ...td, ...foot }}>{t.copy.total}</td>
                    {showDays && <td style={{ ...tdNum, ...foot }}>{result.weeks.reduce((n, w) => n + w.days, 0)}</td>}
                    <td style={{ ...tdNum, ...foot }}>{result.added}</td>
                    <td style={{ ...tdNum, ...foot }}>{result.extra}</td>
                    <td style={{ ...tdNum, ...foot }}>{result.overlap}</td>
                    <td style={{ ...tdNum, ...foot }}>{result.duplicate}</td>
                    <td style={{ ...tdNum, ...foot }}>{result.unavailable}</td>
                    {replacing && <td style={{ ...tdNum, ...foot }}>{result.replaced}</td>}
                    {vans && <td style={{ ...tdNum, ...foot }}>{result.noVan}</td>}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {result.extra > 0 && <p style={hint}>{t.copy.extraHint}</p>}
            {result.overlap > 0 && <p style={hint}>{t.copy.overlapHint}</p>}
            {result.duplicate > 0 && <p style={hint}>{t.copy.duplicateHint}</p>}
            {result.unavailable > 0 && <p style={hint}>{t.copy.awayHint}</p>}
            {replacing && result.replaced > 0 && <p style={hint}>{t.copy.replacedHint}</p>}
            {vans && result.noVan > 0 && <p style={hint}>{t.copy.noVanHint}</p>}
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ value, label: text, tone }: { value: number; label: string; tone?: "ok" | "warn" }) {
  const f = useFormat();
  return (
    <div style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "8px 10px", background: "var(--menu)" }}>
      <div
        style={{
          fontSize: 20,
          fontWeight: 700,
          fontVariantNumeric: "tabular-nums",
          color: tone === "ok" ? "var(--ok)" : tone === "warn" ? "var(--warn)" : "var(--text)",
        }}
      >
        {f.num(value)}
      </div>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{text}</div>
    </div>
  );
}

const chip = (on: boolean): CSSProperties => ({
  height: 32,
  padding: "0 10px",
  borderRadius: 8,
  border: "1px solid var(--line)",
  background: on ? "var(--btn)" : "var(--menu)",
  color: on ? "#FFFFFF" : "var(--text2)",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
});
const preset = (on: boolean): CSSProperties => ({
  ...chip(false),
  height: 28,
  borderStyle: "dashed",
  ...(on ? { borderStyle: "solid", borderColor: "var(--btn)", color: "var(--text)" } : {}),
});
const linkBtn: CSSProperties = {
  border: 0,
  background: "none",
  color: "var(--muted)",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
  padding: "0 4px",
};
const stepNo: CSSProperties = {
  width: 22,
  height: 22,
  borderRadius: 11,
  display: "grid",
  placeItems: "center",
  background: "var(--btn)",
  color: "#FFFFFF",
  fontSize: 12,
  fontWeight: 700,
  flex: "none",
};
const note: CSSProperties = { margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.45 };
const hint: CSSProperties = { margin: 0, fontSize: 12, color: "var(--muted)", lineHeight: 1.45 };
const warnBox: CSSProperties = {
  margin: 0,
  padding: "8px 10px",
  borderRadius: 8,
  fontSize: 12,
  background: "var(--warn-bg)",
  border: "1px solid var(--warn-line)",
  color: "var(--text)",
};
const tag: CSSProperties = {
  display: "inline-block",
  padding: "2px 8px",
  borderRadius: 6,
  border: "1px solid var(--line)",
  background: "var(--menu)",
  color: "var(--text2)",
  fontSize: 11,
  fontWeight: 600,
  whiteSpace: "nowrap",
};
const th: CSSProperties = {
  textAlign: "left",
  fontWeight: 600,
  color: "var(--muted)",
  padding: "4px 6px 6px",
  borderBottom: "1px solid var(--line)",
  whiteSpace: "nowrap",
  position: "sticky",
  top: 0,
  background: "var(--field)",
};
const thNum: CSSProperties = { ...th, textAlign: "right" };
const td: CSSProperties = { padding: "6px", borderBottom: "1px solid var(--row-line)", whiteSpace: "nowrap" };
const tdNum: CSSProperties = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" };
const foot: CSSProperties = { fontWeight: 700, borderBottom: 0 };
const warnNum: CSSProperties = { color: "var(--warn)", fontWeight: 600 };
