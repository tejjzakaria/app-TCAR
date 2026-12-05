"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";

type Props = {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** Red confirm button, for deleting. */
  danger?: boolean;
  /** The confirm button cannot be pressed (e.g. still loading, or blocked). */
  confirmDisabled?: boolean;
  /** Icon path data for the badge; a trash can when left out. */
  icon?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

const TRASH = "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6";

/**
 * The app's own confirmation dialog, in place of window.confirm. A modal
 * <dialog> traps focus and closes on Escape; Cancel has focus first so a stray
 * Enter never confirms something destructive.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  danger,
  confirmDisabled,
  icon,
  onConfirm,
  onCancel,
}: Props) {
  const tc = useT("common");
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      cancelRef.current?.focus();
    } else if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      aria-describedby={children ? bodyId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the <dialog> itself.
        if (e.target === e.currentTarget) onCancel();
      }}
      style={{
        width: "min(440px, calc(100vw - 32px))",
        // Tailwind's reset zeroes margins, which undoes the browser's centring of modal dialogs.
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
      <div style={{ padding: "24px 24px 20px", display: "flex", gap: 16 }}>
        <span
          aria-hidden="true"
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            flex: "none",
            display: "grid",
            placeItems: "center",
            background: danger ? "var(--crit-bg)" : "var(--tint)",
            color: danger ? "var(--crit)" : "var(--green)",
          }}
        >
          <Icon d={icon ?? TRASH} size={20} />
        </span>
        <div style={{ minWidth: 0 }}>
          <h2 id={titleId} style={{ margin: "2px 0 6px", font: `700 18px ${F.display}`, letterSpacing: "-.015em" }}>
            {title}
          </h2>
          {children && (
            <div id={bodyId} style={{ fontSize: 14, lineHeight: 1.5, color: "var(--muted)" }}>
              {children}
            </div>
          )}
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, padding: "0 24px 22px" }}>
        <button
          ref={cancelRef}
          type="button"
          className="btn2"
          onClick={onCancel}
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
          {cancelLabel ?? tc.cancel}
        </button>
        <button
          type="button"
          className="btnl"
          onClick={onConfirm}
          disabled={confirmDisabled}
          style={{
            opacity: confirmDisabled ? 0.5 : 1,
            height: 40,
            padding: "0 16px",
            borderRadius: 12,
            border: 0,
            background: danger ? "var(--crit)" : "var(--btn)",
            color: "#FFFFFF",
            font: `600 14px ${F.body}`,
            cursor: confirmDisabled ? "default" : "pointer",
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
