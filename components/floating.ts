/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * Popups (select menus, calendars) open in a portal so cards and tables with
 * overflow:hidden never clip them. Inside a modal <dialog> that portal has to
 * stay inside the dialog, because a modal makes everything outside it inert,
 * and the popup is lifted into the top layer so it shows above the dialog.
 */

/** Where a popup for this trigger should be rendered. */
export function floatingHost(trigger: Element | null): HTMLElement {
  return (trigger?.closest("dialog") as HTMLElement | null) ?? document.body;
}

/** Shows a popup rendered inside a dialog above that dialog (Popover API). */
export function liftAboveDialog(el: HTMLElement | null) {
  if (!el || !el.parentElement?.closest("dialog") || typeof el.showPopover !== "function") return;
  if (!el.matches(":popover-open")) el.showPopover();
}

/** Undoes the browser's own popover styling, which would centre the popup. */
export const popoverReset = { margin: 0, right: "auto", height: "auto" } as const;

export type FloatPos = { left: number; top?: number; bottom?: number; width: number; up: boolean; maxH: number };

/** Below the trigger, or above it when there is no room below. */
export function placeBelow(trigger: Element, opts: { minWidth?: number; maxH: number; gap?: number; wanted?: number }): FloatPos {
  const gap = opts.gap ?? 6;
  const r = trigger.getBoundingClientRect();
  const below = window.innerHeight - r.bottom - gap - 8;
  const above = r.top - gap - 8;
  const up = below < (opts.wanted ?? 180) && above > below;
  const maxH = Math.max(120, Math.min(opts.maxH, up ? above : below));
  const w = Math.max(r.width, opts.minWidth ?? 180);
  const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
  // Upward popups are anchored by `bottom`: the open animation owns `transform`.
  return { left, ...(up ? { bottom: window.innerHeight - r.top + gap } : { top: r.bottom + gap }), width: w, up, maxH };
}
