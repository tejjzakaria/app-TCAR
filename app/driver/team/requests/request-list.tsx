"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { capFirst, daysBetween } from "@/lib/dates";
import type { TeamDepot, TeamLeave, TeamRequests, TeamSwap } from "@/lib/driver-team";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { badge, card, field, muted } from "../../_ui/styles";
import { DepotTag, DotLine } from "../depot-tag";
import { DoneLine, ErrorLine } from "../sheet-parts";

type Target = { kind: "leave"; item: TeamLeave } | { kind: "swap"; item: TeamSwap };

/**
 * The requests to decide, leave first. Approve or reject opens a short
 * confirm with an optional note for the driver; the decision is final (the
 * office does not check or reopen it) and the driver gets a message.
 */
export function RequestList({ requests, depots }: { requests: TeamRequests; depots: TeamDepot[] }) {
  const t = useT("team").requests;
  const byId = new Map(depots.map((d) => [d.id, d]));
  const [done, setDone] = useState<string | null>(null);
  const empty = requests.leave.length === 0 && requests.swaps.length === 0;
  return (
    <>
      {done && <DoneLine text={done} />}
      {empty ? (
        <section className="glass" style={card}>
          <p style={muted}>{t.nothing}</p>
        </section>
      ) : (
        <>
          <p style={{ ...muted, fontSize: 13, margin: "0 6px" }}>{t.final}</p>
          {requests.leave.length > 0 && (
            <Group title={t.leave}>
              {requests.leave.map((l) => (
                <Item key={l.id} target={{ kind: "leave", item: l }} onDone={setDone} />
              ))}
            </Group>
          )}
          {requests.swaps.length > 0 && (
            <Group title={t.swaps}>
              {requests.swaps.map((w) => (
                <Item key={w.id} target={{ kind: "swap", item: w }} depot={byId.get(w.depotId)} onDone={setDone} />
              ))}
            </Group>
          )}
        </>
      )}
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <h2 style={{ margin: "4px 6px 0", font: `500 11px ${F.mono}`, letterSpacing: ".12em", color: "var(--muted)" }}>{title.toUpperCase()}</h2>
      <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>{children}</ol>
    </section>
  );
}

function Item({ target, depot, onDone }: { target: Target; depot?: TeamDepot; onDone: (text: string) => void }) {
  const tAll = useT("team");
  const t = tAll.requests;
  const f = useFormat();
  const router = useRouter();
  const [asking, setAsking] = useState<boolean | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(approve: boolean) {
    setBusy(true);
    setError(null);
    const supabase = createDriverBrowserClient();
    const args = { approve, note: note.trim() || null };
    const { error: err } =
      target.kind === "leave" ? await supabase.rpc("leave_decide", { request: target.item.id, ...args }) : await supabase.rpc("swap_decide", { swap: target.item.id, ...args });
    setBusy(false);
    if (err) {
      setError(errorText(err.message, t.errors));
      return;
    }
    onDone(target.kind === "leave" ? (approve ? t.approved : t.rejected) : approve ? t.swapApproved : t.swapRejected);
    router.refresh();
  }

  const range = (a: string, b: string) => (a === b ? capFirst(f.weekdayDay(a)) : `${capFirst(f.weekdayDay(a))} – ${f.weekdayDay(b)}`);

  return (
    <li className="glass" style={{ ...card, display: "flex", flexDirection: "column", gap: 10 }}>
      {target.kind === "leave" ? (
        <LeaveBody l={target.item} range={range} />
      ) : (
        <SwapBody w={target.item} depot={depot} />
      )}

      {asking === null ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <button type="button" className="drv-btn2 press" onClick={() => setAsking(false)}>
            {t.reject}
          </button>
          <button type="button" className="drv-cta press" onClick={() => setAsking(true)} style={{ height: 48 }}>
            {t.approve}
          </button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 4, borderTop: "1px solid var(--row-line)" }}>
          <p style={{ margin: "6px 2px 0", fontWeight: 700, fontSize: 15 }}>{asking ? t.approveAsk : t.rejectAsk}</p>
          <label style={{ display: "block" }}>
            <span style={{ display: "block", margin: "0 2px 6px", fontSize: 13, fontWeight: 600, color: "var(--text2)" }}>{t.noteLabel}</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} disabled={busy} style={field} />
          </label>
          {error && <ErrorLine text={error} />}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
            <button
              type="button"
              className="drv-btn2 press"
              disabled={busy}
              onClick={() => {
                setAsking(null);
                setError(null);
              }}
            >
              {tAll.vans.back}
            </button>
            <button
              type="button"
              className="drv-cta press"
              disabled={busy}
              onClick={() => void decide(asking)}
              style={{ height: 48, ...(asking ? null : { background: "var(--crit)", color: "#fff" }) }}
            >
              {busy ? tAll.vans.saving : asking ? t.approve : t.reject}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function LeaveBody({ l, range }: { l: TeamLeave; range: (a: string, b: string) => string }) {
  const t = useT("team").requests;
  const f = useFormat();
  const n = daysBetween(l.startsOn, l.endsOn) + 1;
  return (
    <>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
        <span style={{ fontSize: 16, fontWeight: 700, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.driver}</span>
        <span style={{ ...badge, fontSize: 11, padding: "3px 9px", flex: "none" }}>{t.kinds[l.kind] ?? l.kind}</span>
      </div>
      <div style={{ fontSize: 14 }}>
        {range(l.startsOn, l.endsOn)} <span style={{ color: "var(--muted)" }}>· {t.days(n)}</span>
      </div>
      {l.note && <p style={{ margin: 0, fontSize: 14, color: "var(--text2)", whiteSpace: "pre-wrap" }}>“{l.note}”</p>}
      {l.shifts.length > 0 ? (
        <div style={{ fontSize: 13, color: "var(--warn)" }}>
          <div style={{ fontWeight: 600 }}>{t.wouldCancel(l.shifts.length)}</div>
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
            {l.shifts.map((s, i) => (
              <li key={i}>{[capFirst(f.weekdayDay(s.day)), s.depot, s.route].filter(Boolean).join(" · ")}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div style={{ fontSize: 13, color: "var(--muted)" }}>{t.noShifts}</div>
      )}
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.asked(f.ago(l.createdAt))}</div>
    </>
  );
}

function SwapBody({ w, depot }: { w: TeamSwap; depot?: TeamDepot }) {
  const tAll = useT("team");
  const t = tAll.requests;
  const tb = tAll.board;
  const f = useFormat();
  const time = w.shift.startsAt ? (w.shift.endsAt ? `${w.shift.startsAt} – ${w.shift.endsAt}` : w.shift.startsAt) : null;
  return (
    <>
      <div style={{ fontSize: 16, fontWeight: 700 }}>
        {w.from} <span style={{ color: "var(--muted)", fontWeight: 500 }}>→</span> {w.to}
      </div>
      <div style={{ fontSize: 14 }}>
        <DotLine parts={[capFirst(f.weekdayDay(w.shift.day)), time, depot ? <DepotTag depot={depot} size={12} /> : w.shift.depot, w.shift.route ? tb.route(w.shift.route) : null]} />
      </div>
      {w.note && <p style={{ margin: 0, fontSize: 14, color: "var(--text2)", whiteSpace: "pre-wrap" }}>“{w.note}”</p>}
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{w.answeredAt ? `${t.agreed} · ${f.ago(w.answeredAt)}` : t.agreed}</div>
    </>
  );
}

/** The database's refusal (leave_decide, swap_decide) in the team leader's words. */
function errorText(message: string, e: Messages<"team">["requests"]["errors"]): string {
  if (/already decided|no longer open|not found|not allowed/i.test(message)) return e.gone;
  if (/shift changed/i.test(message)) return e.shiftChanged;
  if (/colleague planned/i.test(message)) return e.colleagueBusy;
  return e.generic;
}
