"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, useState } from "react";
import { Select } from "@/components/Select";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import type { FieldDef, FieldValue } from "@/lib/tables/types";
import { editText, parseField } from "@/lib/tables/validate";
import { FieldInput } from "./EditRowDialog";

export type BulkField = { key: string; def: FieldDef };

/**
 * Gives one field the same value on every selected row: pick the field, then
 * the value. The editors are the Edit dialog's own.
 */
export function BulkSetDialog({
  title,
  fields,
  count,
  onSave,
  onClose,
}: {
  title: string;
  fields: BulkField[];
  /** How many rows change, for "Apply to 12". */
  count: number;
  /** Resolves to an error, or null when saved. */
  onSave: (field: string, value: FieldValue) => Promise<string | null>;
  onClose: () => void;
}) {
  const t = useT("table");
  const tc = useT("common");
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [key, setKey] = useState(fields[0]?.key ?? "");
  const field = fields.find((f) => f.key === key) ?? fields[0];
  const blank = (def: FieldDef) =>
    def.kind === "bool" ? false : def.kind === "select" && def.required ? (def.options?.[0] ?? "") : editText(def, null);
  const [draft, setDraft] = useState<string | boolean>(() => (field ? blank(field.def) : ""));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const save = async () => {
    if (!field) return;
    const parsed = parseField(field.def, draft, t);
    if (!parsed.ok) return setError(parsed.error);
    setBusy(true);
    setError(null);
    const err = await onSave(field.key, parsed.value);
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };

  const btn = { height: 40, padding: "0 16px", borderRadius: 12, font: `600 14px ${F.body}`, cursor: "pointer" } as const;

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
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
          void save();
        }}
        style={{ display: "grid", gap: 16, padding: "22px 24px 20px" }}
      >
        <div>
          <h2 id={titleId} style={{ margin: "0 0 6px", font: `700 19px ${F.display}`, letterSpacing: "-.015em" }}>
            {title}
          </h2>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--muted)" }}>{t.bulk.setIntro}</p>
        </div>
        <label style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text2)" }}>{t.bulk.field}</span>
          <Select
            ariaLabel={t.bulk.field}
            height={42}
            value={key}
            disabled={busy}
            options={fields.map((f) => ({ value: f.key, label: f.def.label }))}
            onChange={(k) => {
              const next = fields.find((f) => f.key === k);
              setKey(k);
              setError(null);
              if (next) setDraft(blank(next.def));
            }}
          />
        </label>
        {field && (
          <div style={{ display: "grid", gap: 6 }}>
            {field.def.kind !== "bool" && (
              <span style={{ fontSize: 12.5, fontWeight: 600, color: error ? "var(--crit)" : "var(--text2)" }}>
                {t.bulk.value}
                {field.def.required ? "" : <span style={{ fontWeight: 400, color: "var(--faint)" }}> · {tc.optional}</span>}
              </span>
            )}
            <div style={error ? { borderRadius: 13, boxShadow: "0 0 0 2px var(--crit)" } : undefined}>
              <FieldInput key={field.key} def={field.def} value={draft} disabled={busy} onChange={setDraft} />
            </div>
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span role={error ? "alert" : undefined} style={{ flex: 1, fontSize: 13, color: "var(--crit)" }}>
            {error}
          </span>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            style={{ ...btn, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)" }}
          >
            {tc.cancel}
          </button>
          <button
            type="submit"
            disabled={busy || !field}
            style={{ ...btn, border: 0, background: "var(--btn)", color: "#fff", opacity: busy ? 0.6 : 1 }}
          >
            {busy ? tc.saving : t.bulk.apply(count)}
          </button>
        </div>
      </form>
    </dialog>
  );
}
