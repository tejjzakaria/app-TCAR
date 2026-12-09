"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition, type CSSProperties } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { describeVanCheckRule, VanCheckRuleEditor } from "@/components/VanCheckRuleEditor";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { DEFAULT_VAN_CHECK_RULE, sameVanCheckRule, vanCheckRuleJson, type VanCheckRule } from "@/lib/van-check-rule";
import { saveVanCheckRule } from "./actions";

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

/**
 * Settings → Van check: when the driver app asks for the six van photos. The
 * QR scan is on every shift. A driver can have their own rule (driver page).
 */
export function VanCheckSection({ rule, canEdit }: { rule: VanCheckRule | null; canEdit: boolean }) {
  const t = useT("settings").vanCheck;
  const tc = useT("common");
  const ready = rule !== null;
  const [saved, setSaved] = useState<VanCheckRule>(rule ?? DEFAULT_VAN_CHECK_RULE);
  const [form, setForm] = useState<VanCheckRule>(rule ?? DEFAULT_VAN_CHECK_RULE);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [saving, startSaving] = useTransition();
  const valid = vanCheckRuleJson(form) !== null;
  const changed = !valid || !sameVanCheckRule(form, saved);
  const editable = canEdit && ready;

  const save = () => {
    if (!valid) return setMsg({ tone: "err", text: t.invalid });
    const values = form;
    setMsg(null);
    startSaving(async () => {
      const res = await saveVanCheckRule(values).catch(() => ({ ok: false as const, error: t.save("offline") }));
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

      <div style={note}>
        <Icon d={ICONS.qr} size={16} style={{ flex: "none", marginTop: 1, color: "var(--green)" }} />
        <span>{t.qrNote}</span>
      </div>

      <VanCheckRuleEditor idPrefix="company-van-check" value={form} disabled={!editable} onChange={(next) => (setMsg(null), setForm(next))} />

      <div style={{ borderTop: "1px solid var(--row-line)", paddingTop: 14, display: "flex", flexDirection: "column", gap: 4 }}>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{valid ? describeVanCheckRule(form, t) : t.invalid}</span>
        <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.always}</span>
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
