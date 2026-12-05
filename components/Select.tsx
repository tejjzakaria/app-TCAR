"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Icon, ICONS } from "@/components/Icon";
import { floatingHost, liftAboveDialog, placeBelow, popoverReset, type FloatPos } from "@/components/floating";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";

export type SelectOption = {
  value: string;
  label: string;
  /** Options with the same group are listed under one heading, in order. */
  group?: string;
};

type Props = {
  options: SelectOption[];
  /** Controlled value. Leave out (with defaultValue) for an uncontrolled select. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /**
   * "field": a form field like `.fld`.
   * "pill": a toolbar filter with its label inside, e.g. "Partner  All partners ▾".
   */
  variant?: "field" | "pill";
  /** Visible label inside a pill, e.g. "Partner". */
  label?: string;
  /** Accessible name when there is no visible label. */
  ariaLabel?: string;
  /** Shown when no option matches the value. */
  placeholder?: string;
  height?: number;
  width?: number | string;
  disabled?: boolean;
  style?: CSSProperties;
  /** Opens the list as soon as it appears, with focus on it (editing a table cell). */
  autoOpen?: boolean;
};

const MENU_GAP = 6;
const MENU_MAX_H = 300;

/**
 * A select drawn in the app's own style instead of the browser's: a combobox
 * trigger and a listbox popup (WAI-ARIA "select-only combobox"). The list opens
 * in a portal, so cards and tables with overflow:hidden never clip it.
 */
export function Select({
  options,
  value,
  defaultValue,
  onChange,
  variant = "field",
  label,
  ariaLabel,
  placeholder,
  height,
  width,
  disabled,
  style,
  autoOpen,
}: Props) {
  const t = useT("ui");
  const [inner, setInner] = useState(defaultValue ?? options[0]?.value ?? "");
  const current = value ?? inner;
  const selectedIdx = options.findIndex((o) => o.value === current);
  const selected = selectedIdx >= 0 ? options[selectedIdx] : null;
  /** What the trigger shows: an option with an empty value counts as "nothing chosen". */
  const shown = selected && selected.value !== "" ? selected : null;

  const [open, setOpen] = useState(!!autoOpen);
  const [active, setActive] = useState(autoOpen ? Math.max(0, selectedIdx) : -1);
  const [pos, setPos] = useState<FloatPos | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const id = useId();
  const listId = `${id}-list`;
  const labelId = `${id}-label`;
  const optId = (i: number) => `${id}-opt-${i}`;

  const choose = useCallback(
    (i: number) => {
      const o = options[i];
      if (!o) return;
      if (value === undefined) setInner(o.value);
      if (o.value !== current) onChange?.(o.value);
      setOpen(false);
      triggerRef.current?.focus();
    },
    [options, value, current, onChange],
  );

  const openMenu = (at?: number) => {
    if (disabled) return;
    setActive(at ?? (selectedIdx >= 0 ? selectedIdx : 0));
    setOpen(true);
  };

  // Place the menu under the trigger, or above it when there is no room below.
  const place = useCallback(() => {
    const t = triggerRef.current;
    if (!t) return;
    setHost(floatingHost(t));
    setPos(placeBelow(t, { maxH: MENU_MAX_H, gap: MENU_GAP }));
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (autoOpen) triggerRef.current?.focus();
    // Only when it first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!triggerRef.current?.contains(t) && !listRef.current?.contains(t)) setOpen(false);
    };
    const onMove = () => place();
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [open, place]);

  // Keep the active option in view while moving with the keyboard.
  useEffect(() => {
    if (!open || active < 0) return;
    document.getElementById(optId(active))?.scrollIntoView({ block: "nearest" });
    // optId only depends on id, which never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, active]);

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const last = options.length - 1;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open) openMenu();
        else setActive((a) => Math.min(last, a + 1));
        return;
      case "ArrowUp":
        e.preventDefault();
        if (!open) openMenu();
        else setActive((a) => Math.max(0, a - 1));
        return;
      case "Home":
        if (open) {
          e.preventDefault();
          setActive(0);
        }
        return;
      case "End":
        if (open) {
          e.preventDefault();
          setActive(last);
        }
        return;
      case "Enter":
      case " ":
        e.preventDefault();
        if (open) choose(active);
        else openMenu();
        return;
      case "Escape":
        if (open) {
          e.preventDefault();
          setOpen(false);
        }
        return;
      case "Tab":
        if (open) setOpen(false);
        return;
    }
    // Type-ahead: jump to the first option starting with what was typed.
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const now = Date.now();
      typed.current.text = (now - typed.current.at > 700 ? "" : typed.current.text) + e.key.toLowerCase();
      typed.current.at = now;
      const from = open ? active : selectedIdx;
      const order = [...options.keys()].map((k) => (k + from + 1) % options.length);
      const hit = order.find((k) => options[k].label.toLowerCase().startsWith(typed.current.text));
      if (hit === undefined) return;
      if (open) setActive(hit);
      else choose(hit);
    }
  };

  const pill = variant === "pill";
  const h = height ?? 44;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? optId(active) : undefined}
        aria-label={label ? undefined : ariaLabel}
        aria-labelledby={label ? `${labelId} ${id}-value` : undefined}
        disabled={disabled}
        className="sel"
        data-open={open || undefined}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKey}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          height: h,
          width: width ?? (pill ? "auto" : "100%"),
          padding: pill ? "0 10px 0 12px" : "0 10px 0 14px",
          borderRadius: h <= 36 ? 10 : 12,
          border: "1px solid var(--line)",
          background: "var(--field)",
          color: "var(--text)",
          font: `${pill ? 600 : 400} ${pill || h <= 36 ? 13 : 14}px ${F.body}`,
          textAlign: "left",
          cursor: disabled ? "default" : "pointer",
          opacity: disabled ? 0.55 : 1,
          ...style,
        }}
      >
        {label && (
          <span id={labelId} style={{ fontWeight: 400, color: "var(--muted)" }}>
            {label}
          </span>
        )}
        <span
          id={`${id}-value`}
          style={{
            flex: 1,
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            color: shown ? "var(--text)" : "var(--muted)",
          }}
        >
          {shown ? shown.label : (placeholder ?? t.choose)}
        </span>
        <Icon
          d={ICONS.chevronDown}
          size={15}
          strokeWidth={2.2}
          style={{ color: "var(--muted)", transition: "transform .2s", transform: open ? "rotate(180deg)" : "none" }}
        />
      </button>

      {open &&
        pos &&
        host &&
        createPortal(
          <div
            ref={(el) => {
              listRef.current = el;
              liftAboveDialog(el);
            }}
            popover={host === document.body ? undefined : "manual"}
            id={listId}
            role="listbox"
            aria-labelledby={label ? labelId : undefined}
            aria-label={label ? undefined : ariaLabel}
            tabIndex={-1}
            className="menu sel-menu"
            style={{
              ...popoverReset,
              position: "fixed",
              left: pos.left,
              top: pos.top ?? "auto",
              bottom: pos.bottom ?? "auto",
              transformOrigin: pos.up ? "bottom left" : "top left",
              width: pos.width,
              maxHeight: pos.maxH,
              overflowY: "auto",
              zIndex: 1000,
              padding: 6,
              borderRadius: 16,
              background: "var(--menu)",
              border: "1px solid var(--glass-line)",
              boxShadow: "0 24px 50px -20px rgba(6,40,20,.45)",
              backdropFilter: "blur(18px)",
              WebkitBackdropFilter: "blur(18px)",
              font: `400 14px ${F.body}`,
              color: "var(--text)",
            }}
            // Keep focus on the trigger while clicking in the list.
            onMouseDown={(e) => e.preventDefault()}
          >
            {options.map((o, i) => {
              const head = o.group && o.group !== options[i - 1]?.group ? o.group : null;
              const isSel = i === selectedIdx;
              return (
                <div key={`${o.group ?? ""}:${o.value}`}>
                  {head && (
                    <div
                      role="presentation"
                      style={{
                        font: `500 10px ${F.mono}`,
                        letterSpacing: ".14em",
                        textTransform: "uppercase",
                        color: "var(--muted)",
                        padding: i === 0 ? "6px 10px 4px" : "12px 10px 4px",
                      }}
                    >
                      {head}
                    </div>
                  )}
                  <div
                    id={optId(i)}
                    role="option"
                    aria-selected={isSel}
                    onPointerMove={() => setActive(i)}
                    onClick={() => choose(i)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "8px 10px",
                      borderRadius: 10,
                      cursor: "pointer",
                      fontWeight: isSel ? 600 : 400,
                      background: i === active ? "var(--chip)" : "transparent",
                    }}
                  >
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {o.label}
                    </span>
                    {isSel && <Icon d={ICONS.check} size={15} strokeWidth={2.4} style={{ color: "var(--green)" }} />}
                  </div>
                </div>
              );
            })}
          </div>,
          host,
        )}
    </>
  );
}
