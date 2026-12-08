"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { D, Ic } from "../_ui/icons";

/**
 * A sheet from the bottom (a modal <dialog>) for the Team screens. Closing it
 * (button, Escape, swipe back) calls onClose; while `busy` Escape does nothing.
 * The content gets `close` to close it the same way.
 */
export function Sheet({ labelledBy, busy, onClose, children }: { labelledBy: string; busy: boolean; onClose: () => void; children: (close: () => void) => ReactNode }) {
  // The element in state (not a ref): the content's close button reads it while rendering.
  const [el, setEl] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    if (el && !el.open) el.showModal();
  }, [el]);
  const close = () => el?.close();
  return (
    <dialog
      ref={setEl}
      className="drv-sheet"
      aria-labelledby={labelledBy}
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onCancel={(e) => {
        if (e.target === e.currentTarget && busy) e.preventDefault();
      }}
    >
      {children(close)}
    </dialog>
  );
}

/** A sheet's title line, with a back button (when given) and a close button. */
export function SheetHead({ id, title, busy, backLabel, closeLabel, onBack, onClose }: { id: string; title: string; busy: boolean; backLabel: string; closeLabel: string; onBack?: () => void; onClose: () => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      {onBack && (
        <button type="button" className="press" aria-label={backLabel} disabled={busy} onClick={onBack} style={iconBtn}>
          <Ic d={D.left} size={18} />
        </button>
      )}
      <h2 id={id} style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 18, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {title}
      </h2>
      <button type="button" className="press" aria-label={closeLabel} disabled={busy} onClick={onClose} style={iconBtn}>
        <Ic d={D.close} size={18} />
      </button>
    </div>
  );
}

export function ErrorLine({ text }: { text: string }) {
  return (
    <p role="alert" style={{ margin: 0, padding: "10px 12px", borderRadius: 14, background: "var(--crit-bg)", color: "var(--crit)", fontSize: 14, fontWeight: 600 }}>
      {text}
    </p>
  );
}

export function DoneLine({ text }: { text: string }) {
  return (
    <p role="status" style={{ margin: 0, display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 16, background: "var(--ok-bg)", color: "var(--ok)", fontWeight: 700, fontSize: 15 }}>
      <Ic d={D.check} size={20} style={{ flex: "none" }} />
      {text}
    </p>
  );
}

/** A small label above a form field. */
export function FieldLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} style={{ display: "block", margin: "0 4px 6px", fontSize: 13, fontWeight: 600, color: "var(--text2)" }}>
      {children}
    </label>
  );
}

export const iconBtn: CSSProperties = {
  width: 40,
  height: 40,
  flex: "none",
  borderRadius: 12,
  border: "none",
  background: "var(--field)",
  color: "var(--text)",
  display: "grid",
  placeItems: "center",
};
