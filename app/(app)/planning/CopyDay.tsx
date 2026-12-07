"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, type CSSProperties } from "react";
import { Select } from "@/components/Select";
import { useFormat, useT } from "@/lib/i18n/client";
import { copyDay } from "./actions";
import { btn1, btn2, label, PlanDialog } from "./Dialog";
import { run } from "./plan";
import type { PlanDepot, PlanWeek } from "./types";
import { depotName } from "./warnings";

/**
 * Days to copy to: the other days of the week (one by one or all at once) and
 * any other day typed in, past days included.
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
  const weekDays = week.days.map((w) => w.iso).filter((iso) => iso !== from);
  const wholeWeek = weekDays.every((iso) => targets.includes(iso));
  const toggle = (iso: string) => onChange(targets.includes(iso) ? targets.filter((d) => d !== iso) : [...targets, iso].sort());
  const addOther = () => {
    if (otherDay && otherDay !== from && !targets.includes(otherDay)) toggle(otherDay);
    setOtherDay("");
  };
  const beyondWeek = targets.filter((d) => !week.days.some((w) => w.iso === d));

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
      </div>
    </>
  );
}

/** "Every depot" in the depot choice. */
const EVERY = "*";

/**
 * Copies one day of the week to as many other days as picked: drivers needed,
 * times and the planned drivers, for one depot or every depot on the board.
 */
export function CopyDayDialog({
  week,
  depots,
  depotId,
  onClose,
  onDone,
}: {
  week: PlanWeek;
  /** The depots on the board. */
  depots: PlanDepot[];
  /** The depot shown on the board, or null for all of them. */
  depotId: string | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const t = useT("planning");
  const tc = useT("common");
  const f = useFormat();
  const [from, setFrom] = useState(() => (week.days.some((d) => d.iso === week.today) ? week.today : week.monday));
  const [depot, setDepot] = useState(depotId ?? (depots.length === 1 ? depots[0].id : EVERY));
  const [targets, setTargets] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copy = async () => {
    if (targets.length === 0) return setError(t.copy.pick);
    setBusy(true);
    const ids = depot === EVERY ? depots.map((d) => d.id) : [depot];
    const res = await run(() => copyDay(from, targets, ids), t.unreachable);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone(t.copy.done(res.added, res.alreadyPlanned, res.unavailable));
  };

  return (
    <PlanDialog
      title={t.copy.dialogTitle}
      subtitle={t.copy.intro}
      width={520}
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() => void copy()}
      footer={
        <>
          <button type="button" className="btn2" onClick={onClose} disabled={busy} style={btn2}>
            {tc.cancel}
          </button>
          <button
            type="submit"
            className="btn1"
            disabled={busy || targets.length === 0}
            style={{ ...btn1, opacity: busy || targets.length === 0 ? 0.6 : 1 }}
          >
            {busy ? t.copy.copying : t.copy.button(targets.length)}
          </button>
        </>
      }
    >
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 14 }}>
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
        <div style={{ ...label, gap: 8 }}>
          <span>{t.copy.to}</span>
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

const chip = (on: boolean): CSSProperties => ({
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
