"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect } from "react";

/** Before first paint: dark when the phone is in dark mode. */
export const SYSTEM_THEME_SCRIPT = `try{document.documentElement.classList.toggle("dark",matchMedia("(prefers-color-scheme: dark)").matches)}catch(e){}`;

/**
 * The driver app follows the phone's light or dark mode (the portal's own
 * theme choice does not apply here), also when it changes while open.
 */
export function SystemTheme() {
  useEffect(() => {
    const m = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", m.matches);
    apply();
    m.addEventListener("change", apply);
    return () => m.removeEventListener("change", apply);
  }, []);
  return null;
}
