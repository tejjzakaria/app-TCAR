"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { formatIban, isIban } from "@/lib/validate";
import { changeIban } from "../actions";

/** Sets or replaces a driver's IBAN. The current number is never shown here. */
export function IbanDialog({ driverId, onClose }: { driverId: string; onClose: () => void }) {
  const t = useT("driver").private;
  const tc = useT("common");
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const hintId = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const save = () => {
    if (!isIban(value)) return setError(t.ibanBad);
    setError(null);
    startTransition(async () => {
      const r = await changeIban(driverId, value).catch(() => ({ ok: false as const, error: t.ibanFailed }));
      if (!r.ok) return setError(r.error);
      toast({ text: t.ibanSaved });
      onClose();
    });
  };

  const button = {
    height: 40,
    padding: "0 16px",
    borderRadius: 12,
    font: `600 14px ${F.body}`,
    cursor: "pointer",
  } as const;

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onClose();
      }}
      style={{
        width: "min(460px, calc(100vw - 32px))",
        margin: "auto",
        padding: 0,
        border: "1px solid var(--glass-line)",
        borderRadius: 24,
        background: "var(--menu)",
        color: "var(--text)",
        boxShadow: "0 40px 90px -30px rgba(6,40,20,.55)",
        font: `400 14px ${F.body}`,
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 14 }}
      >
        <h2 id={titleId} style={{ margin: 0, font: `700 19px ${F.display}`, letterSpacing: "-.015em" }}>
          {t.ibanTitle}
        </h2>
        <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: error ? "var(--crit)" : "var(--text2)" }}>{t.ibanLabel}</span>
          <input
            className="fld"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            aria-describedby={hintId}
            aria-invalid={!!error}
            placeholder="NL00 BANK 0000 0000 00"
            value={value}
            disabled={pending}
            onChange={(e) => {
              setValue(formatIban(e.target.value).slice(0, 42));
              setError(null);
            }}
            style={{ height: 42, font: `500 15px ${F.mono}`, boxShadow: error ? "0 0 0 2px var(--crit)" : undefined }}
          />
        </label>
        <p id={hintId} style={{ margin: 0, fontSize: 12.5, color: "var(--muted)" }}>
          {t.ibanHint}
        </p>
        {error && (
          <p role="alert" style={{ margin: 0, fontSize: 13, color: "var(--crit)" }}>
            {error}
          </p>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            style={{ ...button, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)" }}
          >
            {tc.cancel}
          </button>
          <button
            type="submit"
            disabled={pending || !value}
            style={{ ...button, border: 0, background: "var(--btn)", color: "#fff", opacity: pending || !value ? 0.6 : 1 }}
          >
            {pending ? tc.saving : tc.save}
          </button>
        </div>
      </form>
    </dialog>
  );
}
