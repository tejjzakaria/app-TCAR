"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useT } from "@/lib/i18n/client";
import { card, h2, muted } from "./_ui/styles";

/** When a driver page cannot load (usually no signal): say so and offer to try again. */
export default function DriverError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT("driverApp").error;
  return (
    <main className="drv-main bare" style={{ justifyContent: "center" }}>
      <section className="glass" role="alert" style={card}>
        <h1 style={{ ...h2, fontSize: 20 }}>{t.title}</h1>
        <p style={muted}>{t.body}</p>
        <button type="button" className="drv-cta press" onClick={reset}>
          {t.retry}
        </button>
      </section>
    </main>
  );
}
