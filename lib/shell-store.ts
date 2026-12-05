/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useSyncExternalStore } from "react";
import { setNotificationsRead, shellContext } from "@/app/(app)/shell";
import type { ShellData } from "@/lib/notifications";

/**
 * The top bar's person and notifications, shared by every page's top bar and
 * kept across page changes. Loaded once, then every two minutes and when the
 * window gets focus again.
 */

const REFRESH_MS = 120_000;

let data: ShellData | null = null;
let loading: Promise<void> | null = null;
let loadedAt = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load(force = false) {
  if (loading || (!force && Date.now() - loadedAt < 15_000)) return loading;
  loading = shellContext()
    .then((d) => {
      data = d;
      loadedAt = Date.now();
      emit();
    })
    .catch(() => {})
    .finally(() => {
      loading = null;
    });
  return loading;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** The shared data; null until the first load finishes. */
export function useShell() {
  const value = useSyncExternalStore(
    subscribe,
    () => data,
    () => null,
  );
  useEffect(() => {
    void load();
    const id = setInterval(() => void load(true), REFRESH_MS);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, []);
  return value;
}

/** Marks notifications read or unread at once on screen, then saves it. */
export async function markRead(keys: string[], read = true) {
  if (!data || !keys.length) return;
  const set = new Set(keys);
  const before = data;
  data = { ...data, notifications: data.notifications.map((n) => (set.has(n.key) ? { ...n, read } : n)) };
  emit();
  const res = await setNotificationsRead(keys, read).catch(() => ({ ok: false }));
  if (!res.ok && data) {
    // Put back what could not be saved.
    data = {
      ...data,
      notifications: data.notifications.map((n) => (set.has(n.key) ? (before.notifications.find((b) => b.key === n.key) ?? n) : n)),
    };
    emit();
  }
}

/** Loads again now, e.g. after the language changed (notifications are written on the server). */
export function reloadShell() {
  return load(true);
}
