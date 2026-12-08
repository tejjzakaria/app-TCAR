"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { dayOfWeek } from "@/lib/dates";
import { useFormat, useT } from "@/lib/i18n/client";
import { copyDay, resetDay, setDay } from "./actions";
import { DayTargets } from "./CopyDay";
import { btn1, btn2, label, PlanDialog } from "./Dialog";
import { run } from "./plan";
import type { PlanDay, PlanDepot, PlanWeek } from "./types";
import { depotName } from "./warnings";

/**
 * One depot on one day: drivers needed, times and a note, or back to the
 * standard week. Also copies the day (with its planned drivers) to other days.
 */
export function DayDialog({
  depot,
  day,
  week,
  boardDepotIds,
  canEdit,
  onClose,
  onDone,
}: {
  depot: PlanDepot;
  day: PlanDay;
  week: PlanWeek;
  /** Every depot on the board, for copying them all at once. */
  boardDepotIds: string[];
  canEdit: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const t = useT("planning");
  const tc = useT("common");
  const f = useFormat();
  const [needed, setNeeded] = useState(String(day.needed));
  const [startsAt, setStartsAt] = useState(day.startsAt ?? "");
  const [endsAt, setEndsAt] = useState(day.endsAt ?? "");
  const [note, setNote] = useState(day.note ?? "");
  const [busy, setBusy] = useState<"save" | "reset" | "copy" | null>(null);
  const [targets, setTargets] = useState<string[]>([]);
  const [allDepots, setAllDepots] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const standard = depot.standard[(dayOfWeek(day.day) + 6) % 7];

  const save = async () => {
    const n = Number(needed);
    if (!Number.isInteger(n) || n < 0 || n > 500) return setError(t.errors.invalidNeeded);
    setBusy("save");
    const res = await run(
      () => setDay(day.depotId, day.day, { needed: n, startsAt: startsAt || null, endsAt: endsAt || null, note: note.trim() || null }),
      t.unreachable,
    );
    setBusy(null);
    if (!res.ok) return setError(res.error);
    onDone(t.shift.saved);
  };

  const copy = async () => {
    if (targets.length === 0) return setError(t.copy.pick);
    setBusy("copy");
    const res = await run(() => copyDay(day.day, targets, allDepots ? boardDepotIds : [day.depotId]), t.unreachable);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    onDone(t.copy.done(res.added, res.alreadyPlanned, res.unavailable, res.replaced));
  };

  const reset = async () => {
    setBusy("reset");
    const res = await run(() => resetDay(day.depotId, day.day), t.unreachable);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    onDone(t.shift.saved);
  };

  return (
    <PlanDialog
      title={t.day.title(depotName(depot), f.weekdayDay(day.day))}
      subtitle={t.day.standard(standard.needed)}
      width={460}
      busy={busy !== null}
      error={error}
      onClose={onClose}
      onSubmit={() => void save()}
      footer={
        <>
          {canEdit && day.changed && (
            <button
              type="button"
              className="btn2"
              onClick={() => void reset()}
              disabled={busy !== null}
              style={{ ...btn2, marginRight: "auto" }}
            >
              {t.day.reset}
            </button>
          )}
          <button type="button" className="btn2" onClick={onClose} disabled={busy !== null} style={btn2}>
            {canEdit ? tc.cancel : tc.close}
          </button>
          {canEdit && (
            <button type="submit" className="btn1" disabled={busy !== null} style={{ ...btn1, opacity: busy ? 0.6 : 1 }}>
              {busy === "save" ? t.shift.saving : t.day.save}
            </button>
          )}
        </>
      }
    >
      <fieldset
        disabled={!canEdit || busy !== null}
        style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 14 }}
      >
        <label style={label}>
          {t.day.needed}
          <input
            className="fld"
            type="number"
            inputMode="numeric"
            min={0}
            max={500}
            value={needed}
            onChange={(e) => {
              setError(null);
              setNeeded(e.target.value);
            }}
            style={{ width: 140 }}
          />
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <label style={label}>
            {t.day.start}
            <input className="fld" type="time" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </label>
          <label style={label}>
            {t.day.end}
            <input className="fld" type="time" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
          </label>
        </div>
        <label style={label}>
          {t.day.note}
          <input className="fld" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
        </label>
      </fieldset>
      {canEdit && (
        <fieldset
          disabled={busy !== null}
          style={{
            border: 0,
            borderTop: "1px solid var(--line)",
            padding: "16px 0 0",
            margin: "18px 0 0",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>{t.copy.title}</div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{t.copy.intro}</div>
          </div>
          <DayTargets
            week={week}
            from={day.day}
            targets={targets}
            onChange={(next) => {
              setError(null);
              setTargets(next);
            }}
          />
          {boardDepotIds.length > 1 && (
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={allDepots} onChange={(e) => setAllDepots(e.target.checked)} />
              {t.copy.allDepots(boardDepotIds.length)}
            </label>
          )}
          <div>
            <button
              type="button"
              className="btn2"
              onClick={() => void copy()}
              disabled={busy !== null || targets.length === 0}
              style={{ ...btn2, opacity: targets.length === 0 ? 0.6 : 1 }}
            >
              {busy === "copy" ? t.copy.copying : t.copy.button(targets.length)}
            </button>
          </div>
        </fieldset>
      )}
    </PlanDialog>
  );
}
