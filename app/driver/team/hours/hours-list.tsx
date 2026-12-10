"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { usualBreak, workedHours } from "@/app/(app)/planning/plan";
import { hoursErrorKey, hoursState, type HoursShift, type TeamDepot, type TeamHours } from "@/lib/driver-team";
import { useFormat, useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { showPlate } from "@/lib/van-check";
import { badge, card, field, muted } from "../../_ui/styles";
import { DepotTag, DotLine } from "../depot-tag";
import { DoneLine, ErrorLine, FieldLabel, Sheet, SheetHead } from "../sheet-parts";

const TIME = /^\d{2}:\d{2}$/;

type Item = { id: string; outcome: "worked"; startsAt: string; endsAt: string; breakMinutes: number } | { id: string; outcome: "no_show" };

/** The times to suggest: the worked ones once set, else the clocked ones, else the planned ones. */
function suggest(s: HoursShift): { startsAt: string; endsAt: string; breakMinutes: number; fromPlan: boolean } {
  if (s.worked) return { startsAt: s.worked.startsAt, endsAt: s.worked.endsAt, breakMinutes: s.worked.breakMinutes, fromPlan: false };
  if (s.clock?.out) return { startsAt: s.clock.in, endsAt: s.clock.out, breakMinutes: s.clock.breakMinutes ?? usualBreak(s.clock.in, s.clock.out), fromPlan: false };
  const startsAt = s.startsAt ?? "";
  const endsAt = s.endsAt ?? "";
  return { startsAt, endsAt, breakMinutes: startsAt && endsAt ? usualBreak(startsAt, endsAt) : 0, fromPlan: true };
}

async function save(items: Item[]) {
  return createDriverBrowserClient().rpc("voorman_hours_save", { items });
}

/**
 * A day's shifts at the team leader's depots with where their hours stand.
 * "Approve all" takes every open shift the driver clocked in and out of,
 * with those times; any shift opens a sheet to set the times or mark a
 * no-show. Approving is final: it confirms and approves in one step.
 */
export function HoursList({ hours, depots }: { hours: TeamHours; depots: TeamDepot[] }) {
  const tAll = useT("team");
  const t = tAll.hours;
  const f = useFormat();
  const router = useRouter();
  const byId = new Map(depots.map((d) => [d.id, d]));
  const [open, setOpen] = useState<HoursShift | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const ready = hours.shifts.filter((s) => hoursState(s) === "open" && s.clock?.out);

  async function approveAll() {
    setBusy(true);
    setError(null);
    const items: Item[] = ready.map((s) => ({ id: s.id, outcome: "worked", ...pick(suggest(s)) }));
    const { error: err } = await save(items);
    setBusy(false);
    if (err) {
      setError(t.errors[hoursErrorKey(err.message)]);
      return;
    }
    setAsking(false);
    setDone(t.approvedAll(items.length));
    router.refresh();
  }

  return (
    <>
      {done && <DoneLine text={done} />}

      {ready.length > 0 &&
        (!asking ? (
          <button
            type="button"
            className="drv-cta press"
            onClick={() => {
              setDone(null);
              setAsking(true);
            }}
          >
            {t.approveAll(ready.length)}
          </button>
        ) : (
          <section className="glass" style={{ ...card, gap: 10 }}>
            <p style={{ margin: 0, fontWeight: 700, fontSize: 15 }}>{t.approveAllAsk(ready.length)}</p>
            <p style={{ ...muted, fontSize: 13 }}>{t.approveAllBody}</p>
            {error && <ErrorLine text={error} />}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
              <button
                type="button"
                className="drv-btn2 press"
                disabled={busy}
                onClick={() => {
                  setAsking(false);
                  setError(null);
                }}
              >
                {t.back}
              </button>
              <button type="button" className="drv-cta press" disabled={busy} onClick={() => void approveAll()} style={{ height: 48 }}>
                {busy ? t.saving : t.approve}
              </button>
            </div>
          </section>
        ))}

      {hours.shifts.length === 0 ? (
        <section className="glass" style={card}>
          <p style={muted}>{t.nothing}</p>
        </section>
      ) : (
        <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
          {hours.shifts.map((s) => {
            const state = hoursState(s);
            const depot = byId.get(s.depotId);
            const look =
              state === "approved"
                ? { background: "var(--ok-bg)", color: "var(--ok)" }
                : state === "open"
                  ? { background: "var(--warn-bg)", color: "var(--warn)" }
                  : { background: "var(--field)", color: "var(--text2)" };
            const times = s.worked
              ? `${s.worked.startsAt} – ${s.worked.endsAt} · ${t.worked(f.num(s.worked.hours))}`
              : s.clock
                ? t.clocked(s.clock.in, s.clock.out)
                : s.startsAt && s.endsAt
                  ? t.planned(s.startsAt, s.endsAt)
                  : null;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  className="glass press"
                  onClick={() => {
                    setDone(null);
                    setOpen(s);
                  }}
                  style={{ width: "100%", borderRadius: 20, padding: "12px 14px", border: "1px solid var(--glass-line)", display: "flex", flexDirection: "column", gap: 4, color: "var(--text)", textAlign: "left", font: "inherit", cursor: "pointer" }}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 8, width: "100%" }}>
                    <span style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {s.driver}
                      {s.mine && <span style={{ marginLeft: 6, fontSize: 12, color: "var(--green)" }}>{tAll.board.you}</span>}
                    </span>
                    <span style={{ ...badge, fontSize: 11, padding: "3px 9px", whiteSpace: "nowrap", flex: "none", ...look }}>{t.states[state]}</span>
                  </span>
                  <span style={{ fontSize: 13, color: "var(--text2)" }}>
                    <DotLine parts={[times, depot ? <DepotTag depot={depot} size={11} /> : null, s.route ? tAll.board.route(s.route) : null]} />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {open && (
        <HoursSheet
          shift={open}
          onClose={() => setOpen(null)}
          onDone={(text) => {
            setDone(text);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

const pick = ({ startsAt, endsAt, breakMinutes }: { startsAt: string; endsAt: string; breakMinutes: number }) => ({ startsAt, endsAt, breakMinutes });

/** One shift: its plan and clock, the times to approve, or a no-show. */
function HoursSheet({ shift: s, onClose, onDone }: { shift: HoursShift; onClose: () => void; onDone: (text: string) => void }) {
  const t = useT("team").hours;
  const f = useFormat();
  const start = suggest(s);
  const [from, setFrom] = useState(start.startsAt);
  const [to, setTo] = useState(start.endsAt);
  const [pause, setPause] = useState(String(start.breakMinutes));
  const [noShowAsk, setNoShowAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = hoursState(s);
  const pauseNum = Number(pause);
  const valid = TIME.test(from) && TIME.test(to) && Number.isInteger(pauseNum) && pauseNum >= 0 && pauseNum <= 600;
  const total = valid ? workedHours(from, to, pauseNum) : null;

  async function send(item: Item, text: string, close: () => void) {
    setBusy(true);
    setError(null);
    const { error: err } = await save([item]);
    setBusy(false);
    if (err) {
      setError(t.errors[hoursErrorKey(err.message)]);
      return;
    }
    onDone(text);
    close();
  }

  return (
    <Sheet labelledBy="hours-sheet-title" busy={busy} onClose={onClose}>
      {(close) => (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <SheetHead id="hours-sheet-title" title={s.driver} busy={busy} backLabel={t.back} closeLabel={t.close} onClose={close} />
          <div style={{ fontSize: 14, color: "var(--text2)", display: "flex", flexDirection: "column", gap: 3 }}>
            {s.startsAt && s.endsAt && <span>{t.planned(s.startsAt, s.endsAt)}</span>}
            <span>{s.clock ? t.clocked(s.clock.in, s.clock.out) : t.notClocked}</span>
            {s.clock?.auto && <span style={{ color: "var(--warn)", fontWeight: 600 }}>{t.autoOut}</span>}
            {s.vehicle && <span>{showPlate(s.vehicle)}</span>}
          </div>

          {state === "approved" && s.worked ? (
            <>
              <p style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                {`${s.worked.startsAt} – ${s.worked.endsAt} · ${t.worked(f.num(s.worked.hours))}`}
              </p>
              {s.worked.approvedBy && <p style={{ ...muted, fontSize: 13 }}>{t.approvedBy(s.worked.approvedBy)}</p>}
            </>
          ) : state === "working" ? (
            <p style={muted}>{t.errors.working}</p>
          ) : noShowAsk ? (
            <>
              <p style={{ margin: 0, fontWeight: 700, fontSize: 15 }}>{t.noShowAsk}</p>
              {error && <ErrorLine text={error} />}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                <button type="button" className="drv-btn2 press" disabled={busy} onClick={() => setNoShowAsk(false)}>
                  {t.back}
                </button>
                <button
                  type="button"
                  className="drv-cta press"
                  disabled={busy}
                  onClick={() => void send({ id: s.id, outcome: "no_show" }, t.noShowDone, close)}
                  style={{ height: 48, background: "var(--crit)", color: "#fff" }}
                >
                  {busy ? t.saving : t.noShow}
                </button>
              </div>
            </>
          ) : (
            <>
              {start.fromPlan && !s.worked && (
                <p role="note" style={{ margin: 0, padding: "10px 12px", borderRadius: 14, background: "var(--warn-bg)", color: "var(--warn)", fontSize: 13, fontWeight: 600 }}>
                  {t.fromPlan}
                </p>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                <div>
                  <FieldLabel htmlFor="hs-start">{t.start}</FieldLabel>
                  <input id="hs-start" type="time" value={from} onChange={(e) => setFrom(e.target.value)} style={field} disabled={busy} />
                </div>
                <div>
                  <FieldLabel htmlFor="hs-end">{t.end}</FieldLabel>
                  <input id="hs-end" type="time" value={to} onChange={(e) => setTo(e.target.value)} style={field} disabled={busy} />
                </div>
              </div>
              <div>
                <FieldLabel htmlFor="hs-break">{t.breakMinutes}</FieldLabel>
                <input id="hs-break" type="number" inputMode="numeric" min={0} max={600} step={5} value={pause} onChange={(e) => setPause(e.target.value)} style={field} disabled={busy} />
              </div>
              <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }} aria-live="polite">
                {total !== null && total > 0 ? t.total(f.num(total)) : t.errors.times}
              </p>
              {error && <ErrorLine text={error} />}
              <button
                type="button"
                className="drv-cta press"
                disabled={busy || total === null || total <= 0}
                onClick={() => void send({ id: s.id, outcome: "worked", startsAt: from, endsAt: to, breakMinutes: pauseNum }, t.approved, close)}
              >
                {busy ? t.saving : t.approve}
              </button>
              {!s.clock && (
                <button type="button" className="drv-btn2 press" disabled={busy} onClick={() => setNoShowAsk(true)} style={{ color: "var(--crit)" }}>
                  {t.noShow}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
