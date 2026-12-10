"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, type Ref } from "react";
import { F } from "@/lib/fonts";
import s from "./code-input.module.css";

export const CODE_LENGTH = 6;

type Props = {
  id: string;
  value: string;
  /** Called with the digits only, at most six. */
  onChange: (digits: string) => void;
  /** Called once the sixth digit is in. */
  onComplete?: (digits: string) => void;
  invalid?: boolean;
  /** Bump to shake the boxes (a wrong code). */
  shake?: number;
  busy?: boolean;
  autoFocus?: boolean;
  describedBy?: string;
  ref?: Ref<HTMLInputElement>;
};

/**
 * A 6-digit one-time-code field drawn as six boxes. It is one real input laid
 * over the boxes, so typing moves to the next box, backspace to the previous
 * one, pasting "123 456" fills all six, and phones offer the numeric keypad and
 * the "fill in code" suggestion.
 */
export function CodeInput({ id, value, onChange, onComplete, invalid, shake = 0, busy, autoFocus, describedBy, ref }: Props) {
  const [focused, setFocused] = useState(false);
  const digits = value.replace(/\D/g, "").slice(0, CODE_LENGTH);
  const activeAt = Math.min(digits.length, CODE_LENGTH - 1);

  // The caret always sits after the last digit, so every edit is "add" or "remove".
  const caretToEnd = (el: HTMLInputElement) => {
    const end = el.value.length;
    if (el.selectionStart !== end || el.selectionEnd !== end) el.setSelectionRange(end, end);
  };

  const box = (i: number) => {
    const d = digits[i];
    const cls = [s.box, d ? s.filled : "", focused && !busy && i === activeAt ? s.active : ""].join(" ");
    return (
      <div key={i} className={cls}>
        {d && (
          <span key={d} className={s.digit}>
            {d}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className={[s.wrap, invalid ? s.error : "", busy ? s.busy : ""].join(" ")} style={{ fontFamily: F.mono }}>
      <div key={shake} className={[s.boxes, shake ? s.shake : ""].join(" ")} aria-hidden="true">
        <div className={s.group}>{[0, 1, 2].map(box)}</div>
        <span className={s.dash} />
        <div className={s.group}>{[3, 4, 5].map(box)}</div>
      </div>
      <input
        ref={ref}
        id={id}
        name="code"
        value={digits}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
          onChange(next);
          if (next.length === CODE_LENGTH && next !== digits) onComplete?.(next);
        }}
        onFocus={(e) => {
          setFocused(true);
          caretToEnd(e.currentTarget);
        }}
        onBlur={() => setFocused(false)}
        onSelect={(e) => caretToEnd(e.currentTarget)}
        readOnly={busy}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="one-time-code"
        autoCorrect="off"
        spellCheck={false}
        autoFocus={autoFocus}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={s.input}
      />
    </div>
  );
}
