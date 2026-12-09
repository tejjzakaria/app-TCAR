"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition, type CSSProperties } from "react";
import { VanCheckRulesEditor } from "@/components/VanCheckRulesEditor";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { DEFAULT_VAN_CHECK_RULES, VAN_CHECK_ITEMS, vanCheckRulesJson, type VanCheckRules } from "@/lib/van-check-rule";
import { saveVanCheckRules } from "./actions";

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

const same = (a: VanCheckRules, b: VanCheckRules) => JSON.stringify(vanCheckRulesJson(a, true)) === JSON.stringify(vanCheckRulesJson(b, true));
const complete = (r: Partial<VanCheckRules>): r is VanCheckRules => VAN_CHECK_ITEMS.every((i) => r[i] !== undefined);

/**
 * Settings → Van check: when the driver app asks for each step of the van
 * check (the QR scan, each of the six photos, the damage question). A driver
 * can have their own rules (driver page).
 */
export function VanCheckSection({ rules, canEdit }: { rules: VanCheckRules | null; canEdit: boolean }) {
  const t = useT("settings").vanCheck;
  const tc = useT("common");
  const ready = rules !== null;
  const [saved, setSaved] = useState<VanCheckRules>(rules ?? DEFAULT_VAN_CHECK_RULES);
  const [form, setForm] = useState<VanCheckRules>(rules ?? DEFAULT_VAN_CHECK_RULES);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [saving, startSaving] = useTransition();
  // The editor remounts on Cancel, so its "same rule for all six" follows the saved rules.
  const [round, setRound] = useState(0);
  const valid = vanCheckRulesJson(form, true) !== null;
  const changed = !valid || !same(form, saved);
  const editable = canEdit && ready;

  const save = () => {
    if (!valid) return setMsg({ tone: "err", text: t.invalid });
    const values = form;
    setMsg(null);
    startSaving(async () => {
      const res = await saveVanCheckRules(values).catch(() => ({ ok: false as const, error: t.save("offline") }));
      if (res.ok) {
        setSaved(values);
        setMsg({ tone: "ok", text: t.saved });
      } else {
        setMsg({ tone: "err", text: res.error });
      }
    });
  };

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

      <VanCheckRulesEditor
        key={round}
        idPrefix="company-van-check"
        value={form}
        disabled={!editable}
        onChange={(next) => {
          setMsg(null);
          if (complete(next)) setForm(next);
        }}
      />

      <div style={{ ...note, borderTop: "1px solid var(--row-line)" }}>
        <span>{t.always}</span>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10 }}>
        {msg && (
          <span role={msg.tone === "err" ? "alert" : "status"} style={{ fontSize: 13, fontWeight: 600, color: msg.tone === "ok" ? "var(--ok)" : "var(--crit)", marginRight: "auto" }}>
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
                setForm(saved);
                setRound((n) => n + 1);
                setMsg(null);
              }}
              style={{ ...btn, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)", opacity: changed ? 1 : 0.55 }}
            >
              {tc.cancel}
            </button>
            <button
              type="button"
              className="btn1"
              disabled={!changed || saving}
              onClick={save}
              style={{ ...btn, border: 0, background: "var(--btn)", color: "#FFFFFF", cursor: saving ? "progress" : "pointer", opacity: !changed || saving ? 0.6 : 1 }}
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
