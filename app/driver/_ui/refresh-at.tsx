"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** The database's clock-tick runs once a minute: look a little after `at`. */
const SLACK_MS = 75_000;
/** setTimeout cannot wait longer than this. */
const MAX_WAIT = 2 ** 31 - 1;

/**
 * Reloads the page's data once `at` has passed (an automatic clock-out), also
 * when the phone wakes up or the app comes back after that time. Renders nothing.
 */
export function RefreshAt({ at }: { at: string | null }) {
  const router = useRouter();
  useEffect(() => {
    if (!at) return;
    const due = new Date(at).getTime() + SLACK_MS;
    if (!Number.isFinite(due)) return;
    let done = false;
    const go = () => {
      if (done || Date.now() < due) return;
      done = true;
      router.refresh();
    };
    const wait = due - Date.now();
    const id = wait <= MAX_WAIT ? setTimeout(go, Math.max(0, wait)) : undefined;
    const wake = () => {
      if (document.visibilityState === "visible") go();
    };
    document.addEventListener("visibilitychange", wake);
    return () => {
      clearTimeout(id);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [at, router]);
  return null;
}
