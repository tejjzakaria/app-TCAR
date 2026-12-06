"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { F } from "@/lib/fonts";
import { useLocale, useSetLocale, useT } from "@/lib/i18n/client";
import { LOCALES } from "@/lib/i18n/locale";

/** EN | NL, saved in the same language cookie as the portal. */
export function LanguageSwitch() {
  const t = useT("driverApp").me;
  const locale = useLocale();
  const setLocale = useSetLocale();
  return (
    <div role="group" aria-label={t.language} style={{ display: "flex", gap: 2, padding: 3, borderRadius: 12, background: "var(--chip)" }}>
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={locale === l}
          onClick={() => setLocale(l)}
          style={{
            minWidth: 48,
            height: 38,
            padding: "0 12px",
            borderRadius: 10,
            border: 0,
            background: locale === l ? "var(--sel)" : "transparent",
            color: locale === l ? "var(--text)" : "var(--muted)",
            font: `700 13px ${F.body}`,
            cursor: "pointer",
          }}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
