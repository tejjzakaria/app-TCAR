/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useCallback, useSyncExternalStore } from "react";

export type Theme = "light" | "dark";
/** What the person chose; "system" follows the operating system. */
export type ThemePref = Theme | "system";

const KEY = "tc-theme";
const EVENT = "tc-theme-change";
const DARK_QUERY = "(prefers-color-scheme: dark)";

function read(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "dark" || v === "system" ? v : "light";
  } catch {
    return read();
  }
}

const apply = (pref: ThemePref) =>
  document.documentElement.classList.toggle("dark", pref === "dark" || (pref === "system" && matchMedia(DARK_QUERY).matches));

function subscribe(cb: () => void) {
  // While following the system, switch along when it changes.
  const mq = matchMedia(DARK_QUERY);
  const onSystem = () => {
    if (readPref() !== "system") return;
    apply("system");
    cb();
  };
  window.addEventListener(EVENT, cb);
  mq.addEventListener("change", onSystem);
  return () => {
    window.removeEventListener(EVENT, cb);
    mq.removeEventListener("change", onSystem);
  };
}

export function setTheme(pref: ThemePref) {
  apply(pref);
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    // Storage can be unavailable (private mode); the class still applies.
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Current theme (stored on <html class="dark">), the person's choice, and a toggle. */
export function useTheme() {
  const theme = useSyncExternalStore<Theme>(subscribe, read, () => "light");
  const pref = useSyncExternalStore<ThemePref>(subscribe, readPref, () => "light");
  const toggle = useCallback(() => setTheme(read() === "dark" ? "light" : "dark"), []);
  return { theme, pref, isDark: theme === "dark", toggle, setTheme };
}
