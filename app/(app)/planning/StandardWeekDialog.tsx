"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { saveStandardWeek, type StandardRow } from "./actions";
import { btn1, btn2, PlanDialog } from "./Dialog";
import { run } from "./plan";
import type { PlanDepot } from "./types";
import { depotName } from "./warnings";

type Row = { needed: string[]; startsAt: string; endsAt: string };

/**
 * The normal week of every depot: drivers needed per weekday and the usual
 * times. Single days are changed on the board.
 */
export function StandardWeekDialog({
  depots,
  canEdit,
  onClose,
  onDone,
}: {
  depots: PlanDepot[];
  canEdit: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const t = useT("planning");
  const tc = useT("common");
  const f = useFormat();
  const [rows, setRows] = useState<Record<string, Row>>(() =>
    Object.fromEntries(
      depots.map((d) => {
        const timed = d.standard.find((s) => s.startsAt || s.endsAt);
        return [d.id, { needed: d.standard.map((s) => String(s.needed)), startsAt: timed?.startsAt ?? "", endsAt: timed?.endsAt ?? "" }];
      }),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const edit = (id: string, patch: Partial<Row>) => {
    setError(null);
    setRows((cur) => ({ ...cur, [id]: { ...cur[id], ...patch } }));
  };

  const save = async () => {
    const out: StandardRow[] = [];
    for (const d of depots) {
      const r = rows[d.id];
      for (let i = 0; i < 7; i++) {
        const n = Number(r.needed[i] || 0);
        if (!Number.isInteger(n) || n < 0 || n > 500) return setError(t.errors.invalidNeeded);
        out.push({ depotId: d.id, weekday: i + 1, needed: n, startsAt: r.startsAt || null, endsAt: r.endsAt || null });
      }
    }
    setBusy(true);
    const res = await run(() => saveStandardWeek(out), t.unreachable);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone(t.standard.saved);
  };

  // Weekday names, Monday first: dayShort takes 0 = Sunday.
  const weekdays = Array.from({ length: 7 }, (_, i) => f.dayShort((i + 1) % 7));
  const cols = "minmax(140px, 1.4fr) repeat(7, 52px) 92px 92px";

  return (
    <PlanDialog
      title={t.standard.title}
      subtitle={t.standard.intro}
      width={980}
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() => void save()}
      footer={
        <>
          <button type="button" className="btn2" onClick={onClose} disabled={busy} style={btn2}>
            {canEdit ? tc.cancel : tc.close}
          </button>
          {canEdit && (
            <button type="submit" className="btn1" disabled={busy} style={{ ...btn1, opacity: busy ? 0.6 : 1 }}>
              {busy ? t.shift.saving : t.standard.save}
            </button>
          )}
        </>
      }
    >
      <fieldset disabled={!canEdit || busy} style={{ border: 0, padding: 0, margin: 0, overflowX: "auto" }}>
        <div role="table" aria-label={t.standard.title} style={{ minWidth: 780, display: "flex", flexDirection: "column", gap: 6 }}>
          <div
            role="row"
            style={{ display: "grid", gridTemplateColumns: cols, gap: 6, fontSize: 12, color: "var(--muted)", fontWeight: 600 }}
          >
            <span role="columnheader">{t.depot}</span>
            {weekdays.map((w) => (
              <span
                key={w}
                role="columnheader"
                style={{ textAlign: "center", font: `500 11px ${F.mono}`, letterSpacing: ".08em", textTransform: "uppercase" }}
              >
                {w}
              </span>
            ))}
            <span role="columnheader">{t.day.start}</span>
            <span role="columnheader">{t.day.end}</span>
          </div>
          {depots.map((d) => {
            const r = rows[d.id];
            const name = depotName(d);
            return (
              <div key={d.id} role="row" style={{ display: "grid", gridTemplateColumns: cols, gap: 6, alignItems: "center" }}>
                <span
                  role="rowheader"
                  style={{ fontSize: 14, fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                >
                  {name}
                </span>
                {r.needed.map((v, i) => (
                  <input
                    key={i}
                    role="cell"
                    aria-label={`${name}, ${weekdays[i]}: ${t.day.needed}`}
                    className="fld"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={500}
                    value={v}
                    onChange={(e) => edit(d.id, { needed: r.needed.map((x, j) => (j === i ? e.target.value : x)) })}
                    style={{ height: 38, padding: "0 6px", textAlign: "center" }}
                  />
                ))}
                <input
                  role="cell"
                  aria-label={`${name}: ${t.day.start}`}
                  className="fld"
                  type="time"
                  value={r.startsAt}
                  onChange={(e) => edit(d.id, { startsAt: e.target.value })}
                  style={{ height: 38, padding: "0 6px" }}
                />
                <input
                  role="cell"
                  aria-label={`${name}: ${t.day.end}`}
                  className="fld"
                  type="time"
                  value={r.endsAt}
                  onChange={(e) => edit(d.id, { endsAt: e.target.value })}
                  style={{ height: 38, padding: "0 6px" }}
                />
              </div>
            );
          })}
        </div>
      </fieldset>
    </PlanDialog>
  );
}
