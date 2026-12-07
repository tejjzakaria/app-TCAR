/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import { isoWeek } from "@/app/(app)/planning/week";
import { addDays } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { getFormat, getT } from "@/lib/i18n/server";
import type { Formatters } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { requireDriver } from "@/lib/supabase/driver";
import { loadDriverHours, type WeekStatus } from "@/lib/supabase/driver-screens";
import { D, Ic } from "../_ui/icons";
import { DriverSkeleton } from "../_ui/skeleton";
import { badge, card, h2, listCard, muted, pageTitle, row, smallKicker } from "../_ui/styles";
import { TabBar } from "../_ui/tabs";

type T = Messages<"driverApp">["hours"];

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).hours.pageTitle };
}

/** Hours & pay: this week per day, earlier weeks and payslips. */
export default function DriverHoursPage({ searchParams }: PageProps<"/driver/hours">) {
  return (
    <>
      <Suspense fallback={<DriverSkeleton cards={[56, 240, 180, 180]} />}>
        <Hours searchParams={searchParams} />
      </Suspense>
      <TabBar />
    </>
  );
}

const STATUS_LOOK: Record<WeekStatus, CSSProperties> = {
  pending: { background: "var(--warn-bg)", color: "var(--warn)" },
  approved: { background: "var(--ok-bg)", color: "var(--ok)" },
  paid: { background: "var(--field)", color: "var(--muted)" },
};

/** "30 Nov – 6 Dec" (the month once when both days share it: "7 – 13 Dec"). */
function range(monday: string, f: Formatters) {
  const sunday = addDays(monday, 6);
  return monday.slice(5, 7) === sunday.slice(5, 7)
    ? `${+monday.slice(8, 10)} – ${f.dayMonth(sunday)}`
    : `${f.dayMonth(monday)} – ${f.dayMonth(sunday)}`;
}

async function Hours({ searchParams }: Pick<PageProps<"/driver/hours">, "searchParams">) {
  const [h, sp, tAll, f, { me }] = await Promise.all([loadDriverHours(), searchParams, getT("driverApp"), getFormat(), requireDriver()]);
  const t = tAll.hours;
  const thisWeek = h.weeks.find((w) => w.weekStart === h.weekStart);
  const earlier = h.weeks.filter((w) => w.weekStart !== h.weekStart);
  const total = thisWeek?.hours ?? 0;
  // Overtime only against a contract: without contract hours there is no overtime.
  const over = h.contractHours == null ? 0 : Math.max(0, total - h.contractHours);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(h.weekStart, i);
    const got = h.days.find((d) => d.day === day);
    return { day, hours: got?.hours ?? 0, approved: got?.approved ?? false };
  });
  const top = Math.max(10, ...days.map((d) => d.hours));
  const fmt = (v: number) => f.num(v, 1);

  return (
    <main className="drv-main">
      <header>
        <div style={smallKicker}>{t.kicker(isoWeek(h.weekStart), range(h.weekStart, f)).toUpperCase()}</div>
        <h1 style={pageTitle}>{t.pageTitle}</h1>
      </header>

      {sp.gone === "1" && (
        <p role="alert" className="glass" style={{ ...card, padding: 14, fontSize: 14, color: "var(--crit)", fontWeight: 600 }}>
          {t.payslipGone}
        </p>
      )}

      <section className="glass" aria-labelledby="drv-this-week" style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div>
            <h2 id="drv-this-week" style={{ margin: 0, fontSize: 13, fontWeight: 500, color: "var(--muted)" }}>
              {t.logged}
            </h2>
            <div style={{ font: `700 40px ${F.display}`, letterSpacing: "-.03em", lineHeight: 1.1, marginTop: 4 }}>
              {fmt(total)}
              <span style={{ fontSize: 18, color: "var(--muted)", fontWeight: 600 }}> {t.h}</span>
            </div>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
              {over > 0 ? t.overtime(fmt(over)) : h.contractHours ? t.contract(fmt(h.contractHours)) : thisWeek ? "" : t.noneBody}
            </div>
          </div>
          {thisWeek ? (
            <span style={{ ...badge, ...STATUS_LOOK[thisWeek.status] }}>
              {thisWeek.status === "pending" && <Ic d={D.clock} size={13} />}
              {t.status[thisWeek.status]}
            </span>
          ) : (
            <span style={{ ...badge, ...STATUS_LOOK.paid }}>{t.none}</span>
          )}
        </div>

        <div
          role="img"
          aria-label={t.chartLabel(days.map((d) => `${f.weekday(d.day)} ${d.hours ? fmt(d.hours) : t.off}`).join(", "))}
          style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 8, alignItems: "end", height: 150 }}
        >
          {days.map((d) => (
            <div key={d.day} aria-hidden="true" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%", justifyContent: "flex-end" }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: d.hours ? "var(--text)" : "var(--faint)" }}>{d.hours ? fmt(d.hours) : "–"}</span>
              <div
                style={{
                  width: "100%",
                  maxWidth: 30,
                  height: d.hours ? `${(d.hours / top) * 100}%` : 3,
                  minHeight: 3,
                  borderRadius: 8,
                  background: !d.hours ? "var(--line)" : d.approved ? "var(--bar)" : "transparent",
                  border: d.hours && !d.approved ? "2px dashed var(--bar)" : "none",
                  boxSizing: "border-box",
                }}
              />
              <span
                style={{
                  font: `500 10px ${F.mono}`,
                  letterSpacing: ".08em",
                  color: d.day === h.today ? "var(--green)" : "var(--muted)",
                  fontWeight: d.day === h.today ? 700 : 500,
                }}
              >
                {f.weekday(d.day).toUpperCase()}
              </span>
            </div>
          ))}
        </div>

        <div aria-hidden="true" style={{ display: "flex", gap: 14, fontSize: 12, color: "var(--muted)" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: "var(--bar)" }} />
            {t.keyApproved}
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, border: "2px dashed var(--bar)", boxSizing: "border-box" }} />
            {t.keyWaiting}
          </span>
        </div>

        <p style={{ ...muted, fontSize: 13, padding: "10px 12px", borderRadius: 14, background: "var(--field)" }}>
          {t.wrong} <Link href="/driver/me#drv-help">{t.contact}</Link> {t.before(tAll.weekdays[(me.office?.hoursDay ?? 2) - 1], me.office?.hoursTime ?? "12:00")}
        </p>
      </section>

      <section className="glass" aria-labelledby="drv-earlier" style={listCard}>
        <h2 id="drv-earlier" style={{ ...h2, fontSize: 15, margin: "10px 12px 4px" }}>
          {t.earlier}
        </h2>
        {earlier.length === 0 ? (
          <p style={{ ...muted, fontSize: 13, padding: "4px 12px 12px" }}>{t.noEarlier}</p>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {earlier.map((w, i) => (
              <li key={w.weekStart} style={{ ...row(i === earlier.length - 1), alignItems: "center" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{t.week(isoWeek(w.weekStart))}</div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>{range(w.weekStart, f)}</div>
                </div>
                <span style={{ font: `700 15px ${F.display}` }}>
                  {fmt(w.hours)} {t.h}
                </span>
                <span style={{ ...badge, ...STATUS_LOOK[w.status], minWidth: 84, justifyContent: "center" }}>{t.status[w.status]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Payslips slips={h.payslips} t={t} f={f} />
    </main>
  );
}

function Payslips({ slips, t, f }: { slips: Awaited<ReturnType<typeof loadDriverHours>>["payslips"]; t: T; f: Formatters }) {
  return (
    <section className="glass" aria-labelledby="drv-payslips" style={listCard}>
      <h2 id="drv-payslips" style={{ ...h2, fontSize: 15, margin: "10px 12px 4px" }}>
        {t.payslips}
      </h2>
      {slips.length === 0 ? (
        <p style={{ ...muted, fontSize: 13, padding: "4px 12px 12px" }}>{t.noPayslips}</p>
      ) : (
        <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
          {slips.map((p, i) => {
            const month = f.month(p.month.slice(0, 7));
            const sub = [p.net !== null ? t.net(f.eur(p.net, 2)) : null, p.paidOn ? t.paid(f.dayMonth(p.paidOn)) : null].filter(Boolean).join(" · ");
            return (
              <li key={p.id} style={{ ...row(i === slips.length - 1), alignItems: "center" }}>
                <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, display: "grid", placeItems: "center", background: "var(--field)", color: "var(--green)", flex: "none" }}>
                  <Ic d={D.file} size={18} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{month}</div>
                  {sub && <div style={{ fontSize: 12, color: "var(--muted)" }}>{sub}</div>}
                </div>
                <a
                  href={`/driver/hours/payslip/${p.id}`}
                  aria-label={t.download(month)}
                  className="press"
                  style={{ width: 44, height: 44, borderRadius: 14, display: "grid", placeItems: "center", background: "var(--field)", color: "var(--text)", flex: "none" }}
                >
                  <Ic d={D.download} size={19} />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
