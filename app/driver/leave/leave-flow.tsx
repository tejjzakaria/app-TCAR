"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addDays } from "@/lib/dates";
import { LEAVE_KINDS, dayCount, parseLeaveRequest, type DriverLeave, type LeaveKind, type RawLeaveRequest } from "@/lib/driver-requests";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { D, Ic } from "../_ui/icons";
import { backBtn, badge, card, chip, field, fieldLabel as label, h2, muted, row } from "../_ui/styles";

const TONE: Record<string, { bg: string; fg: string }> = {
  pending: { bg: "var(--warn-bg)", fg: "var(--warn)" },
  approved: { bg: "var(--ok-bg)", fg: "var(--ok)" },
  rejected: { bg: "var(--crit-bg)", fg: "var(--crit)" },
  withdrawn: { bg: "var(--field)", fg: "var(--muted)" },
};

export function LeaveFlow({ today, leave }: { today: string; leave: DriverLeave }) {
  const t = useT("driverApp").leave;
  const f = useFormat();
  const router = useRouter();
  const [requests, setRequests] = useState(leave.requests);
  const [kind, setKind] = useState<LeaveKind>("Holiday");
  const [from, setFrom] = useState(addDays(today, 7));
  const [to, setTo] = useState(addDays(today, 7));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const days = to >= from ? dayCount(from, to) : 0;

  async function send() {
    if (from < today || to < from || days > 63) {
      setError(t.errors.range);
      return;
    }
    setBusy("send");
    setError(null);
    setSent(false);
    const { data, error: err } = await createDriverBrowserClient().rpc("driver_leave_request", {
      kind,
      starts: from,
      ends: to,
      note: note.trim() || null,
    });
    setBusy(null);
    if (err) {
      setError(err.code === "23505" ? t.errors.overlap : err.code === "22023" ? t.errors.range : t.errors.generic);
      return;
    }
    setRequests((rs) => [parseLeaveRequest(data as RawLeaveRequest), ...rs].sort((a, b) => b.startsOn.localeCompare(a.startsOn)));
    setNote("");
    setSent(true);
    router.refresh();
  }

  async function withdraw(id: string) {
    setBusy(id);
    setError(null);
    const { error: err } = await createDriverBrowserClient().rpc("driver_leave_withdraw", { request: id });
    setBusy(null);
    if (err) {
      setError(err.code === "55000" ? t.errors.late : t.errors.generic);
      router.refresh();
      return;
    }
    setRequests((rs) => rs.filter((r) => r.id !== id));
    router.refresh();
  }

  const range = (a: string, b: string) => (a === b ? f.weekdayDay(a) : `${f.weekdayDay(a)} – ${f.weekdayDay(b)}`);

  return (
    <main className="drv-main bare">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <Link href="/driver/shifts" aria-label={t.back} className="glass press" style={backBtn}>
          <Ic d={D.left} />
        </Link>
        <div style={{ fontSize: 16, fontWeight: 700 }}>{t.pageTitle}</div>
        <span style={{ width: 44 }} />
      </div>

      {leave.balances.length > 0 && (
        <section className="glass" style={{ ...card, gap: 10 }}>
          <h2 style={{ ...h2, fontSize: 15 }}>{t.balances}</h2>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${leave.balances.length}, minmax(0, 1fr))`, gap: 8 }}>
            {leave.balances.map((b) => (
              <div key={b.kind} style={{ padding: "10px 12px", borderRadius: 14, background: "var(--field)" }}>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.kinds[b.kind]}</div>
                <div style={{ font: `700 20px ${F.display}`, marginTop: 2 }}>{t.hours(f.num(b.hours, 1))}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="glass" style={card}>
        <div>
          <h1 style={{ margin: 0, font: `700 21px ${F.display}`, letterSpacing: "-.02em" }}>{t.title}</h1>
          <p style={{ ...muted, marginTop: 4 }}>{t.body}</p>
        </div>

        <div role="group" aria-label={t.kind} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {LEAVE_KINDS.map((k) => (
            <button key={k} type="button" className="press" aria-pressed={kind === k} onClick={() => setKind(k)} style={chip(kind === k)}>
              {t.kinds[k]}
            </button>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <label style={label}>
            {t.from}
            <input
              type="date"
              value={from}
              min={today}
              max={addDays(today, 365)}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                setFrom(v);
                if (to < v) setTo(v);
              }}
              style={field}
            />
          </label>
          <label style={label}>
            {t.to}
            <input type="date" value={to} min={from} max={addDays(from, 62)} onChange={(e) => e.target.value && setTo(e.target.value)} style={field} />
          </label>
        </div>
        {days > 0 && <div style={{ fontSize: 13, color: "var(--muted)", marginTop: -6 }}>{`${range(from, to)} · ${t.days(days)}`}</div>}

        <label style={label}>
          {t.note}
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder={t.notePh}
            style={{ ...field, height: "auto", padding: 12, resize: "vertical", fontFamily: "inherit" }}
          />
        </label>

        {error && (
          <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--crit)" }}>
            {error}
          </p>
        )}
        {sent && !error && (
          <p role="status" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--ok)" }}>
            {t.sent}
          </p>
        )}

        <button type="button" className="drv-cta press" style={{ height: 54 }} disabled={busy !== null} onClick={send}>
          {busy === "send" && <span className="drv-spin" aria-hidden="true" />}
          {busy === "send" ? t.sending : t.send}
          {busy !== "send" && <Ic d={D.arrow} size={19} />}
        </button>
      </section>

      <section className="glass" style={{ borderRadius: 24, padding: 6 }} aria-labelledby="drv-leave-mine">
        <h2 id="drv-leave-mine" style={{ ...h2, fontSize: 15, padding: "12px 12px 4px" }}>
          {t.mine}
        </h2>
        {requests.length === 0 ? (
          <p style={{ ...muted, padding: 12 }}>{t.none}</p>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {requests.map((r, i) => {
              const tone = TONE[r.status] ?? TONE.withdrawn;
              return (
                <li key={r.id} style={{ ...row(i === requests.length - 1), flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <span style={{ fontWeight: 700 }}>{range(r.startsOn, r.endsOn)}</span>
                    <span style={{ ...badge, fontSize: 11, padding: "3px 9px", background: tone.bg, color: tone.fg }}>{t.status[r.status]}</span>
                  </div>
                  <div style={{ color: "var(--muted)", fontSize: 13 }}>
                    {[t.kinds[r.kind], t.days(dayCount(r.startsOn, r.endsOn)), r.status === "approved" && r.released > 0 ? t.released(r.released) : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  {r.decisionNote && <div style={{ fontSize: 13, fontStyle: "italic", overflowWrap: "anywhere" }}>“{r.decisionNote}”</div>}
                  {r.status === "pending" && (
                    <button
                      type="button"
                      className="drv-btn2 press"
                      style={{ height: 40, alignSelf: "flex-start", padding: "0 14px", fontSize: 14 }}
                      disabled={busy !== null}
                      onClick={() => withdraw(r.id)}
                    >
                      {t.withdraw}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
