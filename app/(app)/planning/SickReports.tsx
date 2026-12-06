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
import { markSickHandled } from "./sick-actions";

const PHONE = "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z";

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
  /** The planned shifts the report cancelled. */
  released: { day: string; route: string | null; where: string }[];
};

/** Sick reports from the driver app on top of Planning, until someone marks them handled. */
export function SickReports({ reports, canHandle }: { reports: SickReport[]; canHandle: boolean }) {
  const t = useT("planning").sick;
  const f = useFormat();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  return (
    <section aria-labelledby="sick-reports" style={{ ...panelGlass, padding: 18, display: "flex", flexDirection: "column", gap: 12, borderColor: "var(--crit-line)" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 id="sick-reports" style={{ margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--crit)" }}>
          {t.title(reports.length).toUpperCase()}
        </h2>
        <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.hint}</span>
      </div>
      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
        {reports.map((r) => {
          const phone = e164(r.phone);
          return (
            <li
              key={r.id}
              style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap", padding: "10px 12px", borderRadius: 12, background: "var(--head)", fontSize: 13 }}
            >
              <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Link href={`/drivers/${r.driverId}`} style={{ color: "var(--text)", fontWeight: 700, textDecoration: "none" }}>
                    {r.driver}
                  </Link>
                  <span style={{ color: "var(--muted)" }}>{t.reported(f.weekdayDay(r.createdAt.slice(0, 10)), nlClock(r.createdAt))}</span>
                  {r.callback && (
                    <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 99, background: "var(--warn-bg)", color: "var(--warn)" }}>
                      {t.callback}
                    </span>
                  )}
                </div>
                <div style={{ marginTop: 3 }}>
                  {t.span(f.weekdayDay(r.startsOn), r.backOn ? `${t.back[r.back]} (${f.weekdayDay(r.backOn)})` : t.back[r.back])}
                </div>
                <div style={{ marginTop: 3, color: "var(--muted)" }}>
                  {r.released.length
                    ? t.released(r.released.map((s) => [s.route, s.where, f.weekdayDay(s.day)].filter(Boolean).join(" · ")).join("; "))
                    : t.noneReleased}
                </div>
                {r.note && <div style={{ marginTop: 3, fontStyle: "italic", overflowWrap: "anywhere" }}>“{r.note}”</div>}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "none" }}>
                {phone && (
                  <a href={`tel:${phone}`} className="btn2" style={{ height: 34, padding: "0 12px", borderRadius: 10, display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                    <Icon d={PHONE} size={14} />
                    {prettyPhone(phone)}
                  </a>
                )}
                {canHandle && (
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
