/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * Open state for a top bar dropdown: closes on Escape (focus goes back to its
 * button) and on a click outside the wrapper.
 */
export function useMenu() {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return { open, setOpen, wrapRef, buttonRef };
}

export const panel: CSSProperties = {
  position: "absolute",
  right: 0,
  top: 52,
  zIndex: 5,
  borderRadius: 20,
  background: "var(--menu)",
  backdropFilter: "blur(28px) saturate(1.2)",
  WebkitBackdropFilter: "blur(28px) saturate(1.2)",
  border: "1px solid var(--glass-line)",
  boxShadow: "0 30px 60px -24px rgba(6,40,20,.45)",
  color: "var(--text)",
};
