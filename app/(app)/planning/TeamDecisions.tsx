"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import type { CSSProperties } from "react";
import { panelGlass } from "@/components/ListKit";
import { todayIso } from "@/lib/dates";
import { dayCount } from "@/lib/driver-requests";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { nlClock } from "@/lib/van-check";

type Decided = { id: string; approved: boolean; decidedAt: string; decidedBy: string | null; note: string | null };

export type TeamDecision =
  | ({ type: "leave"; driverId: string; driver: string; kind: string; startsOn: string; endsOn: string } & Decided)
  | ({ type: "swap"; fromId: string; toId: string; from: string; to: string; day: string; time: string | null; route: string | null; depot: string | null } & Decided);

/**
 * Leave and swaps a team leader decided in the driver app (last 14 days),
 * for the record: a team leader's decision is final, so nothing here waits
 * on the office.
 */
export function TeamDecisions({ items }: { items: TeamDecision[] }) {
  const t = useT("planning").teamDecisions;
  const tr = useT("planning").requests;
  const f = useFormat();
  if (items.length === 0) return null;

  const range = (a: string, b: string) => (a === b ? f.weekdayDay(a) : `${f.weekdayDay(a)} – ${f.weekdayDay(b)}`);
  const when = (iso: string) => `${f.weekdayDay(todayIso(new Date(iso)))}, ${nlClock(iso)}`;

  return (
    <section aria-labelledby="team-decisions" style={{ ...panelGlass, padding: 18, display: "flex", flexDirection: "column", gap: 12, borderColor: "var(--line)" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 id="team-decisions" style={{ margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--muted)" }}>
          {t.title(items.length).toUpperCase()}
        </h2>
        <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.hint}</span>
      </div>
      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
        {items.map((item) => (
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
              </div>
            </li>
        ))}
      </ul>
    </section>
  );
}

const pill: CSSProperties = { fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 99, whiteSpace: "nowrap" };
const nameLink: CSSProperties = { color: "var(--text)", fontWeight: 700, textDecoration: "none" };
