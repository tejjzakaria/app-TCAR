"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useState, type CSSProperties } from "react";
import { Segmented } from "@/components/Choice";
import { Select } from "@/components/Select";
import { addDays, isoWeek } from "@/lib/dates";
import { useFormat, useT } from "@/lib/i18n/client";
import { copyWeeks, previewCopyWeeks, type ActionResult, type CopyPlanResult, type CopyWeeksInput } from "./actions";
import { chip, CopyWhat, copyOptions, EVERY, FULL_COPY, type CopyChoice } from "./CopyDay";
import { btn1, btn2, label, PlanDialog } from "./Dialog";
import { MAX_COPY_BLOCK, MAX_COPY_WEEKS, run } from "./plan";
import type { PlanDepot, PlanWeek } from "./types";
import { depotName } from "./warnings";

/** Weeks to copy from: this many before the week shown … */
const BACK = 8;
/** … and after it. Weeks to paste to reach further ahead. */
const AHEAD = 12;
const AHEAD_TO = 26;
/** Wait this long after the last change before checking what a copy would do. */
const PREVIEW_DELAY_MS = 300;

const overlaps = (p: CopyWeeksInput) => p.to < addDays(p.from, 7 * p.span) && p.from < addDays(p.to, 7 * p.span * p.repeats);

/** Keeps the choice valid: no more weeks than allowed, and the weeks pasted to never overlap the block. */
function settle(p: CopyWeeksInput): CopyWeeksInput {
  const repeats = Math.min(p.repeats, Math.floor(MAX_COPY_WEEKS / p.span));
  const next = { ...p, repeats };
  return overlaps(next) ? { ...next, to: addDays(p.from, 7 * p.span) } : next;
}

/**
 * Copies a whole week, or a block of up to four weeks, onto later (or earlier)
 * weeks, once or several times in a row: this week to next week, one week to
 * the next four, or a block of two weeks forward. What goes along and the
 * planned drivers already there work as in Copy a day. Before copying it shows,
 * week by week, how many drivers get planned and how many are skipped.
 */
export function CopyWeeksDialog({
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
  const [plan, setPlan] = useState<CopyWeeksInput>({ from: week.monday, span: 1, to: addDays(week.monday, 7), repeats: 1 });
  const [depot, setDepot] = useState(depotId ?? (depots.length === 1 ? depots[0].id : EVERY));
  const [choice, setChoice] = useState<CopyChoice>(FULL_COPY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ key: string; res: ActionResult<CopyPlanResult> } | null>(null);

  const ids = depot === EVERY ? depots.map((d) => d.id) : [depot];
  const nothing = !choice.days && !choice.drivers;
  const update = (patch: Partial<CopyWeeksInput>) => {
    setError(null);
    setPlan((cur) => settle({ ...cur, ...patch }));
  };

  // What the copy would do, checked on the server a moment after each change.
  const key = JSON.stringify([plan, ids, copyOptions(choice)]);
  const unreachable = t.unreachable;
  useEffect(() => {
    if (nothing) return;
    let live = true;
    const timer = setTimeout(async () => {
      const [p, i, o] = JSON.parse(key) as Parameters<typeof previewCopyWeeks>;
      const res = await run(() => previewCopyWeeks(p, i, o), unreachable);
      if (live) setPreview({ key, res });
    }, PREVIEW_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, nothing, unreachable]);
  const current = preview?.key === key ? preview.res : null;
  const shownPreview = preview?.res.ok ? preview.res : null;
  const checking = !nothing && !current;

  const weekLabel = (monday: string) => t.copyWeeks.weekOption(isoWeek(monday), `${f.dayMonth(monday)} – ${f.dayMonth(addDays(monday, 6))}`);
  const mondays = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, 7 * i));
  const sourceOptions = mondays(addDays(week.monday, -7 * BACK), BACK + AHEAD + 1);
  const toOptions = mondays(addDays(week.monday, -7 * BACK), BACK + AHEAD_TO + 1).filter((m) => !overlaps({ ...plan, to: m }));
  const maxRepeats = Math.floor(MAX_COPY_WEEKS / plan.span);
  const targets = mondays(plan.to, plan.span * plan.repeats);
  const quick = [
    { key: "next", label: t.copyWeeks.nextWeek, patch: { span: 1, to: addDays(plan.from, 7), repeats: 1 } },
    { key: "next4", label: t.copyWeeks.nextWeeks(4), patch: { span: 1, to: addDays(plan.from, 7), repeats: 4 } },
    { key: "next8", label: t.copyWeeks.nextWeeks(8), patch: { span: 1, to: addDays(plan.from, 7), repeats: 8 } },
  ];

  const blocked = busy || nothing || !current?.ok;
  const copy = async () => {
    if (nothing) return setError(t.copy.pickWhat);
    if (!current?.ok) return;
    setBusy(true);
    const res = await run(() => copyWeeks(plan, ids, copyOptions(choice)), t.unreachable);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    const n = res.weeks.length;
    onDone(
      choice.drivers ? t.copyWeeks.done(n, res.added, res.alreadyPlanned, res.unavailable, res.replaced, res.noVan) : t.copyWeeks.doneDays(n),
    );
  };

  const shown = current?.ok ? current : shownPreview;
  const planned = shown?.sources.reduce((n, s) => n + s.planned, 0) ?? 0;
  const published = shown?.weeks.filter((w) => w.published).length ?? 0;
  const replacing = choice.drivers && choice.mode === "replace";

  return (
    <PlanDialog
      title={t.copyWeeks.title}
      subtitle={t.copyWeeks.intro}
      width={680}
      busy={busy}
      error={error ?? (current && !current.ok ? current.error : null)}
      onClose={onClose}
      onSubmit={() => void copy()}
      footer={
        <>
          <button type="button" className="btn2" onClick={onClose} disabled={busy} style={btn2}>
            {tc.cancel}
          </button>
          <button type="submit" className="btn1" disabled={blocked} style={{ ...btn1, opacity: blocked ? 0.6 : 1 }}>
            {busy ? t.copyWeeks.copying : t.copyWeeks.button(targets.length)}
          </button>
        </>
      }
    >
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          <div style={label}>
            <span>{t.copyWeeks.from}</span>
            <Select
              ariaLabel={t.copyWeeks.from}
              value={plan.from}
              onChange={(from) => update({ from })}
              options={sourceOptions.map((m) => ({ value: m, label: weekLabel(m) }))}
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
          <span>{t.copyWeeks.block}</span>
          <Segmented
            label={t.copyWeeks.block}
            value={String(plan.span)}
            // A longer block moves the paste to right after it.
            onChange={(v) => update({ span: Number(v), to: addDays(plan.from, 7 * Number(v)) })}
            options={Array.from({ length: MAX_COPY_BLOCK }, (_, i) => ({ value: String(i + 1), label: t.copyWeeks.blockOf(i + 1) }))}
            height={38}
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          <div style={label}>
            <span>{t.copyWeeks.to}</span>
            <Select
              ariaLabel={t.copyWeeks.to}
              value={plan.to}
              onChange={(to) => update({ to })}
              options={toOptions.map((m) => ({ value: m, label: weekLabel(m) }))}
            />
          </div>
          <div style={label}>
            <span>{t.copyWeeks.repeats}</span>
            <Select
              ariaLabel={t.copyWeeks.repeats}
              value={String(plan.repeats)}
              onChange={(v) => update({ repeats: Number(v) })}
              options={Array.from({ length: maxRepeats }, (_, i) => ({ value: String(i + 1), label: t.copyWeeks.times(i + 1) }))}
            />
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 12, color: "var(--muted)", marginRight: 2 }}>{t.copyWeeks.quick}</span>
          {quick.map((q) => {
            const on = plan.span === q.patch.span && plan.to === q.patch.to && plan.repeats === q.patch.repeats;
            return (
              <button key={q.key} type="button" onClick={() => update(q.patch)} aria-pressed={on} style={chip(on)}>
                {q.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
          <span style={{ color: "var(--muted)", marginRight: 2 }}>{t.copyWeeks.goesTo}</span>
          {targets.map((m) => (
            <span key={m} title={weekLabel(m)} style={tag}>
              {t.copyWeeks.weekShort(isoWeek(m))}
            </span>
          ))}
        </div>

        <CopyWhat choice={choice} onChange={setChoice} driversLabel={t.copyWeeks.whatDrivers} />

        <section
          aria-live="polite"
          aria-busy={checking}
          style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12, display: "flex", flexDirection: "column", gap: 10 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>{t.copyWeeks.preview}</span>
            {checking && <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.copyWeeks.checking}</span>}
          </div>
          {nothing ? (
            <p style={note}>{t.copy.pickWhat}</p>
          ) : !shown ? (
            <p style={note}>{t.copyWeeks.checking}</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, opacity: checking ? 0.55 : 1, transition: "opacity .15s" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {shown.sources.map((s) => (
                  <p key={s.monday} style={note}>
                    {t.copyWeeks.holds(t.copyWeeks.weekShort(isoWeek(s.monday)), s.needed, s.planned)}
                  </p>
                ))}
              </div>
              {published > 0 && (
                <p
                  role="note"
                  style={{
                    margin: 0,
                    padding: "8px 10px",
                    borderRadius: 8,
                    fontSize: 12,
                    background: "var(--warn-bg)",
                    border: "1px solid var(--warn-line)",
                    color: "var(--text)",
                  }}
                >
                  {t.copyWeeks.publishedWarning(published)}
                </p>
              )}
              {!choice.drivers ? (
                <p style={note}>{t.copyWeeks.daysOnly(shown.weeks.length)}</p>
              ) : planned === 0 ? (
                <p style={note}>{t.copyWeeks.nothingPlanned}</p>
              ) : (
                <>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr>
                          <th style={th}>{t.copyWeeks.colWeek}</th>
                          <th style={th} aria-hidden="true" />
                          <th style={thNum}>{t.copyWeeks.colAdded}</th>
                          <th style={thNum}>{t.copyWeeks.colBusy}</th>
                          <th style={thNum}>{t.copyWeeks.colAway}</th>
                          {replacing && <th style={thNum}>{t.copyWeeks.colReplaced}</th>}
                          {choice.vans && <th style={thNum}>{t.copyWeeks.colNoVan}</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {shown.weeks.map((w) => (
                          <tr key={w.monday}>
                            <td style={td} title={weekLabel(w.monday)}>
                              {t.copyWeeks.weekShort(isoWeek(w.monday))}
                              <span style={{ color: "var(--muted)" }}> · {f.dayMonth(w.monday)}</span>
                            </td>
                            <td style={td}>
                              <span style={{ ...tag, ...(w.published ? publishedTag : {}) }}>
                                {w.published ? t.copyWeeks.published : t.copyWeeks.draft}
                              </span>
                            </td>
                            <td style={{ ...tdNum, fontWeight: 700 }}>{w.added}</td>
                            <td style={{ ...tdNum, ...(w.alreadyPlanned ? warnNum : {}) }}>{w.alreadyPlanned}</td>
                            <td style={{ ...tdNum, ...(w.unavailable ? warnNum : {}) }}>{w.unavailable}</td>
                            {replacing && <td style={tdNum}>{w.replaced}</td>}
                            {choice.vans && <td style={{ ...tdNum, ...(w.noVan ? warnNum : {}) }}>{w.noVan}</td>}
                          </tr>
                        ))}
                      </tbody>
                      {shown.weeks.length > 1 && (
                        <tfoot>
                          <tr>
                            <td style={{ ...td, fontWeight: 700, borderBottom: 0 }} colSpan={2}>
                              {t.copyWeeks.total(shown.weeks.length)}
                            </td>
                            <td style={{ ...tdNum, fontWeight: 700, borderBottom: 0 }}>{shown.added}</td>
                            <td style={{ ...tdNum, borderBottom: 0 }}>{shown.alreadyPlanned}</td>
                            <td style={{ ...tdNum, borderBottom: 0 }}>{shown.unavailable}</td>
                            {replacing && <td style={{ ...tdNum, borderBottom: 0 }}>{shown.replaced}</td>}
                            {choice.vans && <td style={{ ...tdNum, borderBottom: 0 }}>{shown.noVan}</td>}
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    {shown.alreadyPlanned > 0 && <p style={hint}>{t.copyWeeks.busyHint}</p>}
                    {shown.unavailable > 0 && <p style={hint}>{t.copyWeeks.awayHint}</p>}
                    {choice.vans && shown.noVan > 0 && <p style={hint}>{t.copyWeeks.noVanHint}</p>}
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </fieldset>
    </PlanDialog>
  );
}

const note: CSSProperties = { margin: 0, fontSize: 13, color: "var(--muted)" };
const hint: CSSProperties = { margin: 0, fontSize: 12, color: "var(--muted)", lineHeight: 1.45 };
const tag: CSSProperties = {
  display: "inline-block",
  padding: "2px 8px",
  borderRadius: 6,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text2)",
  fontSize: 11,
  fontWeight: 600,
  whiteSpace: "nowrap",
};
const publishedTag: CSSProperties = { background: "var(--ok-bg)", borderColor: "var(--ok-line)", color: "var(--ok)" };
const th: CSSProperties = {
  textAlign: "left",
  fontWeight: 600,
  color: "var(--muted)",
  padding: "4px 8px 6px",
  borderBottom: "1px solid var(--line)",
  whiteSpace: "nowrap",
};
const thNum: CSSProperties = { ...th, textAlign: "right" };
const td: CSSProperties = { padding: "6px 8px", borderBottom: "1px solid var(--row-line)", whiteSpace: "nowrap" };
const tdNum: CSSProperties = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" };
const warnNum: CSSProperties = { color: "var(--warn)", fontWeight: 600 };
