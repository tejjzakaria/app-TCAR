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
import { decideLeave, decideSwap } from "./request-actions";

export type LeaveAsk = {
  id: string;
  driverId: string;
  driver: string;
  kind: string;
  startsOn: string;
  endsOn: string;
  note: string | null;
  createdAt: string;
  /** Hours of this kind left in the request's year (Holiday, ATV); null when unknown. */
  balance: number | null;
  /** Planned shifts in the range, which approving takes off the plan. */
  shifts: { day: string; route: string | null; where: string }[];
};

export type SwapAsk = {
  id: string;
  fromId: string;
  toId: string;
  from: string;
  to: string;
  day: string;
  time: string | null;
  route: string | null;
  depot: string | null;
  note: string | null;
  answeredAt: string | null;
};

type Item = ({ type: "leave" } & LeaveAsk) | ({ type: "swap" } & SwapAsk);

/**
 * Leave and swap requests from the driver app that wait on the office, oldest
 * day first. Approve in one click; Reject opens a note for the driver.
 */
export function DriverRequests({ leave, swaps, canLeave, canSwap }: { leave: LeaveAsk[]; swaps: SwapAsk[]; canLeave: boolean; canSwap: boolean }) {
  const t = useT("planning").requests;
  const f = useFormat();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<{ id: string; note: string } | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());

  const items: Item[] = [
    ...leave.map((l) => ({ type: "leave" as const, ...l })),
    ...swaps.map((s) => ({ type: "swap" as const, ...s })),
  ]
    .filter((i) => !done.has(i.id))
    .sort((a, b) => (a.type === "leave" ? a.startsOn : a.day).localeCompare(b.type === "leave" ? b.startsOn : b.day));
  if (items.length === 0) return null;

  async function decide(item: Item, approve: boolean) {
    const note = rejecting?.id === item.id ? rejecting.note : undefined;
    setBusy(item.id);
    const res =
      item.type === "leave"
        ? await decideLeave(item.id, approve, note).catch(() => ({ ok: false as const, reason: "failed" as const }))
        : await decideSwap(item.id, approve, note).catch(() => ({ ok: false as const, reason: "failed" as const }));
    setBusy(null);
    if (!res.ok) {
      toast({ text: t[res.reason], tone: "crit" });
      if (res.reason === "gone") router.refresh();
      return;
    }
    setRejecting(null);
    setDone((d) => new Set(d).add(item.id));
    toast({
      text:
        item.type === "leave"
          ? approve
            ? t.leaveApproved(item.driver, res.cancelled ?? 0)
            : t.leaveRejected(item.driver)
          : approve
            ? t.swapApproved(item.to)
            : t.swapRejected,
    });
    router.refresh();
  }

  const range = (a: string, b: string) => (a === b ? f.weekdayDay(a) : `${f.weekdayDay(a)} – ${f.weekdayDay(b)}`);
  const shiftList = (ss: LeaveAsk["shifts"]) => ss.map((s) => [f.weekdayDay(s.day), s.route, s.where].filter(Boolean).join(" · ")).join("; ");

  return (
    <section aria-labelledby="driver-requests" style={{ ...panelGlass, padding: 18, display: "flex", flexDirection: "column", gap: 12, borderColor: "var(--line)" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 id="driver-requests" style={{ margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--info)" }}>
          {t.title(items.length).toUpperCase()}
        </h2>
        <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.hint}</span>
      </div>
      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
        {items.map((item) => {
          const can = item.type === "leave" ? canLeave : canSwap;
          const isBusy = busy === item.id;
          const open = rejecting?.id === item.id;
          return (
            <li
              key={item.id}
              style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap", padding: "10px 12px", borderRadius: 12, background: "var(--head)", fontSize: 13 }}
            >
              <div style={{ flex: "1 1 280px", minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ ...pill, background: item.type === "leave" ? "var(--info-bg)" : "var(--ok-bg)", color: item.type === "leave" ? "var(--info)" : "var(--ok)" }}>
                    {item.type === "leave" ? `${t.leave} · ${t.kinds[item.kind] ?? item.kind}` : t.swap}
                  </span>
                  {item.type === "leave" ? (
                    <>
                      <Link href={`/drivers/${item.driverId}`} style={nameLink}>
                        {item.driver}
                      </Link>
                      <span style={{ color: "var(--muted)" }}>{t.asked(f.weekdayDay(todayIso(new Date(item.createdAt))), nlClock(item.createdAt))}</span>
                    </>
                  ) : (
                    <span>
                      <Link href={`/drivers/${item.fromId}`} style={nameLink}>
                        {item.from}
                      </Link>
                      {` ${t.gives} `}
                      <Link href={`/drivers/${item.toId}`} style={nameLink}>
                        {item.to}
                      </Link>
                    </span>
                  )}
                </div>
                {item.type === "leave" ? (
                  <>
                    <div style={{ marginTop: 3, fontWeight: 600 }}>
                      {t.span(range(item.startsOn, item.endsOn), dayCount(item.startsOn, item.endsOn))}
                      {item.balance !== null && <span style={{ fontWeight: 400, color: "var(--muted)" }}>{` · ${t.balance(f.num(item.balance, 1), t.kinds[item.kind] ?? item.kind)}`}</span>}
                    </div>
                    <div style={{ marginTop: 3, color: item.shifts.length ? "var(--warn)" : "var(--muted)" }}>
                      {item.shifts.length ? t.cancels(shiftList(item.shifts)) : t.noShifts}
                    </div>
                  </>
                ) : (
                  <div style={{ marginTop: 3, fontWeight: 600 }}>
                    {t.swapWhen(f.weekdayDay(item.day), item.time ?? "", [item.route, item.depot].filter(Boolean).join(" · "))}
                  </div>
                )}
                {item.note && <div style={{ marginTop: 3, fontStyle: "italic", overflowWrap: "anywhere" }}>“{item.note}”</div>}
                {open && (
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600, color: "var(--muted)", flex: "1 1 240px" }}>
                      {t.note}
                      <input
                        className="fld"
                        value={rejecting.note}
                        maxLength={500}
                        placeholder={t.notePh}
                        autoFocus
                        disabled={isBusy}
                        onChange={(e) => setRejecting({ id: item.id, note: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") decide(item, false);
                          if (e.key === "Escape") setRejecting(null);
                        }}
                        style={{ height: 34, fontSize: 13 }}
                      />
                    </label>
                    <button type="button" className="btn" disabled={isBusy} style={{ ...btn, background: "var(--crit)", borderColor: "var(--crit)" }} onClick={() => decide(item, false)}>
                      {t.confirmReject}
                    </button>
                    <button type="button" className="btn2" disabled={isBusy} style={btn} onClick={() => setRejecting(null)}>
                      {t.cancel}
                    </button>
                  </div>
                )}
              </div>
              {can && !open && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "none" }}>
                  <button type="button" className="btn2" disabled={isBusy} style={btn} onClick={() => setRejecting({ id: item.id, note: "" })}>
                    {t.reject}
                  </button>
                  <button type="button" className="btn" disabled={isBusy} style={btn} onClick={() => decide(item, true)}>
                    {t.approve}
                  </button>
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
