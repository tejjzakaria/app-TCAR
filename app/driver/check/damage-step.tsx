"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, type CSSProperties } from "react";
import { F } from "@/lib/fonts";
import { D, Ic } from "../_ui/icons";
import { errorBox, h1, intro, type CheckT } from "./flow";

/**
 * Step 3: is there new damage? "No" finishes the check and moves on to
 * clocking in by itself; "Yes" asks where, then sends it.
 */
export function DamageStep({
  t,
  initialNote,
  busy,
  error,
  onAnswer,
}: {
  t: CheckT;
  initialNote: string | null;
  busy: boolean;
  error: string | null;
  onAnswer: (damage: boolean, note: string | null) => void;
}) {
  const [yes, setYes] = useState(Boolean(initialNote));
  const [note, setNote] = useState(initialNote ?? "");
  const [missing, setMissing] = useState(false);

  return (
    <>
      <div>
        <h1 style={h1}>{t.damageTitle}</h1>
        <p style={intro}>{t.damageQuestion}</p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        <button
          type="button"
          className="press"
          disabled={busy}
          aria-pressed={false}
          onClick={() => onAnswer(false, null)}
          style={{ ...choice, background: "#063A1F", color: "#FFFFFF", borderColor: "transparent" }}
        >
          <span style={{ ...dot, background: "#D4F25A", color: "#1B2A06" }}>
            {busy && !yes ? <span className="drv-spin" /> : <Ic d={D.check} size={20} style={{ strokeWidth: 2.6 }} />}
          </span>
          {t.noDamage}
        </button>
        <button
          type="button"
          className="press"
          disabled={busy}
          aria-pressed={yes}
          onClick={() => setYes(true)}
          style={{ ...choice, borderColor: yes ? "var(--warn)" : "var(--line)", background: yes ? "var(--warn-bg)" : "var(--glass)" }}
        >
          <span style={{ ...dot, background: "var(--warn-bg)", color: "var(--warn)" }}>
            <Ic d={D.warn} size={20} />
          </span>
          {t.yesDamage}
        </button>
      </div>

      {yes && (
        <div className="glass drv-pop" style={{ borderRadius: 20, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <textarea
            autoFocus
            value={note}
            onChange={(e) => {
              setNote(e.target.value.slice(0, 1000));
              setMissing(false);
            }}
            placeholder={t.damagePlaceholder}
            aria-label={t.damagePlaceholder}
            style={{
              minHeight: 96,
              padding: 12,
              borderRadius: 14,
              border: `1px solid ${missing ? "var(--crit)" : "var(--line)"}`,
              background: "var(--field)",
              font: `400 16px ${F.body}`,
              color: "var(--text)",
              resize: "none",
            }}
          />
          <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.damageHint}</div>
          <button
            type="button"
            className="drv-cta press"
            disabled={busy}
            onClick={() => {
              if (!note.trim()) return setMissing(true);
              onAnswer(true, note.trim());
            }}
          >
            {busy ? <span className="drv-spin" /> : null}
            {t.sendDamage}
            <Ic d={D.arrow} size={18} />
          </button>
        </div>
      )}

      {(error || missing) && (
        <p role="alert" style={errorBox}>
          {missing ? t.errors.describe : error}
        </p>
      )}
    </>
  );
}

const choice: CSSProperties = {
  minHeight: 132,
  padding: 14,
  borderRadius: 22,
  border: "1.5px solid",
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  justifyContent: "space-between",
  gap: 10,
  textAlign: "left",
  font: `700 16px ${F.body}`,
  color: "var(--text)",
  cursor: "pointer",
};
const dot: CSSProperties = { width: 40, height: 40, borderRadius: 13, display: "grid", placeItems: "center" };
