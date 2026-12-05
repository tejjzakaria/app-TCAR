"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { F } from "@/lib/fonts";
import { useSetLocale, useShellT } from "@/lib/i18n/client";
import { LOCALES, type Locale } from "@/lib/i18n/locale";
import { reloadShell } from "@/lib/shell-store";

const W = 40;

/**
 * EN | NL in the top bar. Part of every page's prerendered loading state, so
 * the sliding thumb is placed by CSS from <html lang> (globals.css, .lang-thumb)
 * and is right before the page has hydrated.
 */
export function LanguageSwitch() {
  const { t, locale } = useShellT("nav");
  const setLocale = useSetLocale();

  const choose = (l: Locale) => {
    if (l === locale) return;
    setLocale(l);
    // Notifications are written on the server, in the language of the request.
    void reloadShell();
  };

  return (
    <div
      role="group"
      aria-label={t.language}
      style={{
        position: "relative",
        display: "flex",
        height: 44,
        padding: 4,
        borderRadius: 14,
        border: "1px solid var(--glass-line)",
        background: "var(--field)",
      }}
    >
      <span
        aria-hidden="true"
        className="lang-thumb"
        style={{
          position: "absolute",
          top: 4,
          left: 4,
          width: W,
          height: 34,
          borderRadius: 10,
          background: "var(--sel)",
          boxShadow: "0 2px 8px rgba(0,0,0,.12)",
          transition: "transform .3s cubic-bezier(.3,.7,.2,1)",
        }}
      />
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          onClick={() => choose(l)}
          aria-pressed={locale ? locale === l : undefined}
          aria-label={l === "en" ? "English" : "Nederlands"}
          title={l === "en" ? "English" : "Nederlands"}
          style={{
            position: "relative",
            width: W,
            border: 0,
            background: "transparent",
            borderRadius: 10,
            cursor: "pointer",
            font: `600 12px ${F.body}`,
            letterSpacing: ".04em",
            color: "var(--text)",
          }}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
