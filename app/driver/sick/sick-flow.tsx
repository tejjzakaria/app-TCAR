"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties, type ReactNode } from "react";
import { addDays } from "@/lib/dates";
import { SICK_BACK, type DriverSick, type SickBack } from "@/lib/driver-sick";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { e164 } from "@/lib/phone";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { nlClock } from "@/lib/van-check";
import { D, Ic } from "../_ui/icons";
import { card, h2, muted } from "../_ui/styles";

type RawSick = {
  id: string;
  starts_on: string;
  back: SickBack;
  back_on: string | null;
  note: string | null;
  callback: boolean;
  created_at: string;
  handled: boolean;
  can_undo: boolean;
  recovered?: boolean;
  recovered_by_office?: boolean;
  can_recover?: boolean;
  released: DriverSick["released"] | null;
};

const fromRaw = (r: RawSick): DriverSick => ({
  id: r.id,
  startsOn: r.starts_on,
  back: r.back,
  backOn: r.back_on,
  note: r.note,
  callback: r.callback,
  createdAt: r.created_at,
  handled: r.handled,
  canUndo: r.can_undo,
  recovered: r.recovered === true,
  recoveredByOffice: r.recovered_by_office === true,
  canRecover: r.can_recover === true,
  released: r.released ?? [],
});

type When = "today" | "tomorrow" | "other";

export function SickFlow({
  today,
  firstName,
  officePhone,
  sickBefore,
  report: initial,
}: {
  today: string;
  firstName: string;
  officePhone: string | null;
  /** "06:00": report before this for today. */
  sickBefore: string;
  report: DriverSick | null;
}) {
  const t = useT("driverApp").sick;
  const f = useFormat();
  const router = useRouter();
  const phone = e164(officePhone);
  const [report, setReport] = useState(initial);
  const [when, setWhen] = useState<When>("today");
  const [other, setOther] = useState(addDays(today, 2));
  const [back, setBack] = useState<SickBack>("unsure");
  const [note, setNote] = useState("");
  const [callback, setCallback] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const day = when === "today" ? today : when === "tomorrow" ? addDays(today, 1) : other;

  async function send() {
    if (day < today || day > addDays(today, 14)) {
      setError(t.errors.range);
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: err } = await createDriverBrowserClient().rpc("driver_sick_report", {
      starts: day,
      back,
      note: note.trim() || null,
      callback,
    });
    setBusy(false);
    if (err) {
      setError(err.code === "23505" ? t.errors.already : err.code === "22023" ? t.errors.range : t.errors.generic);
      return;
    }
    setReport(fromRaw(data as RawSick));
    router.refresh();
  }

  async function undo() {
    if (!report) return;
    setBusy(true);
    setError(null);
    const { error: err } = await createDriverBrowserClient().rpc("driver_sick_withdraw", { report: report.id });
    setBusy(false);
    if (err) {
      setError(err.code === "55000" ? t.errors.late : t.errors.generic);
      return;
    }
    setReport(null);
    router.refresh();
  }

  /** "I'm better": working again today or tomorrow (from the first sick day when that is still to come). */
  async function better(day: string) {
    if (!report) return;
    setBusy(true);
    setError(null);
    const { data, error: err } = await createDriverBrowserClient().rpc("driver_sick_recovered", { report: report.id, back_day: day });
    setBusy(false);
    if (err) {
      setError(err.code === "22023" ? t.errors.betterRange : err.code === "55000" ? t.errors.betterAlready : t.errors.generic);
      return;
    }
    setReport(fromRaw(data as RawSick));
    router.refresh();
  }

  return (
    <main className="drv-main bare">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <Link href="/driver" aria-label={t.back} className="glass press" style={backBtn}>
          <Ic d={D.left} />
        </Link>
        <div style={{ fontSize: 16, fontWeight: 700 }}>{t.pageTitle}</div>
        <span style={{ width: 44 }} />
      </div>

      {report ? (
        <Sent report={report} today={today} firstName={firstName} busy={busy} error={error} onUndo={undo} onBetter={better} />
      ) : (
        <>
          <section className="glass" style={{ ...card, flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
            <span
              aria-hidden="true"
              style={{
                width: 42,
                height: 42,
                borderRadius: 13,
                flex: "none",
                display: "grid",
                placeItems: "center",
                background: "var(--crit-bg)",
                color: "var(--crit)",
              }}
            >
              <Ic d={D.thermo} size={20} />
            </span>
            <div>
              <h1 style={{ margin: 0, font: `700 21px ${F.display}`, letterSpacing: "-.02em" }}>{t.title}</h1>
              <p style={{ ...muted, fontSize: 14, marginTop: 4 }}>{t.body(sickBefore)}</p>
            </div>
          </section>

          <section className="glass" style={card}>
            <h2 id="drv-sick-when" style={{ ...h2, fontSize: 15 }}>
              {t.when}
            </h2>
            <div role="group" aria-labelledby="drv-sick-when" style={chipRow}>
              <Chip on={when === "today"} onClick={() => setWhen("today")} label={t.today} sub={f.weekdayDay(today)} />
              <Chip on={when === "tomorrow"} onClick={() => setWhen("tomorrow")} label={t.tomorrow} sub={f.weekdayDay(addDays(today, 1))} />
              <Chip
                on={when === "other"}
                onClick={() => setWhen("other")}
                label={t.other}
                sub={when === "other" ? f.weekdayDay(other) : undefined}
              />
            </div>
            {when === "other" && (
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600 }}>
                {t.pickDay}
                <input
                  type="date"
                  value={other}
                  min={addDays(today, 2)}
                  max={addDays(today, 14)}
                  onChange={(e) => e.target.value && setOther(e.target.value)}
                  style={field}
                />
              </label>
            )}
          </section>

          <section className="glass" style={card}>
            <h2 id="drv-sick-back" style={{ ...h2, fontSize: 15 }}>
              {t.backQ}
            </h2>
            <div role="group" aria-labelledby="drv-sick-back" style={chipRow}>
              {SICK_BACK.map((b) => (
                <Chip key={b} on={back === b} onClick={() => setBack(b)} label={t.backs[b]} />
              ))}
            </div>
          </section>

          <section className="glass" style={card}>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 15, fontWeight: 700 }}>
              <span>
                {t.note}
                <span style={{ display: "block", fontSize: 12, fontWeight: 500, color: "var(--muted)", marginTop: 2 }}>{t.noteHint}</span>
              </span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder={t.notePh}
                style={{ ...field, height: "auto", padding: 12, resize: "vertical", fontFamily: "inherit" }}
              />
            </label>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                fontSize: 15,
                fontWeight: 600,
                minHeight: 44,
              }}
            >
              {t.callback}
              <input type="checkbox" className="drv-switch" checked={callback} onChange={(e) => setCallback(e.target.checked)} />
            </label>
          </section>

          {error && (
            <p role="alert" style={{ margin: 0, padding: "0 6px", fontSize: 14, fontWeight: 600, color: "var(--crit)" }}>
              {error}
            </p>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <button type="button" className="drv-cta press" style={{ height: 56 }} disabled={busy} onClick={send}>
              {busy && <span className="drv-spin" aria-hidden="true" />}
              {busy ? t.sending : t.send}
              {!busy && <Ic d={D.arrow} size={19} />}
            </button>
            {phone && (
              <a href={`tel:${phone}`} className="drv-btn2 press" style={{ height: 52 }}>
                <Ic d={D.phone} size={18} />
                {t.callInstead}
              </a>
            )}
          </div>
        </>
      )}
    </main>
  );
}

function Sent({
  report,
  today,
  firstName,
  busy,
  error,
  onUndo,
  onBetter,
}: {
  report: DriverSick;
  today: string;
  firstName: string;
  busy: boolean;
  error: string | null;
  onUndo: () => void;
  onBetter: (day: string) => void;
}) {
  const t = useT("driverApp").sick;
  const f = useFormat();
  const [asking, setAsking] = useState(false);
  // Working again today or tomorrow; never before the first sick day.
  const first = report.startsOn > today ? report.startsOn : today;
  const [day, setDay] = useState(first);
  const shifts = report.released.map((r) => `${r.route ?? r.depot} · ${f.weekdayDay(r.day)}`);
  const rows: [string, ReactNode][] = report.recovered
    ? [
        [t.sickFrom, f.weekdayDay(report.startsOn)],
        [t.workingFrom, report.backOn ? f.weekdayDay(report.backOn) : "—"],
      ]
    : [
        [t.sickFrom, f.weekdayDay(report.startsOn)],
        [t.expectedBack, report.backOn ? `${t.backs[report.back]} · ${f.weekdayDay(report.backOn)}` : t.backs[report.back]],
        [t.released(shifts.length), shifts.length ? shifts.map((s) => <div key={s}>{s}</div>) : t.noneReleased],
      ];
  if (report.recovered)
    return (
      <>
        <section className="glass drv-pop" style={{ ...card, alignItems: "center", textAlign: "center", padding: "26px 18px" }}>
          <span
            aria-hidden="true"
            style={{
              width: 64,
              height: 64,
              borderRadius: 22,
              display: "grid",
              placeItems: "center",
              background: "var(--ok-bg)",
              color: "var(--ok)",
            }}
          >
            <Ic d={D.check} size={30} />
          </span>
          <h1 style={{ margin: 0, font: `700 24px ${F.display}`, letterSpacing: "-.02em" }}>{t.betterTitle(firstName)}</h1>
          <p style={{ ...muted, fontSize: 14 }}>{report.recoveredByOffice ? t.betterOffice : t.betterBody}</p>
        </section>
        <section className="glass" style={{ borderRadius: 24, padding: 6 }}>
          <dl style={{ margin: 0 }}>
            {rows.map(([k, v], i) => (
              <div
                key={k}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: 12,
                  fontSize: 14,
                  borderBottom: i === rows.length - 1 ? "none" : "1px solid var(--row-line)",
                }}
              >
                <dt style={{ color: "var(--muted)" }}>{k}</dt>
                <dd style={{ margin: 0, fontWeight: 600, textAlign: "right" }}>{v}</dd>
              </div>
            ))}
          </dl>
        </section>
        <Link href="/driver" className="drv-cta press" style={{ height: 54 }}>
          {t.backToday}
        </Link>
      </>
    );
  return (
    <>
      <section className="glass drv-pop" style={{ ...card, alignItems: "center", textAlign: "center", padding: "26px 18px" }}>
        <span
          aria-hidden="true"
          style={{
            width: 64,
            height: 64,
            borderRadius: 22,
            display: "grid",
            placeItems: "center",
            background: "var(--ok-bg)",
            color: "var(--ok)",
          }}
        >
          <Ic d={D.check} size={30} />
        </span>
        <h1 style={{ margin: 0, font: `700 24px ${F.display}`, letterSpacing: "-.02em" }}>{t.sentTitle(firstName)}</h1>
        <p style={{ ...muted, fontSize: 14 }}>{report.handled ? t.handled : t.sentBody(nlClock(report.createdAt))}</p>
      </section>

      <section className="glass" style={{ borderRadius: 24, padding: 6 }}>
        <dl style={{ margin: 0 }}>
          {rows.map(([k, v], i) => (
            <div
              key={k}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                padding: 12,
                fontSize: 14,
                borderBottom: i === rows.length - 1 && !report.callback ? "none" : "1px solid var(--row-line)",
              }}
            >
              <dt style={{ color: "var(--muted)" }}>{k}</dt>
              <dd style={{ margin: 0, fontWeight: 600, textAlign: "right" }}>{v}</dd>
            </div>
          ))}
        </dl>
        {report.callback && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: 12, fontSize: 14, fontWeight: 600, color: "var(--green)" }}>
            <Ic d={D.phone} size={16} />
            {t.callbackLine}
          </div>
        )}
      </section>

      {error && (
        <p role="alert" style={{ margin: 0, padding: "0 6px", fontSize: 14, fontWeight: 600, color: "var(--crit)" }}>
          {error}
        </p>
      )}

      {asking && (
        <section className="glass" style={card}>
          <h2 id="drv-better-when" style={{ ...h2, fontSize: 15 }}>
            {t.betterQ}
          </h2>
          <div role="group" aria-labelledby="drv-better-when" style={chipRow}>
            <Chip
              on={day === first}
              onClick={() => setDay(first)}
              label={first === today ? t.betterToday : f.weekdayDay(first)}
              sub={first === today ? f.weekdayDay(first) : undefined}
            />
            <Chip
              on={day === addDays(first, 1)}
              onClick={() => setDay(addDays(first, 1))}
              label={first === today ? t.betterTomorrow : f.weekdayDay(addDays(first, 1))}
              sub={first === today ? f.weekdayDay(addDays(first, 1)) : undefined}
            />
          </div>
          <button type="button" className="drv-cta press" style={{ height: 54 }} disabled={busy} onClick={() => onBetter(day)}>
            {busy && <span className="drv-spin" aria-hidden="true" />}
            {busy ? t.betterSending : t.betterSend}
          </button>
          <button type="button" className="drv-btn2 press" style={{ height: 48 }} disabled={busy} onClick={() => setAsking(false)}>
            {t.betterCancel}
          </button>
        </section>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {report.canRecover && !asking && (
          <button type="button" className="drv-cta press" style={{ height: 54 }} disabled={busy} onClick={() => setAsking(true)}>
            <Ic d={D.check} size={19} />
            {t.better}
          </button>
        )}
        <Link href="/driver" className={report.canRecover && !asking ? "drv-btn2 press" : "drv-cta press"} style={{ height: 54 }}>
          {t.backToday}
        </Link>
        {report.canUndo && !asking && (
          <button type="button" className="drv-btn2 press" style={{ height: 50 }} disabled={busy} onClick={onUndo}>
            {busy ? t.undoing : t.mistake}
          </button>
        )}
      </div>
    </>
  );
}

function Chip({ on, onClick, label, sub }: { on: boolean; onClick: () => void; label: string; sub?: string }) {
  return (
    <button
      type="button"
      className="press"
      aria-pressed={on}
      onClick={onClick}
      style={{
        minHeight: 48,
        padding: "8px 14px",
        borderRadius: 14,
        border: `1px solid ${on ? "#063A1F" : "var(--line)"}`,
        background: on ? "#063A1F" : "var(--field)",
        color: on ? "#FFFFFF" : "var(--text)",
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        justifyContent: "center",
        textAlign: "left",
      }}
    >
      <span style={{ fontSize: 15, fontWeight: 700 }}>{label}</span>
      {sub && <span style={{ fontSize: 12, opacity: 0.75, fontWeight: 500 }}>{sub}</span>}
    </button>
  );
}

const chipRow: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8 };
const field: CSSProperties = {
  height: 48,
  padding: "0 12px",
  borderRadius: 14,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  fontSize: 16,
};
const backBtn: CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 14,
  display: "grid",
  placeItems: "center",
  color: "var(--text)",
  border: "1px solid var(--glass-line)",
  padding: 0,
};
