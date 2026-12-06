"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";

/** Opens the browser's print dialog. */
export function PrintButton() {
  const tc = useT("common");
  return (
    <button
      type="button"
      onClick={() => window.print()}
      style={{ height: 40, padding: "0 18px", borderRadius: 12, border: 0, background: "#00773C", color: "#FFFFFF", font: `600 14px ${F.body}`, cursor: "pointer" }}
    >
      {tc.print}
    </button>
  );
}
