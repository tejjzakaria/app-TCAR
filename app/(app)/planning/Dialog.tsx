"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";

/**
 * The planning dialogs' frame: a modal <dialog> (focus stays inside, Escape
 * closes) with a title, a scrolling body and a footer of buttons. The body is a
 * form, so Enter submits.
 */
export function PlanDialog({
  title,
  subtitle,
  width = 560,
  busy,
  error,
  onClose,
  onSubmit,
  footer,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  width?: number;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit?: () => void;
  /** Buttons, left to right; the error shows before them. */
  footer: ReactNode;
  children: ReactNode;
}) {
  const tc = useT("common");
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy) onSubmit?.();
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
        width: `min(${width}px, calc(100vw - 32px))`,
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
      <form noValidate onSubmit={submit} style={{ display: "flex", flexDirection: "column", maxHeight: "calc(100vh - 50px)" }}>
        <div
          style={{ display: "flex", alignItems: "center", gap: 12, padding: "18px 24px 14px", borderBottom: "1px solid var(--row-line)" }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id={titleId} style={{ margin: 0, font: `700 19px ${F.display}`, letterSpacing: "-.015em" }}>
              {title}
            </h2>
            {subtitle && <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{subtitle}</div>}
          </div>
          <button type="button" aria-label={tc.close} onClick={onClose} disabled={busy} style={closeBtn}>
            <Icon d={ICONS.close} size={16} />
          </button>
        </div>
        <div
          style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "16px 24px 20px", display: "flex", flexDirection: "column", gap: 14 }}
        >
          {children}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "14px 24px 18px",
            borderTop: "1px solid var(--row-line)",
            flexWrap: "wrap",
          }}
        >
          {error ? (
            <span role="alert" style={{ fontSize: 13, fontWeight: 600, color: "var(--crit)", marginRight: "auto", flex: "1 1 200px" }}>
              {error}
            </span>
          ) : (
            <span style={{ flex: 1 }} />
          )}
          {footer}
        </div>
      </form>
    </dialog>
  );
}

const closeBtn: CSSProperties = {
  width: 34,
  height: 34,
  borderRadius: 10,
  border: 0,
  background: "var(--chip)",
  color: "var(--text2)",
  cursor: "pointer",
  display: "grid",
  placeItems: "center",
};

export const btn2: CSSProperties = {
  height: 42,
  padding: "0 18px",
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  font: `600 14px ${F.body}`,
  color: "var(--text)",
  cursor: "pointer",
};

export const btn1: CSSProperties = {
  height: 42,
  padding: "0 18px",
  borderRadius: 12,
  border: 0,
  background: "var(--btn)",
  font: `600 14px ${F.body}`,
  color: "#FFFFFF",
  cursor: "pointer",
};

export const btnDanger: CSSProperties = {
  ...btn2,
  color: "var(--crit)",
};

export const label: CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 600 };

/** A list of warnings, as shown in the dialogs. */
export function WarningList({ items }: { items: { text: string; serious: boolean }[] }) {
  if (items.length === 0) return null;
  return (
    <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
      {items.map((w) => (
        <li
          key={w.text}
          style={{
            display: "flex",
            gap: 8,
            alignItems: "flex-start",
            padding: "8px 12px",
            borderRadius: 12,
            fontSize: 13,
            lineHeight: 1.4,
            background: w.serious ? "var(--warn-bg)" : "var(--chip)",
            color: w.serious ? "var(--warn)" : "var(--text2)",
            border: `1px solid ${w.serious ? "var(--warn-line)" : "transparent"}`,
          }}
        >
          <span aria-hidden="true" style={{ fontWeight: 700 }}>
            {w.serious ? "!" : "i"}
          </span>
          {w.text}
        </li>
      ))}
    </ul>
  );
}
