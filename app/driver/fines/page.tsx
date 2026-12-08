/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { getFormat, getT } from "@/lib/i18n/server";
import { fineOpen, loadDriverFines } from "@/lib/supabase/driver-fines";
import { D, Ic } from "../_ui/icons";
import { DriverSkeleton } from "../_ui/skeleton";
import { card, h2, muted, pageTitle, smallKicker, tile, tileLabel, tileValue } from "../_ui/styles";
import { FinesList } from "./fines-list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).fines.pageTitle };
}

/** Fines: what the office recorded on the driver's name, the letters, and a way to dispute one. */
export default function DriverFinesPage({ searchParams }: PageProps<"/driver/fines">) {
  return (
    <Suspense fallback={<DriverSkeleton cards={[56, 90, 220, 220]} />}>
      <Fines searchParams={searchParams} />
    </Suspense>
  );
}

async function Fines({ searchParams }: Pick<PageProps<"/driver/fines">, "searchParams">) {
  const [fines, sp, tAll, f] = await Promise.all([loadDriverFines(), searchParams, getT("driverApp"), getFormat()]);
  const t = tAll.fines;
  const open = (fines ?? []).reduce((s, x) => s + fineOpen(x), 0);
  const disputed = (fines ?? []).filter((x) => x.status === "Disputed").reduce((s, x) => s + x.amount, 0);

  return (
    <main className="drv-main">
      <header>
        <div style={smallKicker}>{open > 0 ? t.kicker(f.eur(open, 2)) : t.kickerNone}</div>
        <h1 style={pageTitle}>{t.pageTitle}</h1>
      </header>

      {sp.gone === "1" && (
        <p role="alert" className="glass" style={{ ...card, padding: 14, fontSize: 14, fontWeight: 600, color: "var(--crit)" }}>
          {t.gone}
        </p>
      )}

      {fines === null ? (
        <section className="glass" style={card}>
          <p style={muted}>{t.unavailable}</p>
        </section>
      ) : fines.length === 0 ? (
        <section className="glass" style={{ ...card, alignItems: "center", textAlign: "center", padding: "28px 18px" }}>
          <span
            aria-hidden="true"
            style={{
              width: 56,
              height: 56,
              borderRadius: 18,
              display: "grid",
              placeItems: "center",
              background: "var(--ok-bg)",
              color: "var(--ok)",
            }}
          >
            <Ic d={D.check} size={26} />
          </span>
          <h2 style={h2}>{t.none}</h2>
          <p style={muted}>{t.noneBody}</p>
        </section>
      ) : (
        <>
          <section style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div className="glass" style={{ ...tile, borderRadius: 18, padding: "12px 14px" }}>
              <div style={tileLabel}>{t.open}</div>
              <div style={{ ...tileValue, color: open > 0 ? "var(--warn)" : undefined }}>{f.eur(open, 2)}</div>
            </div>
            <div className="glass" style={{ ...tile, borderRadius: 18, padding: "12px 14px" }}>
              <div style={tileLabel}>{t.disputed}</div>
              <div style={tileValue}>{f.eur(disputed, 2)}</div>
            </div>
          </section>
          <p style={{ ...muted, fontSize: 13, padding: "0 6px" }}>{t.intro}</p>
          <FinesList fines={fines} />
        </>
      )}
    </main>
  );
}
