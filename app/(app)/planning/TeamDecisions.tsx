"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { panelGlass } from "@/components/ListKit";
import { todayIso } from "@/lib/dates";
import { dayCount } from "@/lib/driver-requests";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { nlClock } from "@/lib/van-check";
import { reopenLeave, reopenSwap } from "./request-actions";

type Decided = { id: string; approved: boolean; decidedAt: string; decidedBy: string | null; note: string | null };

export type TeamDecision =
  | ({ type: "leave"; driverId: string; driver: string; kind: string; startsOn: string; endsOn: string } & Decided)
  | ({ type: "swap"; fromId: string; toId: string; from: string; to: string; day: string; time: string | null; route: string | null; depot: string | null } & Decided);

/**
 * Leave and swaps a team leader decided in the driver app (last 14 days).
 * Their decision counts; the office can reopen one: an approval is undone
 * and it waits in the requests above again.
 */
export function TeamDecisions({ items, canLeave, canSwap }: { items: TeamDecision[]; canLeave: boolean; canSwap: boolean }) {
  const t = useT("planning").teamDecisions;
  const tr = useT("planning").requests;
  const f = useFormat();
  const router = useRouter();
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const shown = items.filter((i) => !done.has(i.id));
  if (shown.length === 0) return null;

  async function reopen(item: TeamDecision) {
    setBusy(item.id);
    const res = await (item.type === "leave" ? reopenLeave(item.id) : reopenSwap(item.id)).catch(() => ({ ok: false as const, reason: "failed" as const }));
    setBusy(null);
    setAsking(null);
    if (!res.ok) {
      toast({ text: t[res.reason], tone: "crit" });
      if (res.reason === "gone") router.refresh();
      return;
    }
    setDone((d) => new Set(d).add(item.id));
    toast({ text: t.reopened });
    router.refresh();
  }

  const range = (a: string, b: string) => (a === b ? f.weekdayDay(a) : `${f.weekdayDay(a)} – ${f.weekdayDay(b)}`);
  const when = (iso: string) => `${f.weekdayDay(todayIso(new Date(iso)))}, ${nlClock(iso)}`;

  return (
    <section aria-labelledby="team-decisions" style={{ ...panelGlass, padding: 18, display: "flex", flexDirection: "column", gap: 12, borderColor: "var(--line)" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 id="team-decisions" style={{ margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--muted)" }}>
          {t.title(shown.length).toUpperCase()}
        </h2>
        <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.hint}</span>
      </div>
      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
        {shown.map((item) => {
          const can = item.type === "leave" ? canLeave : canSwap;
          const isBusy = busy === item.id;
          const open = asking === item.id;
          return (
            <li key={item.id} style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap", padding: "10px 12px", borderRadius: 12, background: "var(--head)", fontSize: 13 }}>
              <div style={{ flex: "1 1 280px", minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ ...pill, background: item.approved ? "var(--ok-bg)" : "var(--crit-bg)", color: item.approved ? "var(--ok)" : "var(--crit)" }}>
                    {`${item.type === "leave" ? `${tr.leave} · ${tr.kinds[item.kind] ?? item.kind}` : tr.swap} · ${item.approved ? t.approved : t.rejected}`}
                  </span>
                  {item.type === "leave" ? (
                    <Link href={`/drivers/${item.driverId}`} style={nameLink}>
                      {item.driver}
                    </Link>
                  ) : (
                    <span>
                      <Link href={`/drivers/${item.fromId}`} style={nameLink}>
                        {item.from}
                      </Link>
                      {` ${tr.gives} `}
                      <Link href={`/drivers/${item.toId}`} style={nameLink}>
                        {item.to}
                      </Link>
                    </span>
                  )}
                </div>
                <div style={{ marginTop: 3, fontWeight: 600 }}>
                  {item.type === "leave"
                    ? tr.span(range(item.startsOn, item.endsOn), dayCount(item.startsOn, item.endsOn))
                    : tr.swapWhen(f.weekdayDay(item.day), item.time ?? "", [item.route, item.depot].filter(Boolean).join(" · "))}
                </div>
                <div style={{ marginTop: 3, color: "var(--muted)" }}>{t.by(item.decidedBy ?? "—", when(item.decidedAt))}</div>
                {item.note && <div style={{ marginTop: 3, fontStyle: "italic", overflowWrap: "anywhere" }}>“{item.note}”</div>}
                {open && <div style={{ marginTop: 8, color: "var(--text2)" }}>{t.reopenAsk}</div>}
              </div>
              {can && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "none" }}>
                  {open ? (
                    <>
                      <button type="button" className="btn2" disabled={isBusy} style={btn} onClick={() => setAsking(null)}>
                        {t.cancel}
                      </button>
                      <button type="button" className="btn" disabled={isBusy} style={btn} onClick={() => void reopen(item)}>
                        {t.confirm}
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn2" disabled={isBusy} style={btn} onClick={() => setAsking(item.id)}>
                      {t.reopen}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const pill: CSSProperties = { fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 99, whiteSpace: "nowrap" };
const nameLink: CSSProperties = { color: "var(--text)", fontWeight: 700, textDecoration: "none" };
const btn: CSSProperties = { height: 34, padding: "0 12px", borderRadius: 10, fontSize: 13 };
