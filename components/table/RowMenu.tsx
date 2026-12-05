"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { floatingHost, liftAboveDialog, popoverReset } from "@/components/floating";
import { Icon } from "@/components/Icon";
import { F } from "@/lib/fonts";

export type RowAction = {
  label: string;
  icon?: string;
  onSelect: () => void;
  /** Red, for Delete. */
  danger?: boolean;
  disabled?: boolean;
  /** Draw a line above it. */
  separated?: boolean;
};

/** The ⋯ button at the end of a row. */
export function RowMenuButton({ label, open, onOpen }: { label: string; open: boolean; onOpen: (el: HTMLElement) => void }) {
  return (
    <button
      type="button"
      className="row-more"
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(e.currentTarget);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      style={{
        width: 30,
        height: 30,
        borderRadius: 9,
        border: 0,
        background: open ? "var(--chip)" : "transparent",
        color: "var(--muted)",
        cursor: "pointer",
        display: "inline-grid",
        placeItems: "center",
      }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <circle cx="5" cy="12" r="1.9" />
        <circle cx="12" cy="12" r="1.9" />
        <circle cx="19" cy="12" r="1.9" />
      </svg>
    </button>
  );
}

/**
 * The menu of a row's actions, at the ⋯ button or where the row was
 * right-clicked. Arrow keys move, Enter picks, Escape closes.
 */
export function RowMenu({
  items,
  at,
  anchor,
  label,
  onClose,
}: {
  items: RowAction[];
  /** Screen point (right-click) or the ⋯ button. */
  at: { x: number; y: number } | null;
  anchor: HTMLElement | null;
  label: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [active, setActive] = useState(() => items.findIndex((i) => !i.disabled));
  const host = floatingHost(anchor);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left: number;
    let top: number;
    if (at) {
      left = at.x;
      top = at.y;
    } else if (anchor) {
      const r = anchor.getBoundingClientRect();
      left = r.right - w;
      top = r.bottom + 4;
      if (top + h > window.innerHeight - 8) top = r.top - h - 4;
    } else return;
    setPos({ left: Math.max(8, Math.min(left, window.innerWidth - w - 8)), top: Math.max(8, Math.min(top, window.innerHeight - h - 8)) });
  }, [at, anchor]);

  useEffect(() => {
    ref.current?.focus();
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose();
    };
    const onScroll = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [anchor, onClose]);

  const pick = (i: number) => {
    const it = items[i];
    if (!it || it.disabled) return;
    onClose();
    anchor?.focus();
    it.onSelect();
  };
  const move = (dir: 1 | -1) => {
    for (let k = 1; k <= items.length; k++) {
      const i = (active + dir * k + items.length * 2) % items.length;
      if (!items[i].disabled) return setActive(i);
    }
  };

  return createPortal(
    <div
      ref={(el) => {
        ref.current = el;
        liftAboveDialog(el);
      }}
      popover={host === document.body ? undefined : "manual"}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      className="menu"
      onKeyDown={(e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          move(1);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          move(-1);
        } else if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          pick(active);
        } else if (e.key === "Escape" || e.key === "Tab") {
          e.preventDefault();
          e.stopPropagation();
          onClose();
          anchor?.focus();
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        ...popoverReset,
        position: "fixed",
        left: pos?.left ?? -9999,
        top: pos?.top ?? -9999,
        bottom: "auto",
        zIndex: 70,
        minWidth: 200,
        padding: 6,
        borderRadius: 14,
        background: "var(--menu)",
        backdropFilter: "blur(28px) saturate(1.2)",
        WebkitBackdropFilter: "blur(28px) saturate(1.2)",
        border: "1px solid var(--glass-line)",
        boxShadow: "0 24px 50px -20px rgba(6,40,20,.45)",
        color: "var(--text)",
        outline: "none",
      }}
    >
      {items.map((it, i) => (
        <div key={it.label} style={it.separated ? { borderTop: "1px solid var(--row-line)", marginTop: 4, paddingTop: 4 } : undefined}>
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            disabled={it.disabled}
            onPointerMove={() => !it.disabled && setActive(i)}
            onClick={() => pick(i)}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 10,
              height: 36,
              padding: "0 10px",
              border: 0,
              borderRadius: 10,
              background: i === active ? (it.danger ? "var(--crit-bg)" : "var(--chip)") : "transparent",
              color: it.disabled ? "var(--faint)" : it.danger ? "var(--crit)" : "var(--text)",
              font: `500 14px ${F.body}`,
              textAlign: "left",
              cursor: it.disabled ? "default" : "pointer",
            }}
          >
            {it.icon ? (
              <Icon d={it.icon} size={15} style={{ color: it.danger ? "var(--crit)" : "var(--muted)" }} />
            ) : (
              <span style={{ width: 15 }} />
            )}
            {it.label}
          </button>
        </div>
      ))}
    </div>,
    host,
  );
}
