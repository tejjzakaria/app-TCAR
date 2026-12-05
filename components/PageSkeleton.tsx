/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Bi } from "@/lib/i18n/Bi";
import { MESSAGES } from "@/lib/i18n/messages";
import { Topbar } from "./Topbar";

export type PageKey = keyof (typeof MESSAGES)["en"]["pages"]["app"];

/**
 * Loading state for a page whose data comes from Supabase: the real top bar,
 * then placeholder tiles and a panel in the page's glass style. Prerendered
 * once for everyone, so its text is in both languages (Bi).
 */
export function PageSkeleton({ page, tiles = 4 }: { page: PageKey; tiles?: number }) {
  const bar = (w: string, h = 12) => <div style={{ width: w, height: h, borderRadius: 6, background: "var(--chip)" }} />;
  const [en, nl] = [MESSAGES.en.pages.app[page], MESSAGES.nl.pages.app[page]];
  return (
    <>
      <Topbar eyebrow={<Bi en={en.eyebrow} nl={nl.eyebrow} />} heading={<Bi en={en.heading} nl={nl.heading} />} />
      <div aria-busy="true" className="contents">
        <span className="sr-only-tc">
          <Bi en={MESSAGES.en.common.loading} nl={MESSAGES.nl.common.loading} />
        </span>
        {tiles > 0 && (
          <div className="tiles" style={{ display: "grid", gridTemplateColumns: `repeat(${tiles}, minmax(0, 1fr))`, gap: 16 }}>
            {Array.from({ length: tiles }, (_, i) => (
              <div
                key={i}
                className="glass sk"
                style={{ borderRadius: 22, padding: "18px 18px", display: "flex", flexDirection: "column", gap: 8 }}
              >
                {bar("40%", 20)}
                {bar("65%")}
              </div>
            ))}
          </div>
        )}
        <div
          className="glass sk"
          style={{ borderRadius: 24, padding: 22, display: "flex", flexDirection: "column", gap: 16, minHeight: 360 }}
        >
          {bar("30%", 16)}
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 36, height: 36, borderRadius: 12, background: "var(--chip)" }} />
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                {bar(`${55 - i * 4}%`)}
                {bar(`${30 + i * 3}%`, 10)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
