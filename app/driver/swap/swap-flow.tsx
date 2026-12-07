"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { capFirst } from "@/lib/dates";
import { parseSwap, type DriverSwap, type RawSwap } from "@/lib/driver-requests";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { DriverShift } from "@/lib/supabase/driver";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { D, Ic } from "../_ui/icons";
import { place, timeRange } from "../_ui/shift";
import { avatar, backBtn, card, field, fieldLabel, muted } from "../_ui/styles";

type Colleague = { id: string; name: string };

export function SwapFlow({ shift, swap: initial, colleagues }: { shift: DriverShift | null; swap: DriverSwap | null; colleagues: Colleague[] | null }) {
  const t = useT("driverApp").swap;
  const ts = useT("driverApp").shifts;
  const f = useFormat();
  const router = useRouter();
  const [swap, setSwap] = useState(initial);
  const [list, setList] = useState(colleagues ?? []);
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const back = shift ? `/driver/shifts?week=${shift.day}` : "/driver/shifts";

  async function send() {
    if (!shift) return;
    if (!picked) {
      setError(t.errors.pick);
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: err } = await createDriverBrowserClient().rpc("driver_swap_offer", {
      shift: shift.id,
      colleague: picked,
      note: note.trim() || null,
    });
    setBusy(false);
    if (err) {
      if (err.code === "22023") {
        setList((l) => l.filter((c) => c.id !== picked));
        setPicked(null);
        setError(t.errors.notFree);
      } else setError(err.code === "55000" ? t.errors.notOpen : err.code === "23505" ? t.errors.already : t.errors.generic);
      return;
    }
    setSwap(parseSwap(data as RawSwap));
    router.refresh();
  }

  async function withdraw() {
    if (!swap) return;
    setBusy(true);
    setError(null);
    const { error: err } = await createDriverBrowserClient().rpc("driver_swap_withdraw", { swap: swap.id });
    setBusy(false);
    if (err && err.code !== "55000") {
      setError(t.errors.generic);
      return;
    }
    router.push(back);
    router.refresh();
  }

  return (
    <main className="drv-main bare">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <Link href={back} aria-label={t.back} className="glass press" style={backBtn}>
          <Ic d={D.left} />
        </Link>
        <div style={{ fontSize: 16, fontWeight: 700 }}>{t.pageTitle}</div>
        <span style={{ width: 44 }} />
      </div>

      {shift && (
        <section className="glass" style={{ ...card, flexDirection: "row", alignItems: "center", gap: 14 }}>
          <div style={{ width: 54, flex: "none", textAlign: "center", padding: "7px 0", borderRadius: 14, background: "var(--field)" }}>
            <div style={{ font: `500 10px ${F.mono}`, letterSpacing: ".08em" }}>{f.weekday(shift.day).toUpperCase()}</div>
            <div style={{ font: `700 19px ${F.display}` }}>{+shift.day.slice(8, 10)}</div>
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{timeRange(shift) ?? ts.noTime}</div>
            <div style={{ fontSize: 13, color: "var(--muted)" }}>{capFirst(place(shift))}</div>
            {shift.route && (
              <div style={{ font: `500 12px ${F.mono}`, color: "var(--text2)", marginTop: 2 }}>
                {ts.route} {shift.route}
              </div>
            )}
          </div>
        </section>
      )}

      {swap ? (
        <section className="glass" style={card} aria-live="polite">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ ...avatar(44), background: swap.status === "accepted" ? "var(--ok-bg)" : "var(--field)", color: swap.status === "accepted" ? "var(--ok)" : "var(--text)" }}>
              <Ic d={swap.status === "accepted" ? D.check : D.swap} />
            </span>
            <div style={{ minWidth: 0 }}>
              <h1 style={{ margin: 0, font: `700 19px ${F.display}` }}>{t.sentTitle(swap.toName)}</h1>
              <p style={{ ...muted, marginTop: 2 }}>{swap.status === "accepted" ? t.acceptedBody : t.sentBody}</p>
            </div>
          </div>
          {swap.note && <div style={{ fontSize: 14, fontStyle: "italic", overflowWrap: "anywhere" }}>“{swap.note}”</div>}
          {error && (
            <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--crit)" }}>
              {error}
            </p>
          )}
          <button type="button" className="drv-btn2 press" style={{ height: 50 }} disabled={busy} onClick={withdraw}>
            {busy && <span className="drv-spin" aria-hidden="true" />}
            {busy ? t.withdrawing : t.withdraw}
          </button>
        </section>
      ) : !shift || colleagues === null ? (
        <section className="glass" style={card}>
          <p style={muted}>{t.closed}</p>
          <Link href={back} className="drv-btn2 press" style={{ height: 50 }}>
            {t.backToShifts}
          </Link>
        </section>
      ) : (
        <section className="glass" style={card}>
          <div>
            <h1 style={{ margin: 0, font: `700 21px ${F.display}`, letterSpacing: "-.02em" }}>{t.title}</h1>
            <p style={{ ...muted, marginTop: 4 }}>{t.body}</p>
          </div>

          {list.length === 0 ? (
            <p style={{ ...muted, padding: "12px 14px", borderRadius: 14, background: "var(--field)" }}>{t.noColleagues}</p>
          ) : (
            <div role="radiogroup" aria-label={t.colleagues} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{t.colleagues}</div>
              {list.map((c) => {
                const on = picked === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className="press"
                    onClick={() => {
                      setPicked(c.id);
                      setError(null);
                    }}
                    style={{
                      minHeight: 54,
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "8px 12px",
                      borderRadius: 16,
                      border: `1.5px solid ${on ? "#063A1F" : "var(--line)"}`,
                      background: on ? "var(--ok-bg)" : "var(--field)",
                      color: "var(--text)",
                      textAlign: "left",
                      fontSize: 16,
                      fontWeight: 700,
                    }}
                  >
                    <span style={{ ...avatar(36), fontSize: 13 }}>{initials(c.name)}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>{c.name}</span>
                    <span
                      aria-hidden="true"
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 99,
                        display: "grid",
                        placeItems: "center",
                        background: on ? "#063A1F" : "transparent",
                        border: on ? "none" : "1.5px solid var(--line)",
                        color: "#FFFFFF",
                      }}
                    >
                      {on && <Ic d={D.check} size={15} />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {list.length > 0 && (
            <label style={fieldLabel}>
              {t.note}
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                rows={2}
                placeholder={t.notePh}
                style={{ ...field, height: "auto", padding: 12, resize: "vertical", fontFamily: "inherit" }}
              />
            </label>
          )}

          {error && (
            <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--crit)" }}>
              {error}
            </p>
          )}

          {list.length > 0 && (
            <button type="button" className="drv-cta press" style={{ height: 54 }} disabled={busy} onClick={send}>
              {busy && <span className="drv-spin" aria-hidden="true" />}
              {busy ? t.sending : t.send}
              {!busy && <Ic d={D.arrow} size={19} />}
            </button>
          )}
        </section>
      )}
    </main>
  );
}

const initials = (name: string) =>
  name
    .replace(/\./g, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase();
