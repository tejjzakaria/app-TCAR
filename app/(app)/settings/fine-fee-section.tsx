"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition, type CSSProperties } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { saveFineAdminFee } from "./actions";

const note: CSSProperties = {
  display: "flex",
  gap: 10,
  alignItems: "flex-start",
  padding: "10px 12px",
  borderRadius: 12,
  background: "var(--head)",
  fontSize: 13,
  color: "var(--text2)",
};

/** "35", "35,00" or "35.5" as euros; null when it is not an amount. */
function parseFee(text: string): number | null {
  const s = text.trim().replace(/\s|€/g, "").replace(",", ".");
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(s)) return null;
  return Number(s);
}

/**
 * Settings → Fines: the administration fee added to every new traffic fine,
 * VAT excluded. A recorded fine keeps the fee it got (the database sets it
 * when the fine is saved).
 */
export function FineFeeSection({ fee, canEdit }: { fee: number | null; canEdit: boolean }) {
  const t = useT("settings").fineFee;
  const tc = useT("common");
  const f = useFormat();
  const ready = fee !== null;
  const show = (v: number) => f.num(v, 2);
  const [saved, setSaved] = useState<number>(fee ?? 35);
  const [text, setText] = useState<string>(show(fee ?? 35));
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [saving, startSaving] = useTransition();
  const value = parseFee(text);
  const valid = value !== null && value <= 1000;
  const changed = value !== saved;
  const editable = canEdit && ready;

  const save = () => {
    if (!valid) return setMsg({ tone: "err", text: t.invalid });
    const next = value;
    setMsg(null);
    startSaving(async () => {
      const res = await saveFineAdminFee(next).catch(() => ({ ok: false as const, error: t.save("offline") }));
      if (res.ok) {
        setSaved(next);
        setText(show(next));
        setMsg({ tone: "ok", text: t.saved });
      } else {
        setMsg({ tone: "err", text: res.error });
      }
    });
  };

  const example = valid ? value : saved;
  return (
    <section className="glass" style={{ borderRadius: 24, padding: 22, display: "flex", flexDirection: "column", gap: 18, maxWidth: 760 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t.title}</h2>
        <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.text}</div>
      </div>

      {!ready && (
        <div role="status" style={{ ...note, background: "var(--warn-bg)", color: "var(--warn)", fontWeight: 600 }}>
          {t.notReady}
        </div>
      )}

      <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 600, maxWidth: 320 }}>
        {t.label}
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <input
            className="fld"
            inputMode="decimal"
            value={text}
            disabled={!editable}
            aria-invalid={!valid}
            onChange={(e) => {
              setMsg(null);
              setText(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && editable && changed && !saving) save();
            }}
            style={{ flex: 1, fontVariantNumeric: "tabular-nums" }}
          />
          <span style={{ fontWeight: 400, color: "var(--muted)", whiteSpace: "nowrap" }}>{t.unit}</span>
        </span>
      </label>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={note}>
          <Icon d={ICONS.deductions} size={16} style={{ flex: "none", marginTop: 1, color: "var(--green)" }} />
          <span>
            {t.hint} {t.example(f.eur(100, 2), f.eur(example, 2), f.eur(100 + example, 2))}
          </span>
        </div>
        <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.keeps}</div>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10 }}>
        {msg && (
          <span
            role={msg.tone === "err" ? "alert" : "status"}
            style={{ fontSize: 13, fontWeight: 600, color: msg.tone === "ok" ? "var(--ok)" : "var(--crit)", marginRight: "auto" }}
          >
            {msg.text}
          </span>
        )}
        {editable ? (
          <>
            <button
              type="button"
              className="btn2"
              disabled={!changed || saving}
              onClick={() => {
                setText(show(saved));
                setMsg(null);
              }}
              style={{
                ...btn,
                border: "1px solid var(--line)",
                background: "var(--field)",
                color: "var(--text)",
                opacity: changed ? 1 : 0.55,
              }}
            >
              {tc.cancel}
            </button>
            <button
              type="button"
              className="btn1"
              disabled={!changed || saving}
              onClick={save}
              style={{
                ...btn,
                border: 0,
                background: "var(--btn)",
                color: "#FFFFFF",
                cursor: saving ? "progress" : "pointer",
                opacity: !changed || saving ? 0.6 : 1,
              }}
            >
              {tc.saveChanges}
            </button>
          </>
        ) : (
          !canEdit && <span style={{ fontSize: 13, color: "var(--muted)", marginRight: "auto" }}>{t.readOnly}</span>
        )}
      </div>
    </section>
  );
}

const btn: CSSProperties = { height: 44, padding: "0 18px", borderRadius: 12, font: `600 14px ${F.body}`, cursor: "pointer" };
