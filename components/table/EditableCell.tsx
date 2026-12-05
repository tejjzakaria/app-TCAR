"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { DateField } from "@/components/DateField";
import { Select } from "@/components/Select";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { lowerLabel } from "@/lib/tables/registry";
import type { FieldDef, FieldValue } from "@/lib/tables/types";
import { editText } from "@/lib/tables/validate";

/** No value: what an emptied select stores. */
const NONE = "__none__";

/**
 * A table cell that turns into its editor on double-click: a text or number
 * field, the custom Select, or the custom calendar. Enter or clicking away
 * saves, Escape cancels. A yes/no cell flips on double-click.
 */
export function EditableCell({
  def,
  value,
  display,
  editing,
  canEdit,
  onStart,
  onCancel,
  onSave,
  align,
}: {
  def: FieldDef;
  value: FieldValue;
  display: ReactNode;
  editing: boolean;
  canEdit: boolean;
  onStart: () => void;
  onCancel: () => void;
  /** Resolves to an error to show, or null when saved. */
  onSave: (raw: FieldValue | string) => Promise<string | null>;
  align?: "left" | "right" | "center";
}) {
  const t = useT("table");
  if (!canEdit) return <>{display}</>;
  if (!editing) {
    return (
      <div
        className="ec"
        data-kind={def.kind}
        title={t.doubleClickToEdit(lowerLabel(def.label))}
        onDoubleClick={(e) => {
          e.preventDefault();
          window.getSelection()?.removeAllRanges();
          if (def.kind === "bool") void onSave(!value);
          else onStart();
        }}
        style={{ textAlign: align }}
      >
        {display}
      </div>
    );
  }
  return <Editor def={def} value={value} onCancel={onCancel} onSave={onSave} align={align} />;
}

function Editor({
  def,
  value,
  onCancel,
  onSave,
  align,
}: {
  def: FieldDef;
  value: FieldValue;
  onCancel: () => void;
  onSave: (raw: FieldValue | string) => Promise<string | null>;
  align?: "left" | "right" | "center";
}) {
  const [draft, setDraft] = useState(editText(def, value));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const done = useRef(false);

  const save = async (raw: FieldValue | string) => {
    if (busy || done.current) return;
    setBusy(true);
    setError(null);
    const err = await onSave(raw);
    setBusy(false);
    if (err) setError(err);
    else done.current = true;
  };
  const cancel = () => {
    done.current = true;
    onCancel();
  };

  // Lists and calendars sit outside the cell: a click elsewhere cancels them.
  const picker = def.kind === "select" || def.kind === "date";
  const latest = useRef({ cancel, save, draft });
  useEffect(() => {
    latest.current = { cancel, save, draft };
  });
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element;
      if (wrapRef.current?.contains(t) || t.closest?.(".menu")) return;
      if (picker) latest.current.cancel();
      else void latest.current.save(latest.current.draft);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [picker]);

  const input = { height: 34, fontSize: 13.5, padding: "0 10px", textAlign: align } as const;

  return (
    <div
      ref={wrapRef}
      className="ec-edit"
      // Capture: the calendar and list close themselves on Escape; one press leaves the cell.
      onKeyDownCapture={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          cancel();
        }
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      style={{ position: "relative", minWidth: def.kind === "date" ? 170 : def.kind === "select" ? 150 : 90, opacity: busy ? 0.6 : 1 }}
    >
      {def.kind === "select" ? (
        <Select
          ariaLabel={def.label}
          autoOpen
          height={34}
          value={value === null ? NONE : String(value)}
          options={[...(def.required ? [] : [{ value: NONE, label: "—" }]), ...(def.options ?? []).map((o) => ({ value: o, label: o }))]}
          onChange={(v) => void save(v === NONE ? null : v)}
          disabled={busy}
        />
      ) : def.kind === "date" ? (
        <DateField
          ariaLabel={def.label}
          autoOpen
          height={34}
          value={typeof value === "string" ? value : ""}
          onChange={(v) => void save(v)}
          disabled={busy}
        />
      ) : def.kind === "textarea" ? (
        <textarea
          className="fld"
          autoFocus
          aria-label={def.label}
          value={draft}
          disabled={busy}
          rows={3}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void save(draft);
            }
          }}
          style={{ ...input, height: "auto", padding: "8px 10px", minWidth: 220, resize: "vertical", lineHeight: 1.4 }}
        />
      ) : (
        <input
          className="fld"
          autoFocus
          aria-label={def.label}
          inputMode={def.kind === "number" || def.kind === "money" ? "decimal" : undefined}
          value={draft}
          disabled={busy}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void save(draft);
            }
          }}
          style={{ ...input, fontVariantNumeric: def.kind === "number" || def.kind === "money" ? "tabular-nums" : undefined }}
        />
      )}
      {error && (
        <span
          role="alert"
          style={{
            position: "absolute",
            left: 0,
            top: "calc(100% + 4px)",
            zIndex: 3,
            width: "max-content",
            maxWidth: 280,
            padding: "6px 10px",
            borderRadius: 9,
            background: "var(--crit)",
            color: "#fff",
            font: `500 12px ${F.body}`,
            boxShadow: "0 10px 24px -12px rgba(0,0,0,.5)",
          }}
        >
          {error}
        </span>
      )}
    </div>
  );
}
