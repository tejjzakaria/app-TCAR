/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useSyncExternalStore } from "react";

/** Short messages at the bottom of the screen, such as "Vehicle saved · Undo". */

export type Toast = {
  id: number;
  text: string;
  tone: "ok" | "crit" | "info";
  action?: { label: string; run: () => void };
  /** Time on screen in ms. */
  ms: number;
};

let toasts: Toast[] = [];
let next = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function dismissToast(id: number) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function toast(t: Omit<Toast, "id" | "ms" | "tone"> & { tone?: Toast["tone"]; ms?: number }): number {
  const id = next++;
  const item: Toast = { tone: "ok", ms: t.action ? 10_000 : 5_000, ...t, id };
  // At most three at once: the oldest goes.
  toasts = [...toasts, item].slice(-3);
  timers.set(
    id,
    setTimeout(() => dismissToast(id), item.ms),
  );
  emit();
  return id;
}

export function useToasts() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => toasts,
    () => toasts,
  );
}
