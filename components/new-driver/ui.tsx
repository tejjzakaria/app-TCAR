"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { CSSProperties, ReactNode } from "react";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";

/** Shared pieces of the New driver dialog's steps. */

/** A labelled field. `fromDoc` marks a value read from a document; `error` shows under it. */
export function Field({
  label,
  span = 1,
  fromDoc,
  error,
  hint,
  children,
  as = "label",
}: {
  label: string;
  span?: number;
  fromDoc?: boolean;
  error?: string | null;
  hint?: ReactNode;
  children: ReactNode;
  /** "div" for groups of buttons, which a <label> would steal clicks from. */
  as?: "label" | "div";
}) {
  const Tag = as;
  return (
    <Tag style={{ display: "flex", flexDirection: "column", gap: 6, gridColumn: `span ${span}`, minWidth: 0 }}>
      <span
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 12,
          fontWeight: 600,
          color: "var(--text2)",
          minHeight: 18,
          whiteSpace: "nowrap",
        }}
      >
        {label}
        {fromDoc && <DocBadge short={span <= 1} />}
      </span>
      <span
        style={{
          display: "block",
          borderRadius: 12,
          // Groups of chips or a checkbox carry the badge only; a ring around them would look like a field.
          boxShadow: error && as === "label" ? "0 0 0 2px var(--crit)" : fromDoc && as === "label" ? "0 0 0 2px var(--route)" : undefined,
        }}
      >
        {children}
      </span>
      {error ? (
        <span role="alert" style={{ fontSize: 12, color: "var(--crit)" }}>
          {error}
        </span>
      ) : hint ? (
        <span style={{ fontSize: 12, color: "var(--muted)" }}>{hint}</span>
      ) : null}
    </Tag>
  );
}

export function DocBadge({ short }: { short?: boolean }) {
  const t = useT("newDriver");
  return (
    <span
      title={t.fromDocTitle}
      style={{ fontSize: 10, fontWeight: 600, padding: "1px 7px", borderRadius: 99, background: "var(--tint)", color: "var(--green)" }}
    >
      {short ? t.fromDocShort : t.fromDoc}
    </span>
  );
}

export function TextInput({
  value,
  onChange,
  type = "text",
  placeholder,
  disabled,
  autoComplete = "off",
  inputMode,
  mono,
}: {
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  disabled?: boolean;
  autoComplete?: string;
  inputMode?: "text" | "numeric" | "decimal" | "tel" | "email";
  mono?: boolean;
}) {
  return (
    <input
      className="fld"
      type={type}
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      autoComplete={autoComplete}
      inputMode={inputMode}
      onChange={(e) => onChange(e.target.value)}
      style={{ height: 42, ...(mono ? { fontFamily: F.mono, fontSize: 13, letterSpacing: ".02em" } : null) }}
    />
  );
}

/** A grid of fields, six columns wide. */
export function Grid({ children }: { children: ReactNode }) {
  return (
    <div className="fgrid" style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: "14px 14px" }}>
      {children}
    </div>
  );
}

export function Section({ title, note, children, action }: { title: string; note?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 10 }}>
        <div style={{ flex: 1 }}>
          <div style={{ font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--faint)" }}>{title}</div>
          {note && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 3 }}>{note}</div>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Notice({ tone, children }: { tone: "warn" | "ok" | "crit" | "info"; children: ReactNode }) {
  const c = tone === "info" ? { bg: "var(--chip)", fg: "var(--text2)" } : { bg: `var(--${tone}-bg)`, fg: `var(--${tone})` };
  return (
    <div
      role={tone === "crit" || tone === "warn" ? "alert" : undefined}
      style={{ fontSize: 13, padding: "10px 12px", borderRadius: 12, background: c.bg, color: c.fg }}
    >
      {children}
    </div>
  );
}

export const secondaryBtn: CSSProperties = {
  height: 40,
  padding: "0 16px",
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  font: `600 14px ${F.body}`,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
};
export const primaryBtn: CSSProperties = {
  height: 40,
  padding: "0 18px",
  borderRadius: 12,
  border: 0,
  background: "var(--btn)",
  color: "#FFFFFF",
  font: `600 14px ${F.body}`,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
};
export const ghostBtn: CSSProperties = {
  height: 34,
  padding: "0 10px",
  borderRadius: 10,
  border: 0,
  background: "transparent",
  color: "var(--green)",
  font: `600 13px ${F.body}`,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
};
export const spinner: CSSProperties = {
  width: 14,
  height: 14,
  borderRadius: "50%",
  border: "2px solid var(--line)",
  borderTopColor: "var(--green)",
  display: "inline-block",
  animation: "spin .8s linear infinite",
  flex: "none",
};
export const card: CSSProperties = {
  border: "1px solid var(--line)",
  borderRadius: 16,
  padding: 14,
  background: "var(--head)",
};
