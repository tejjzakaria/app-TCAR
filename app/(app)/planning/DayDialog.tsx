"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { dayOfWeek } from "@/lib/dates";
import { useFormat, useT } from "@/lib/i18n/client";
import { resetDay, setDay } from "./actions";
import { btn1, btn2, label, PlanDialog } from "./Dialog";
import { run } from "./plan";
import type { PlanDay, PlanDepot } from "./types";
import { depotName } from "./warnings";

/**
 * One depot on one day: drivers needed, times and a note, or back to the
 * standard week. "Copy this day" opens the copy dialog on this day.
 */
export function DayDialog({
  depot,
  day,
  canEdit,
  onCopy,
  onClose,
  onDone,
}: {
  depot: PlanDepot;
  day: PlanDay;
  canEdit: boolean;
  /** Opens the copy dialog on this day and depot. */
  onCopy: () => void;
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
  const [busy, setBusy] = useState<"save" | "reset" | null>(null);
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
        <div style={{ borderTop: "1px solid var(--line)", paddingTop: 14, marginTop: 4 }}>
          <button type="button" className="btn2" onClick={onCopy} disabled={busy !== null} style={btn2}>
            {t.day.copy}
          </button>
        </div>
      )}
    </PlanDialog>
  );
}
