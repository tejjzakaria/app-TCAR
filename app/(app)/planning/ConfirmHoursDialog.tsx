"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useMemo, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Segmented } from "@/components/Choice";
import { Select } from "@/components/Select";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { settleShifts, type Outcome, type SettleItem } from "./actions";
import { timecardLink } from "./timecard-actions";
import { btn1, btn2, label, PlanDialog } from "./Dialog";
import { dayKey, run, spanMinutes, usualBreak, usualBreakFor, usualDayBreak, workedHours } from "./plan";
import type { PlanDay, PlanShift, PlanningData } from "./types";
import { depotName, type Lookup } from "./warnings";

type Row = { outcome: Outcome; startsAt: string; endsAt: string; breakMinutes: string };
/** A row and whether its break is only the usual one we suggest (not worked, entered or clocked). */
type Saved = Row & { suggested?: boolean };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** What is saved now: a planned shift is "planned", a confirmed one has its worked times. */
function saved(s: PlanShift, days: Map<string, PlanDay>): Saved {
  if (s.status === "confirmed" && s.worked) {
    return { outcome: "worked", startsAt: s.worked.startsAt, endsAt: s.worked.endsAt, breakMinutes: String(s.worked.breakMinutes) };
  }
  // Not confirmed yet, and the driver clocked in and out in the app: start from those times.
  if (s.clock?.endsAt) {
    const pause = s.clock.breakMinutes ?? usualBreak(s.clock.startsAt, s.clock.endsAt);
    return {
      outcome: s.status === "no_show" ? "no_show" : "planned",
      startsAt: s.clock.startsAt,
      endsAt: s.clock.endsAt,
      breakMinutes: String(pause),
      suggested: s.clock.breakMinutes === null,
    };
  }
  const day = days.get(dayKey(s.depotId, s.day));
  const startsAt = s.startsAt ?? day?.startsAt ?? "";
  const endsAt = s.endsAt ?? day?.endsAt ?? "";
  const pause = startsAt && endsAt ? usualBreak(startsAt, endsAt) : 0;
  return { outcome: s.status === "no_show" ? "no_show" : "planned", startsAt, endsAt, breakMinutes: String(pause), suggested: true };
}

/**
 * The rows as saved, with the suggested breaks counted per day: a driver with
 * several shifts on a day gets the usual break for all their time that day,
 * less the breaks of their earlier shifts (Working Hours Act).
 */
function savedAll(shifts: PlanShift[], days: Map<string, PlanDay>): Map<string, Row> {
  const rows = new Map(shifts.map((s) => [s.id, saved(s, days)]));
  const byDriverDay = new Map<string, PlanShift[]>();
  for (const s of shifts) byDriverDay.set(`${s.driverId}|${s.day}`, [...(byDriverDay.get(`${s.driverId}|${s.day}`) ?? []), s]);
  for (const group of byDriverDay.values()) {
    if (group.length < 2) continue;
    let worked = 0;
    let taken = 0;
    for (const s of [...group].sort((a, b) => (rows.get(a.id)!.startsAt || "~").localeCompare(rows.get(b.id)!.startsAt || "~"))) {
      const r = rows.get(s.id)!;
      if (!TIME.test(r.startsAt) || !TIME.test(r.endsAt)) continue;
      const span = spanMinutes(r.startsAt, r.endsAt);
      if (r.suggested) r.breakMinutes = String(Math.max(0, usualBreakFor(worked + span) - taken));
      worked += span;
      taken += Number(r.breakMinutes) || 0;
    }
  }
  return rows;
}

const changed = (a: Row, b: Row) =>
  a.outcome !== b.outcome ||
  (a.outcome === "worked" && (a.startsAt !== b.startsAt || a.endsAt !== b.endsAt || Number(a.breakMinutes) !== Number(b.breakMinutes)));

/** Hours of a worked row, or null while its times are incomplete. */
function hoursOf(r: Row) {
  const pause = Number(r.breakMinutes || 0);
  if (!TIME.test(r.startsAt) || !TIME.test(r.endsAt) || !Number.isInteger(pause) || pause < 0) return null;
  return workedHours(r.startsAt, r.endsAt, pause);
}

/**
 * After the day: marks each planned shift as worked (with the real times and
 * break), a no-show, or not yet. Edits on several days are saved together.
 */
export function ConfirmHoursDialog({
  data,
  look,
  days,
  initialDay,
  onClose,
}: {
  data: PlanningData;
  look: Lookup;
  days: Map<string, PlanDay>;
  initialDay: string | null;
  onClose: () => void;
}) {
  const t = useT("planning");
  const tc = useT("common");
  const f = useFormat();
  const router = useRouter();
  const depots = useMemo(() => new Map(data.depots.map((d) => [d.id, d])), [data.depots]);

  // Hours are confirmed from the day itself on.
  const pastDays = data.week.days.filter((d) => d.iso <= data.week.today).map((d) => d.iso);
  const shifts = useMemo(() => data.shifts.filter((s) => s.day <= data.week.today), [data.shifts, data.week.today]);
  const original = useMemo(() => savedAll(shifts, days), [shifts, days]);
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(original));
  const openOn = (iso: string) => shifts.filter((s) => s.day === iso && rows[s.id]?.outcome === "planned").length;
  const [day, setDay] = useState(
    () =>
      (initialDay && pastDays.includes(initialDay) ? initialDay : null) ??
      pastDays.find((iso) => shifts.some((s) => s.day === iso && s.status === "planned")) ??
      pastDays[pastDays.length - 1] ??
      data.week.today,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const order = useMemo(() => data.depots.map((d) => d.id), [data.depots]);
  const today = shifts
    .filter((s) => s.day === day)
    .sort(
      (a, b) =>
        order.indexOf(a.depotId) - order.indexOf(b.depotId) ||
        (a.route ?? "~").localeCompare(b.route ?? "~", undefined, { numeric: true }) ||
        (look.drivers.get(a.driverId)?.name ?? "").localeCompare(look.drivers.get(b.driverId)?.name ?? ""),
    );
  const groups: { depotId: string; shifts: PlanShift[] }[] = [];
  for (const s of today) {
    const last = groups[groups.length - 1];
    if (last?.depotId === s.depotId) last.shifts.push(s);
    else groups.push({ depotId: s.depotId, shifts: [s] });
  }

  const edits = shifts.filter((s) => changed(rows[s.id], original.get(s.id)!));
  const total = today.reduce((n, s) => (rows[s.id].outcome === "worked" ? n + (hoursOf(rows[s.id]) ?? 0) : n), 0);
  const anyOpen = today.some((s) => rows[s.id].outcome === "planned" && !s.worked?.approved);

  const set = (id: string, patch: Partial<Row>) => {
    setError(null);
    setRows((r) => {
      const next = { ...r[id], ...patch };
      // Typing a time on a shift that is not confirmed yet means it was worked.
      if (!patch.outcome && next.outcome !== "worked") next.outcome = "worked";
      if (patch.outcome === "worked" && TIME.test(next.startsAt) && TIME.test(next.endsAt) && next.breakMinutes === "") {
        // Counting the driver's other shifts that day.
        const me = shifts.find((s) => s.id === id);
        const others = shifts
          .filter((s) => me && s.id !== id && s.driverId === me.driverId && s.day === me.day)
          .map((s) => r[s.id])
          .filter((o) => o && o.outcome === "worked" && TIME.test(o.startsAt) && TIME.test(o.endsAt))
          .map((o) => ({ startsAt: o.startsAt, endsAt: o.endsAt, breakMinutes: Number(o.breakMinutes) || 0 }));
        next.breakMinutes = String(usualDayBreak(next.startsAt, next.endsAt, others));
      }
      return { ...r, [id]: next };
    });
  };

  const markRest = () => {
    setError(null);
    setRows((r) => {
      const next = { ...r };
      for (const s of today) if (next[s.id].outcome === "planned" && !s.worked?.approved) next[s.id] = { ...next[s.id], outcome: "worked" };
      return next;
    });
  };

  const save = async () => {
    if (edits.length === 0) return onClose();
    const items: SettleItem[] = [];
    for (const s of edits) {
      const r = rows[s.id];
      if (r.outcome !== "worked") {
        items.push({ id: s.id, outcome: r.outcome });
        continue;
      }
      if (!TIME.test(r.startsAt) || !TIME.test(r.endsAt)) {
        setDay(s.day);
        return setError(t.confirm.needTimes);
      }
      const pause = Number(r.breakMinutes || 0);
      if (!Number.isInteger(pause) || pause < 0 || pause > 600) {
        setDay(s.day);
        return setError(t.confirm.badBreak);
      }
      const h = workedHours(r.startsAt, r.endsAt, pause);
      if (h <= 0 || h > 24) {
        setDay(s.day);
        return setError(t.confirm.badHours);
      }
      items.push({ id: s.id, outcome: "worked", startsAt: r.startsAt, endsAt: r.endsAt, breakMinutes: pause });
    }
    setBusy(true);
    setError(null);
    const res = await run(() => settleShifts(items), t.unreachable);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    toast({ text: t.confirm.saved(res.count) });
    router.refresh();
    onClose();
  };

  return (
    <PlanDialog
      title={t.confirm.title(f.weekdayDay(day))}
      subtitle={t.confirm.intro}
      width={900}
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() => void save()}
      footer={
        <>
          <span style={{ font: `600 13px ${F.body}`, color: "var(--muted)", marginRight: 4 }}>{t.confirm.total(f.num(total, 2))}</span>
          {anyOpen && (
            <button type="button" className="btn2" onClick={markRest} disabled={busy} style={btn2}>
              {t.confirm.allWorked}
            </button>
          )}
          <button type="button" className="btn2" onClick={onClose} disabled={busy} style={btn2}>
            {tc.cancel}
          </button>
          <button
            type="submit"
            className="btn1"
            disabled={busy || edits.length === 0}
            style={{ ...btn1, opacity: busy || edits.length === 0 ? 0.6 : 1 }}
          >
            {busy ? t.confirm.saving : t.confirm.save(edits.length)}
          </button>
        </>
      }
    >
      <div style={{ ...label, maxWidth: 320 }}>
        <span>{t.confirm.day}</span>
        <Select
          ariaLabel={t.confirm.day}
          value={day}
          onChange={(v) => setDay(v)}
          options={pastDays.map((iso) => ({ value: iso, label: t.confirm.dayOption(f.weekdayDay(iso), openOn(iso)) }))}
        />
      </div>
      {today.length === 0 && <p style={{ margin: 0, color: "var(--muted)" }}>{t.confirm.noShifts}</p>}
      {groups.map((g) => (
        <section key={g.depotId} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h3 style={{ margin: 0, font: `700 14px ${F.display}` }}>{depotName(depots.get(g.depotId))}</h3>
          {g.shifts.map((s) => (
            <ShiftLine
              key={s.id}
              shift={s}
              row={rows[s.id]}
              name={look.drivers.get(s.driverId)?.name ?? tc.unknownDriver}
              onChange={(p) => set(s.id, p)}
            />
          ))}
        </section>
      ))}
      {today.length > 0 && <p style={{ margin: 0, fontSize: 12, color: "var(--muted)" }}>{t.confirm.breakHint}</p>}
    </PlanDialog>
  );
}

function ShiftLine({ shift, row, name, onChange }: { shift: PlanShift; row: Row; name: string; onChange: (p: Partial<Row>) => void }) {
  const t = useT("planning");
  const f = useFormat();
  const locked = Boolean(shift.worked?.approved);
  const worked = row.outcome === "worked";
  const h = worked ? hoursOf(row) : null;
  return (
    <div style={line}>
      <div style={{ flex: "1 1 180px", minWidth: 0 }}>
        <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</div>
        <div style={{ font: `500 12px ${F.mono}`, color: "var(--muted)" }}>
          {shift.route ?? t.cell.noRoute}
          {shift.startsAt ? ` · ${shift.startsAt}${shift.endsAt ? `–${shift.endsAt}` : ""}` : ""}
        </div>
        {shift.clock && (
          <div style={{ fontSize: 12, color: "var(--green)", fontWeight: 600, marginTop: 2 }}>
            {t.confirm.clocked(shift.clock.startsAt, shift.clock.endsAt, shift.clock.breakMinutes)}
          </div>
        )}
        {shift.clock?.breaks && <Breaks clock={shift.clock} />}
        {shift.clock?.auto && <div style={{ fontSize: 12, color: "var(--warn)", fontWeight: 600, marginTop: 2 }}>{t.confirm.autoOut}</div>}
        {shift.clock?.timecard && <Timecard shiftId={shift.id} at={shift.clock.timecard.at} out={shift.clock.endsAt !== null} name={name} />}
        {locked && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{t.confirm.approved}</div>}
      </div>
      <fieldset
        disabled={locked}
        style={{ border: 0, padding: 0, margin: 0, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}
      >
        <div style={{ width: 252 }}>
          <Segmented
            label={t.confirm.outcome(name)}
            height={36}
            value={row.outcome}
            onChange={(v) => onChange({ outcome: v as Outcome })}
            disabled={locked}
            options={[
              { value: "worked", label: t.confirm.worked },
              { value: "no_show", label: t.confirm.noShow },
              { value: "planned", label: t.confirm.notYet },
            ]}
          />
        </div>
        <input
          className="fld"
          type="time"
          aria-label={`${name}: ${t.confirm.start}`}
          value={row.startsAt}
          onChange={(e) => onChange({ startsAt: e.target.value })}
          style={{ ...field, width: 104, opacity: worked ? 1 : 0.55 }}
        />
        <input
          className="fld"
          type="time"
          aria-label={`${name}: ${t.confirm.end}`}
          value={row.endsAt}
          onChange={(e) => onChange({ endsAt: e.target.value })}
          style={{ ...field, width: 104, opacity: worked ? 1 : 0.55 }}
        />
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--muted)" }}>
          <span className="sr-only-tc">{`${name}: ${t.confirm.break}`}</span>
          <input
            className="fld"
            type="number"
            inputMode="numeric"
            min={0}
            max={600}
            step={5}
            value={row.breakMinutes}
            onChange={(e) => onChange({ breakMinutes: e.target.value })}
            style={{ ...field, width: 70, opacity: worked ? 1 : 0.55 }}
          />
          {t.confirm.minutes}
        </label>
        <span style={{ width: 64, textAlign: "right", font: `700 14px ${F.mono}`, color: worked ? "var(--text)" : "var(--muted)" }}>
          {h === null ? "—" : t.confirm.hours(f.num(h, 2))}
        </span>
      </fieldset>
    </div>
  );
}

const line: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  flexWrap: "wrap",
  padding: "10px 12px",
  borderRadius: 14,
  border: "1px solid var(--row-line)",
  background: "var(--field)",
};

const field: CSSProperties = { height: 36, padding: "0 10px" };

/** "17:42" in Dutch time, from a timestamp. */
const nlTime = (ts: string) =>
  new Date(ts).toLocaleTimeString("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit", hour12: false });

/** A FedEx shift's timecard: a link to the photo the driver sent, or that it is missing. */
function Timecard({ shiftId, at, out, name }: { shiftId: string; at: string | null; out: boolean; name: string }) {
  const t = useT("planning").confirm;
  const [opening, setOpening] = useState(false);
  if (!at) {
    return (
      <div style={{ fontSize: 12, fontWeight: 600, marginTop: 2, color: out ? "var(--crit)" : "var(--muted)" }}>
        {out ? t.timecardMissing : t.timecardPending}
      </div>
    );
  }
  const open = async () => {
    if (opening) return;
    // Open the tab now, while the click still counts, and point it at the file once the link is there.
    const tab = window.open("", "_blank");
    setOpening(true);
    const res = await timecardLink(shiftId).catch(() => ({ ok: false as const }));
    setOpening(false);
    if (res.ok && tab) tab.location.href = res.url;
    else {
      tab?.close();
      toast({ text: t.timecardFailed, tone: "crit" });
    }
  };
  return (
    <button
      type="button"
      onClick={open}
      disabled={opening}
      aria-label={t.timecardOpen(name)}
      style={{
        marginTop: 2,
        padding: 0,
        border: 0,
        background: "none",
        font: "inherit",
        fontSize: 12,
        fontWeight: 600,
        color: "var(--green)",
        textDecoration: "underline",
        cursor: opening ? "progress" : "pointer",
      }}
    >
      {t.timecard(nlTime(at))}
    </button>
  );
}

/** The breaks the driver started and ended in the app, under the clocked times. */
function Breaks({ clock }: { clock: NonNullable<PlanShift["clock"]> }) {
  const t = useT("planning").confirm;
  const list = clock.breaks ?? [];
  const running = list.find((b) => b.end === null);
  if (!list.length) {
    // Only worth saying once the shift is over.
    return clock.endsAt ? <div style={{ fontSize: 12, color: "var(--warn)", fontWeight: 600, marginTop: 2 }}>{t.noBreak}</div> : null;
  }
  const done = list.filter((b) => b.end !== null);
  const minutes = list.reduce((sum, b) => sum + b.minutes, 0);
  return (
    <div style={{ fontSize: 12, color: "var(--text2)", fontWeight: 600, marginTop: 2 }}>
      {done.length > 0 && t.breaks(done.map((b) => `${b.start}–${b.end}`).join(", "), minutes)}
      {running && (
        <span style={{ color: "var(--info)", display: "block" }}>{t.onBreak(running.start)}</span>
      )}
    </div>
  );
}
