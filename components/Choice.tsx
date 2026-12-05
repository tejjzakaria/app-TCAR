"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { F } from "@/lib/fonts";

/**
 * Checkboxes, chip toggles and radio groups drawn in the app's own style
 * instead of the browser's. Each one is a button with the matching ARIA role,
 * so it works with the keyboard (Space, arrows) and screen readers.
 */

type CheckboxProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  /** A second, quieter line under the label. */
  hint?: ReactNode;
  disabled?: boolean;
};

export function Checkbox({ checked, onChange, label, hint, disabled }: CheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="chk"
      style={{
        display: "inline-flex",
        alignItems: hint ? "flex-start" : "center",
        gap: 10,
        padding: 0,
        border: 0,
        background: "none",
        color: "var(--text)",
        font: `400 14px ${F.body}`,
        textAlign: "left",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <span
        aria-hidden="true"
        className="chk-box"
        data-on={checked || undefined}
        style={{
          width: 20,
          height: 20,
          flex: "none",
          marginTop: hint ? 1 : 0,
          borderRadius: 6,
          display: "grid",
          placeItems: "center",
          border: `1.5px solid ${checked ? "var(--green)" : "var(--line-strong)"}`,
          background: checked ? "var(--green)" : "var(--field)",
          color: "#fff",
        }}
      >
        {checked && <Icon d={ICONS.check} size={13} strokeWidth={3} />}
      </span>
      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span>{label}</span>
        {hint && <span style={{ fontSize: 12, color: "var(--muted)" }}>{hint}</span>}
      </span>
    </button>
  );
}

export type ChoiceOption = { value: string; label: string; hint?: string };

/** Several choices that can each be on or off, as pill-shaped chips (licence categories, weekdays). */
export function CheckChips({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  /** Accessible name of the group. */
  label: string;
  options: ChoiceOption[];
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
}) {
  const on = new Set(value);
  const toggle = (v: string) => {
    const next = on.has(v) ? value.filter((x) => x !== v) : [...value, v];
    // Keep the order of the options, not the order of clicking.
    onChange(options.map((o) => o.value).filter((x) => next.includes(x)));
  };
  return (
    <div role="group" aria-label={label} style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {options.map((o) => {
        const isOn = on.has(o.value);
        return (
          <button
            key={o.value}
            type="button"
            role="checkbox"
            aria-checked={isOn}
            title={o.hint}
            disabled={disabled}
            onClick={() => toggle(o.value)}
            className="chip-t"
            style={{
              height: 34,
              minWidth: 44,
              padding: "0 12px",
              borderRadius: 99,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 5,
              border: `1px solid ${isOn ? "var(--green)" : "var(--line)"}`,
              background: isOn ? "var(--tint)" : "var(--field)",
              color: isOn ? "var(--green)" : "var(--text2)",
              font: `${isOn ? 600 : 500} 13px ${F.body}`,
              cursor: disabled ? "default" : "pointer",
              opacity: disabled ? 0.55 : 1,
            }}
          >
            {isOn && <Icon d={ICONS.check} size={12} strokeWidth={3} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * One choice out of a few, as a segmented control (WAI-ARIA radio group):
 * arrow keys move and select, Tab leaves the group.
 */
export function Segmented({
  label,
  options,
  value,
  onChange,
  disabled,
  height = 42,
}: {
  label: string;
  options: ChoiceOption[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  height?: number;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = options.findIndex((o) => o.value === value);
  const focusable = idx >= 0 ? idx : 0;

  const onKey = (e: KeyboardEvent, i: number) => {
    const n = options.length;
    const to =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? (i + 1) % n
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? (i - 1 + n) % n
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? n - 1
              : -1;
    if (to < 0) return;
    e.preventDefault();
    onChange(options[to].value);
    refs.current[to]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      style={{
        display: "flex",
        gap: 3,
        padding: 3,
        height,
        borderRadius: 12,
        background: "var(--chip)",
        border: "1px solid var(--line)",
        opacity: disabled ? 0.55 : 1,
      }}
    >
      {options.map((o, i) => {
        const on = i === idx;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={i === focusable ? 0 : -1}
            title={o.hint}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
            className="seg"
            style={{
              flex: 1,
              minWidth: 0,
              padding: "0 10px",
              borderRadius: 9,
              border: 0,
              background: on ? "var(--sel)" : "transparent",
              boxShadow: on ? "0 1px 2px rgba(6,40,20,.12), 0 0 0 1px var(--line)" : "none",
              color: on ? "var(--text)" : "var(--muted)",
              font: `${on ? 600 : 500} 13px ${F.body}`,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              cursor: disabled ? "default" : "pointer",
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
