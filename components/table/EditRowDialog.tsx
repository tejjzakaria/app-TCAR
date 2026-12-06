"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, useState } from "react";
import { Checkbox } from "@/components/Choice";
import { DateField } from "@/components/DateField";
import { Icon, ICONS } from "@/components/Icon";
import { Select } from "@/components/Select";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import type { FieldDef, FieldValue } from "@/lib/tables/types";
import { editText, parseField } from "@/lib/tables/validate";

const NONE = "__none__";

export type EditField = { key: string; def: FieldDef; value: FieldValue };

/** Edit every editable field of a row at once (the ⋯ menu's Edit). Also adds a new row, with submitAll. */
export function EditRowDialog({
  title,
  fields,
  onSave,
  onClose,
  submitAll = false,
  submitLabel,
}: {
  title: string;
  fields: EditField[];
  /** Send every field, changed or not (for adding a row from suggested values). */
  submitAll?: boolean;
  /** The save button's label, e.g. "Add"; default "Save changes". */
  submitLabel?: string;
  /** Resolves to an error (and the field it is about), or null when saved. */
  onSave: (patch: Record<string, FieldValue>) => Promise<{ error: string; field?: string } | null>;
  onClose: () => void;
}) {
  const t = useT("table");
  const tc = useT("common");
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, f.def.kind === "bool" ? f.value === true : editText(f.def, f.value)])),
  );
  const [error, setError] = useState<{ error: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const save = async () => {
    const patch: Record<string, FieldValue> = {};
    for (const f of fields) {
      const parsed = parseField(f.def, draft[f.key], t);
      if (!parsed.ok) return setError({ error: parsed.error, field: f.key });
      const before = f.value ?? null;
      if (submitAll || (parsed.value !== before && !(typeof before === "number" && Number(parsed.value) === before))) patch[f.key] = parsed.value;
    }
    if (!Object.keys(patch).length) return onClose();
    setBusy(true);
    setError(null);
    const err = await onSave(patch);
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };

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
        width: "min(620px, calc(100vw - 32px))",
        maxHeight: "calc(100vh - 48px)",
        margin: "auto",
        padding: 0,
        border: "1px solid var(--glass-line)",
        borderRadius: 24,
        background: "var(--menu)",
        color: "var(--text)",
        boxShadow: "0 40px 90px -30px rgba(6,40,20,.55)",
        font: `400 14px ${F.body}`,
        overflow: "hidden",
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        style={{ display: "flex", flexDirection: "column", maxHeight: "calc(100vh - 50px)" }}
      >
        <div
          style={{ display: "flex", alignItems: "center", gap: 12, padding: "18px 24px 14px", borderBottom: "1px solid var(--row-line)" }}
        >
          <h2 id={titleId} style={{ flex: 1, margin: 0, font: `700 19px ${F.display}`, letterSpacing: "-.015em" }}>
            {title}
          </h2>
          <button
            type="button"
            aria-label={tc.close}
            onClick={onClose}
            disabled={busy}
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              border: 0,
              background: "var(--chip)",
              color: "var(--text2)",
              cursor: "pointer",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Icon d={ICONS.close} size={16} />
          </button>
        </div>

        <div
          className="pair"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding: "18px 24px",
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: "14px 16px",
          }}
        >
          {fields.map((f) => {
            const wide = f.def.kind === "textarea";
            const bad = error?.field === f.key;
            const v = draft[f.key];
            return (
              <div key={f.key} style={{ gridColumn: wide ? "1 / -1" : undefined, display: "flex", flexDirection: "column", gap: 6 }}>
                {f.def.kind !== "bool" && (
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: bad ? "var(--crit)" : "var(--text2)" }}>
                    {f.def.label}
                    {f.def.required ? "" : <span style={{ fontWeight: 400, color: "var(--faint)" }}> · {tc.optional}</span>}
                  </span>
                )}
                <div style={bad ? { borderRadius: 13, boxShadow: "0 0 0 2px var(--crit)" } : undefined}>
                  {f.def.kind === "select" ? (
                    <Select
                      ariaLabel={f.def.label}
                      height={42}
                      value={v === "" ? NONE : String(v)}
                      options={[
                        ...(f.def.required ? [] : [{ value: NONE, label: "—" }]),
                        ...(f.def.options ?? []).map((o) => ({ value: o, label: o })),
                      ]}
                      onChange={(x) => setDraft((d) => ({ ...d, [f.key]: x === NONE ? "" : x }))}
                      disabled={busy}
                    />
                  ) : f.def.kind === "date" ? (
                    <DateField
                      ariaLabel={f.def.label}
                      value={String(v)}
                      onChange={(x) => setDraft((d) => ({ ...d, [f.key]: x }))}
                      disabled={busy}
                    />
                  ) : f.def.kind === "bool" ? (
                    <div style={{ paddingTop: 22 }}>
                      <Checkbox
                        label={f.def.label}
                        checked={v === true}
                        onChange={(x) => setDraft((d) => ({ ...d, [f.key]: x }))}
                        disabled={busy}
                      />
                    </div>
                  ) : f.def.kind === "textarea" ? (
                    <textarea
                      className="fld"
                      aria-label={f.def.label}
                      rows={3}
                      value={String(v)}
                      disabled={busy}
                      onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                      style={{ height: "auto", padding: "10px 12px", resize: "vertical", lineHeight: 1.45 }}
                    />
                  ) : (
                    <input
                      className="fld"
                      aria-label={f.def.label}
                      inputMode={f.def.kind === "number" || f.def.kind === "money" ? "decimal" : undefined}
                      value={String(v)}
                      disabled={busy}
                      onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                      style={{ height: 42 }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 24px 18px", borderTop: "1px solid var(--row-line)" }}>
          <span role={error ? "alert" : undefined} style={{ flex: 1, fontSize: 13, color: "var(--crit)" }}>
            {error?.error}
          </span>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            style={{
              height: 40,
              padding: "0 16px",
              borderRadius: 12,
              border: "1px solid var(--line)",
              background: "var(--field)",
              color: "var(--text)",
              font: `600 14px ${F.body}`,
              cursor: "pointer",
            }}
          >
            {tc.cancel}
          </button>
          <button
            type="submit"
            disabled={busy}
            style={{
              height: 40,
              padding: "0 18px",
              borderRadius: 12,
              border: 0,
              background: "var(--btn)",
              color: "#fff",
              font: `600 14px ${F.body}`,
              cursor: "pointer",
              opacity: busy ? 0.6 : 1,
            }}
          >
            {busy ? tc.saving : (submitLabel ?? tc.saveChanges)}
          </button>
        </div>
      </form>
    </dialog>
  );
}
