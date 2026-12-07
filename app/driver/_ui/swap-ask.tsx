"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { parseSwap, type DriverSwap, type RawSwap } from "@/lib/driver-requests";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { D, Ic } from "./icons";
import { avatar, card, muted } from "./styles";

/**
 * Shift swaps colleagues offered this driver: Take it / No for those still
 * asked, a quiet "waiting for the planner" for those they took.
 */
export function SwapAsks({ swaps }: { swaps: DriverSwap[] }) {
  const shown = swaps.filter((s) => !s.mine && (s.status === "asked" || s.status === "accepted"));
  if (shown.length === 0) return null;
  return (
    <>
      {shown.map((s) => (
        <SwapAsk key={s.id} swap={s} />
      ))}
    </>
  );
}

function SwapAsk({ swap: initial }: { swap: DriverSwap }) {
  const tAll = useT("driverApp");
  const t = tAll.swapAsk;
  const f = useFormat();
  const router = useRouter();
  const [swap, setSwap] = useState(initial);
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  if (gone) return null;

  const s = swap.shift;
  const time = s.startsAt && s.endsAt ? `${s.startsAt.slice(0, 5)}–${s.endsAt.slice(0, 5)}` : null;
  const line = [f.weekdayDay(s.day), time, s.depot].filter(Boolean).join(" · ");

  async function answer(accept: boolean) {
    setBusy(accept ? "yes" : "no");
    setError(null);
    const { data, error: err } = await createDriverBrowserClient().rpc("driver_swap_answer", { swap: swap.id, accept });
    setBusy(null);
    if (err) {
      setError(err.code === "55000" ? t.errors.gone : err.code === "23505" ? t.errors.busy : t.errors.generic);
      if (err.code === "55000") router.refresh();
      return;
    }
    if (accept) setSwap(parseSwap(data as RawSwap));
    else setGone(true);
    router.refresh();
  }

  const waiting = swap.status === "accepted";
  return (
    <section className="glass" style={{ ...card, gap: 12, border: waiting ? undefined : "1.5px solid #063A1F" }} aria-live="polite">
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ ...avatar(44), ...(waiting ? { background: "var(--ok-bg)", color: "var(--ok)" } : null) }}>
          <Ic d={waiting ? D.check : D.swap} />
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ font: `700 16px ${F.display}`, lineHeight: 1.25 }}>{waiting ? t.waiting(swap.fromName) : t.title(swap.fromName)}</div>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{line}</div>
          {s.route && <div style={{ font: `500 12px ${F.mono}`, color: "var(--text2)", marginTop: 2 }}>{`${tAll.shifts.route} ${s.route}`}</div>}
        </div>
      </div>
      {swap.note && !waiting && <div style={{ fontSize: 14, fontStyle: "italic", overflowWrap: "anywhere" }}>“{swap.note}”</div>}
      {waiting && <p style={muted}>{t.accepted}</p>}
      {error && (
        <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--crit)" }}>
          {error}
        </p>
      )}
      {!waiting && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <button type="button" className="drv-btn2 press" style={{ height: 50 }} disabled={busy !== null} onClick={() => answer(false)}>
            {busy === "no" && <span className="drv-spin" aria-hidden="true" />}
            {t.decline}
          </button>
          <button type="button" className="drv-cta press" style={{ height: 50 }} disabled={busy !== null} onClick={() => answer(true)}>
            {busy === "yes" && <span className="drv-spin" aria-hidden="true" />}
            {t.accept}
          </button>
        </div>
      )}
    </section>
  );
}
