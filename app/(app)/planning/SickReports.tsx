"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { panelGlass } from "@/components/ListKit";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { e164, prettyPhone } from "@/lib/phone";
import { toast } from "@/lib/toast";
import { nlClock } from "@/lib/van-check";
import { DateField } from "@/components/DateField";
import { addDays, todayIso } from "@/lib/dates";
import { markSickHandled, markSickRecovered, setSickBackOn } from "./sick-actions";

const PHONE =
  "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z";

export type SickReport = {
  id: string;
  driverId: string;
  driver: string;
  phone: string | null;
  startsOn: string;
  back: "unsure" | "next_day" | "days" | "week";
  backOn: string | null;
  note: string | null;
  callback: boolean;
  createdAt: string;
  handledAt: string | null;
  handledBy: string | null;
  /** When someone said the driver is better (backOn is then the first day they work again), and who: an email or "driver". */
  recoveredAt: string | null;
  recoveredBy: string | null;
  /** The planned shifts the report cancelled. */
  released: { day: string; route: string | null; where: string }[];
};

/**
 * Sick reports from the driver app. On Planning: the open ones, until someone
 * marks them handled. With `history` (Leave, the driver page): handled ones
 * too, over the last `history.days` days; on the driver page without names.
 */
export function SickReports({
  reports,
  canHandle,
  history,
}: {
  reports: SickReport[];
  canHandle: boolean;
  history?: { days: number; driverId?: string };
}) {
  const t = useT("planning").sick;
  const f = useFormat();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  /** The report whose back date is being changed, and the date typed so far. */
  const [editing, setEditing] = useState<{ id: string; backOn: string } | null>(null);
  /** The report being marked recovered: the first day back and whether their shifts come back. */
  const [recovering, setRecovering] = useState<{ id: string; backOn: string; restore: boolean } | null>(null);
  const today = todayIso();
  /** Still sick: not recovered, and not past the day they expected to be back. */
  const stillSick = (r: SickReport) => !r.recoveredAt && (!r.backOn || r.backOn > today || r.startsOn >= today);
  const oneDriver = Boolean(history?.driverId);
  const headId = history ? (oneDriver ? "sick-history-driver" : "sick-history") : "sick-reports";

  async function saveBack(r: SickReport) {
    if (!editing) return;
    setBusy(r.id);
    const res = await setSickBackOn(r.id, editing.backOn || null, r.driverId).catch(() => ({ ok: false }));
    setBusy(null);
    if (!res.ok) {
      toast({ text: t.backFailed, tone: "crit" });
      return;
    }
    toast({ text: t.backSaved });
    setEditing(null);
    router.refresh();
  }

  async function saveRecovered(r: SickReport) {
    if (!recovering) return;
    setBusy(r.id);
    const res = await markSickRecovered(r.id, recovering.backOn, recovering.restore, r.driverId).catch(() => ({
      ok: false as const,
      reason: "failed" as const,
    }));
    setBusy(null);
    if (!res.ok) {
      toast({
        text: res.reason === "range" ? t.recoverRange : res.reason === "already" ? t.recoverAlready : t.recoverFailed,
        tone: "crit",
      });
      return;
    }
    toast({ text: t.recovered(r.driver, res.restored) });
    setRecovering(null);
    router.refresh();
  }

  return (
    <section
      aria-labelledby={headId}
      style={{
        ...panelGlass,
        padding: 18,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        borderColor: history ? undefined : "var(--crit-line)",
      }}
    >
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2
          id={headId}
          style={{ margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: history ? "var(--faint)" : "var(--crit)" }}
        >
          {(history ? t.historyTitle(reports.length) : t.title(reports.length)).toUpperCase()}
        </h2>
        <span style={{ fontSize: 12, color: "var(--muted)" }}>{history ? t.historyHint(history.days) : t.hint}</span>
      </div>
      {reports.length === 0 && (
        <div style={{ fontSize: 13, color: "var(--muted)", padding: "8px 10px", borderRadius: 10, background: "var(--head)" }}>
          {t.historyEmpty}
        </div>
      )}
      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
        {reports.map((r) => {
          const phone = e164(r.phone);
          return (
            <li
              key={r.id}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 12,
                flexWrap: "wrap",
                padding: "10px 12px",
                borderRadius: 12,
                background: "var(--head)",
                fontSize: 13,
              }}
            >
              <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {!oneDriver && (
                    <Link href={`/drivers/${r.driverId}`} style={{ color: "var(--text)", fontWeight: 700, textDecoration: "none" }}>
                      {r.driver}
                    </Link>
                  )}
                  <span style={{ color: oneDriver ? "var(--text)" : "var(--muted)", fontWeight: oneDriver ? 600 : undefined }}>
                    {t.reported(f.weekdayDay(todayIso(new Date(r.createdAt))), nlClock(r.createdAt))}
                  </span>
                  {history &&
                    (r.handledAt ? (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 99,
                          background: "var(--ok-bg)",
                          color: "var(--ok)",
                        }}
                      >
                        {t.handledBy(r.handledBy ?? "—", `${f.weekdayDay(todayIso(new Date(r.handledAt)))} ${nlClock(r.handledAt)}`)}
                      </span>
                    ) : (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 99,
                          background: "var(--crit-bg)",
                          color: "var(--crit)",
                        }}
                      >
                        {t.open}
                      </span>
                    ))}
                  {r.callback && !r.recoveredAt && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: 99,
                        background: "var(--warn-bg)",
                        color: "var(--warn)",
                      }}
                    >
                      {t.callback}
                    </span>
                  )}
                  {r.recoveredAt && r.backOn && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: 99,
                        background: "var(--ok-bg)",
                        color: "var(--ok)",
                      }}
                    >
                      {r.recoveredBy === "driver"
                        ? t.recoveredDriver(f.weekdayDay(r.backOn))
                        : t.recoveredOffice(f.weekdayDay(r.backOn), r.recoveredBy ?? "—")}
                    </span>
                  )}
                </div>
                <div style={{ marginTop: 3 }}>
                  {r.recoveredAt && r.backOn
                    ? t.spanRecovered(f.weekdayDay(r.startsOn), f.weekdayDay(r.backOn))
                    : t.span(f.weekdayDay(r.startsOn), r.backOn ? `${t.back[r.back]} (${f.weekdayDay(r.backOn)})` : t.back[r.back])}
                </div>
                <div style={{ marginTop: 3, color: "var(--muted)" }}>
                  {r.released.length
                    ? t.released(r.released.map((s) => [s.route, s.where, f.weekdayDay(s.day)].filter(Boolean).join(" · ")).join("; "))
                    : t.noneReleased}
                </div>
                {r.note && <div style={{ marginTop: 3, fontStyle: "italic", overflowWrap: "anywhere" }}>“{r.note}”</div>}
                {editing?.id === r.id && (
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                    <label
                      style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600, color: "var(--muted)" }}
                    >
                      {t.backOn}
                      <DateField
                        value={editing.backOn}
                        onChange={(v) => setEditing({ id: r.id, backOn: v })}
                        ariaLabel={t.backOn}
                        min={addDays(r.startsOn, 1)}
                        disabled={busy === r.id}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy === r.id}
                      style={{ height: 34, padding: "0 12px", borderRadius: 10, fontSize: 13 }}
                      onClick={() => saveBack(r)}
                    >
                      {t.save}
                    </button>
                    <button
                      type="button"
                      className="btn2"
                      disabled={busy === r.id}
                      style={{ height: 34, padding: "0 12px", borderRadius: 10, fontSize: 13 }}
                      onClick={() => setEditing(null)}
                    >
                      {t.cancel}
                    </button>
                    <span style={{ flexBasis: "100%", fontSize: 12, color: "var(--muted)" }}>{t.backOnHint}</span>
                  </div>
                )}
                {recovering?.id === r.id && (
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                    <label
                      style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600, color: "var(--muted)" }}
                    >
                      {t.workingFrom}
                      <DateField
                        value={recovering.backOn}
                        onChange={(v) => setRecovering({ ...recovering, backOn: v })}
                        ariaLabel={t.workingFrom}
                        min={r.startsOn}
                        max={addDays(r.startsOn > today ? r.startsOn : today, 1)}
                        disabled={busy === r.id}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy === r.id || !recovering.backOn}
                      style={{ height: 34, padding: "0 12px", borderRadius: 10, fontSize: 13 }}
                      onClick={() => saveRecovered(r)}
                    >
                      {t.save}
                    </button>
                    <button
                      type="button"
                      className="btn2"
                      disabled={busy === r.id}
                      style={{ height: 34, padding: "0 12px", borderRadius: 10, fontSize: 13 }}
                      onClick={() => setRecovering(null)}
                    >
                      {t.cancel}
                    </button>
                    {r.released.some((s) => s.day >= (recovering.backOn || today) && s.day >= today) && (
                      <label style={{ flexBasis: "100%", display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={recovering.restore}
                          disabled={busy === r.id}
                          onChange={(e) => setRecovering({ ...recovering, restore: e.target.checked })}
                        />
                        {t.restoreShifts(r.released.filter((s) => s.day >= (recovering.backOn || today) && s.day >= today).length)}
                      </label>
                    )}
                    <span style={{ flexBasis: "100%", fontSize: 12, color: "var(--muted)" }}>{t.workingFromHint}</span>
                  </div>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "none" }}>
                {phone && (
                  <a
                    href={`tel:${phone}`}
                    className="btn2"
                    style={{
                      height: 34,
                      padding: "0 12px",
                      borderRadius: 10,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 13,
                    }}
                  >
                    <Icon d={PHONE} size={14} />
                    {prettyPhone(phone)}
                  </a>
                )}
                {canHandle && stillSick(r) && recovering?.id !== r.id && (
                  <button
                    type="button"
                    className="btn2"
                    style={{ height: 34, padding: "0 12px", borderRadius: 10, fontSize: 13 }}
                    onClick={() => {
                      setEditing(null);
                      setRecovering({ id: r.id, backOn: r.startsOn > today ? r.startsOn : today, restore: true });
                    }}
                  >
                    {t.markRecovered}
                  </button>
                )}
                {canHandle && !r.recoveredAt && editing?.id !== r.id && (
                  <button
                    type="button"
                    className="btn2"
                    style={{ height: 34, padding: "0 12px", borderRadius: 10, fontSize: 13 }}
                    onClick={() => {
                      setRecovering(null);
                      setEditing({ id: r.id, backOn: r.backOn ?? "" });
                    }}
                  >
                    {t.changeBack}
                  </button>
                )}
                {canHandle && !r.handledAt && (
                  <button
                    type="button"
                    className="btn"
                    disabled={busy === r.id}
                    style={{ height: 34, padding: "0 12px", borderRadius: 10, fontSize: 13 }}
                    onClick={async () => {
                      setBusy(r.id);
                      const res = await markSickHandled(r.id).catch(() => ({ ok: false }));
                      setBusy(null);
                      if (!res.ok) {
                        toast({ text: t.failed, tone: "crit" });
                        return;
                      }
                      toast({ text: t.done(r.driver) });
                      router.refresh();
                    }}
                  >
                    {t.handle}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
