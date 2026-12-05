"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import { Segmented } from "@/components/Choice";
import { CountUp } from "@/components/CountUp";
import { EmptyState } from "@/components/EmptyState";
import { Icon, ICONS } from "@/components/Icon";
import { PartnerLogo } from "@/components/PartnerLogo";
import { Topbar } from "@/components/Topbar";
import { eur } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { Bar, Donut, Legend, PeriodColumns, Spark, SplitColumns, StackBar, WeekdayColumns, fmt, headline } from "./charts";
import { ExpiringDocuments } from "./expiring";
import type { DashboardData, Insight, Kpi, RangeKey, RangeStats, Snapshot, Unit } from "./types";

export type { DashboardData } from "./types";

const RANGES = [
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "12m", label: "12 months" },
];
const C = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)", "var(--c5)", "var(--c6)"];
const STATUS_COLOR: Record<string, string> = { Working: C[0], Starting: C[1], Available: C[2], "On leave": C[3] };
const CLASS_COLOR: Record<string, string> = { Van: C[0], "Box truck": C[1], Car: C[2], Other: C[3] };
const int = (v: number) => Math.round(v).toLocaleString("en-US");

// ── Small pieces ──────────────────────────────────────────────────────────

const h2: CSSProperties = { margin: 0, fontSize: 16, fontWeight: 600 };
const sub: CSSProperties = { fontSize: 12, color: "var(--muted)", marginTop: 4 };
const label: CSSProperties = { fontSize: 12, color: "var(--muted)" };
const big: CSSProperties = { font: `700 22px ${F.display}`, letterSpacing: "-.03em", lineHeight: 1.1, fontVariantNumeric: "tabular-nums" };

function Card({
  span,
  title,
  note,
  href,
  action,
  children,
  style,
}: {
  span: number;
  title: string;
  note?: ReactNode;
  href?: string;
  action?: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <section
      className="glass"
      style={{
        gridColumn: `span ${span}`,
        borderRadius: 28,
        padding: "18px 20px",
        display: "flex",
        flexDirection: "column",
        gap: 16,
        minWidth: 0,
        ...style,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={h2}>{title}</h2>
          {note && <div style={sub}>{note}</div>}
        </div>
        {action}
        {href && !action && (
          <Link href={href} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13, whiteSpace: "nowrap" }}>
            Open <Icon d={ICONS.arrowRight} size={14} strokeWidth={2.2} />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** The change against the previous period, as a small chip. */
function Delta({ cur, prev, unit }: { cur: number; prev: number | null; unit: Unit }) {
  if (prev === null) return <span style={{ fontSize: 12, color: "var(--faint)" }}>nothing to compare</span>;
  const diff = cur - prev;
  const p = prev > 0 ? diff / prev : null;
  const flat = p !== null ? Math.abs(p) < 0.005 : Math.abs(diff) < 0.5;
  const up = diff > 0;
  const text = flat ? "Level" : p !== null ? `${Math.round(Math.abs(p) * 100)}%` : `${up ? "+" : ""}${fmt(diff, unit)}`;
  return (
    <span
      title={`Period before: ${fmt(prev, unit)}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        fontSize: 12,
        fontWeight: 700,
        padding: "2px 8px",
        borderRadius: 99,
        whiteSpace: "nowrap",
        background: flat ? "var(--chip)" : up ? "var(--ok-bg)" : "var(--crit-bg)",
        color: flat ? "var(--text2)" : up ? "var(--ok)" : "var(--crit)",
      }}
    >
      {!flat && <span aria-hidden="true">{up ? "↑" : "↓"}</span>}
      <span className="sr-only-tc">{flat ? "" : up ? "up " : "down "}</span>
      {text}
    </span>
  );
}

function Stat({ title, value, children }: { title: string; value: ReactNode; children?: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4, minWidth: 0 }}>
      <span style={label}>{title}</span>
      <span style={big}>{value}</span>
      {children}
    </div>
  );
}

const TONE: Record<Insight["tone"], { icon: string; bg: string; fg: string; word: string }> = {
  up: { icon: "↑", bg: "var(--ok-bg)", fg: "var(--ok)", word: "Up" },
  down: { icon: "↓", bg: "var(--crit-bg)", fg: "var(--crit)", word: "Down" },
  warn: { icon: "!", bg: "var(--warn-bg)", fg: "var(--warn)", word: "Needs attention" },
  crit: { icon: "!", bg: "var(--crit-bg)", fg: "var(--crit)", word: "Urgent" },
  info: { icon: "i", bg: "var(--info-bg)", fg: "var(--info)", word: "Note" },
};

/** "Text with **bold** parts" → nodes. */
function rich(text: string) {
  return text.split("**").map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>));
}

// ── Tiles ─────────────────────────────────────────────────────────────────

function KpiTile({ k, i }: { k: Kpi; i: number }) {
  return (
    <Link
      href={k.href}
      className="glass lift"
      style={{
        borderRadius: 24,
        padding: "16px 18px 12px",
        display: "flex",
        flexDirection: "column",
        gap: 6,
        textDecoration: "none",
        color: "var(--text)",
        minWidth: 0,
        animationDelay: `${0.08 + i * 0.04}s`,
      }}
    >
      <span style={{ fontSize: 13, color: "var(--muted)", fontWeight: 500 }}>{k.label}</span>
      <span
        title={k.empty ? undefined : fmt(k.value, k.unit)}
        style={{ font: `700 28px ${F.display}`, letterSpacing: "-.035em", lineHeight: 1.1, whiteSpace: "nowrap" }}
      >
        {k.empty ? "—" : <CountUp value={headline(k.value, k.unit)} />}
      </span>
      <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minHeight: 22 }}>
        {!k.empty && <Delta cur={k.value} prev={k.prev} unit={k.unit} />}
        {k.note && <span style={{ fontSize: 12, color: "var(--muted)" }}>{k.note}</span>}
      </span>
      <Spark values={k.spark} color={k.value < 0 ? "var(--c3)" : "var(--c1)"} />
    </Link>
  );
}

// ── Cards ─────────────────────────────────────────────────────────────────

function Insights({ items }: { items: Insight[] }) {
  const [all, setAll] = useState(false);
  const SHOWN = 7;
  const list = all ? items : items.slice(0, SHOWN);
  return (
    <Card span={4} title="Insights" note="Worked out from your data for this period">
      {items.length === 0 ? (
        <EmptyState compact icon={ICONS.check} title="Nothing stands out">
          Insights appear here once there is data for this period.
        </EmptyState>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 2, margin: "-6px -8px 0" }}>
          {list.map((it, i) => {
            const t = TONE[it.tone];
            const body = (
              <>
                <span
                  aria-hidden="true"
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 8,
                    flex: "none",
                    display: "grid",
                    placeItems: "center",
                    background: t.bg,
                    color: t.fg,
                    font: `700 12px ${F.body}`,
                  }}
                >
                  {t.icon}
                </span>
                <span className="sr-only-tc">{t.word}: </span>
                <span style={{ flex: 1, fontSize: 13, lineHeight: 1.45, color: "var(--text2)" }}>{rich(it.text)}</span>
              </>
            );
            const row: CSSProperties = {
              display: "flex",
              gap: 10,
              alignItems: "flex-start",
              padding: "8px",
              borderRadius: 12,
              textDecoration: "none",
              color: "inherit",
            };
            return it.href ? (
              <Link key={i} href={it.href} className="row" style={row}>
                {body}
              </Link>
            ) : (
              <div key={i} className="row" style={row}>
                {body}
              </div>
            );
          })}
          {items.length > SHOWN && (
            <button
              type="button"
              onClick={() => setAll((v) => !v)}
              style={{
                alignSelf: "flex-start",
                margin: "4px 8px 0",
                padding: 0,
                border: 0,
                background: "none",
                color: "var(--link)",
                font: `600 13px ${F.body}`,
                cursor: "pointer",
              }}
            >
              {all ? "Show fewer" : `Show ${items.length - SHOWN} more`}
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

function WorkCard({ r }: { r: RangeStats }) {
  const [metric, setMetric] = useState<"revenue" | "stops">("revenue");
  const w = r.work!;
  const s = w[metric];
  const unit: Unit = metric === "revenue" ? "eur" : "num";
  const name = metric === "revenue" ? "Partner revenue" : "Stops delivered";
  return (
    <Card
      span={8}
      title={metric === "revenue" ? "Partner revenue" : "Delivered stops"}
      note={
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ color: "var(--text)", fontSize: 13 }}>{fmt(s.total, unit)}</strong>
          <Delta cur={s.total} prev={s.prevTotal || null} unit={unit} />
          <span>
            vs {fmt(s.prevTotal, unit)} in {r.compare}
          </span>
        </span>
      }
      action={
        <div style={{ width: 200, flex: "none" }}>
          <Segmented
            label="Measure"
            height={34}
            value={metric}
            onChange={(v) => setMetric(v as "revenue" | "stops")}
            options={[
              { value: "revenue", label: "Revenue" },
              { value: "stops", label: "Stops" },
            ]}
          />
        </div>
      }
    >
      <Legend
        items={[
          { label: r.label, color: "var(--c1)" },
          { label: "Period before", color: "var(--c-prev)", dashed: true },
        ]}
      />
      <PeriodColumns key={`${r.key}-${metric}`} buckets={r.buckets} cur={s.cur} prev={s.prev} unit={unit} name={name} height={230} />
    </Card>
  );
}

function PartnersCard({ r }: { r: RangeStats }) {
  const { partners, revenue } = r.work!;
  const max = Math.max(...partners.map((p) => p.amount), 0);
  return (
    <Card span={4} title="Revenue by partner" note={`Share of ${eur(revenue.total)}`} href="/partners">
      {partners.length === 0 ? (
        <EmptyState compact icon={ICONS.partners} title="No partner work in this period" />
      ) : (
        <div key={r.key} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {partners.map((p, i) => (
            <div key={p.id} style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <PartnerLogo id={p.id} name={p.name} size={34} />
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: 600,
                      flex: 1,
                      minWidth: 0,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {p.name}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{eur(p.amount)}</span>
                </div>
                <Bar value={p.amount} max={max} color={C[p.slot]} index={i} />
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--muted)" }}>
                  <span style={{ flex: 1 }}>
                    {revenue.total > 0 ? `${Math.round((p.amount / revenue.total) * 100)}% of revenue` : "—"} · {int(p.stops)} stops
                  </span>
                  <Delta cur={p.amount} prev={p.prev || null} unit="eur" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function RoutesCard({ r }: { r: RangeStats }) {
  const { routes } = r.work!;
  const max = Math.max(...routes.map((x) => x.amount), 0);
  return (
    <Card span={5} title="Top routes" note="By revenue in this period" href="/partner-work">
      {routes.length === 0 ? (
        <EmptyState compact icon={ICONS.route} title="No routes in this period" />
      ) : (
        <div key={r.key} style={{ display: "flex", flexDirection: "column", gap: 2, margin: "-4px -8px 0" }}>
          {routes.map((x, i) => (
            <div
              key={x.route}
              className="row"
              style={{
                display: "grid",
                gridTemplateColumns: "22px 49px minmax(0,1fr) 92px",
                alignItems: "center",
                gap: 10,
                padding: "7px 8px",
                borderRadius: 12,
              }}
            >
              <span style={{ font: `600 12px ${F.mono}`, color: "var(--faint)", textAlign: "right" }}>{i + 1}</span>
              <PartnerLogo id={x.partnerId || null} name={x.partner || x.route} size={28} />
              <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 5 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                  <span style={{ font: `600 13px ${F.mono}`, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {x.route}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap" }}>
                    {x.days} {x.days === 1 ? "day" : "days"} · {int(x.stops)} stops
                  </span>
                </div>
                <Bar value={x.amount} max={max} height={6} index={i} />
              </div>
              <span style={{ textAlign: "right", fontSize: 13, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{eur(x.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function HoursCard({ r }: { r: RangeStats }) {
  const h = r.hours!;
  return (
    <Card
      span={7}
      title="Hours worked"
      href="/hours"
      note={
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ color: "var(--text)", fontSize: 13 }}>{fmt(h.hours.total, "hours")}</strong>
          <Delta cur={h.hours.total} prev={h.hours.prevTotal || null} unit="hours" />
          <span>by {int(h.drivers)} drivers</span>
        </span>
      }
    >
      <Legend
        items={[
          { label: r.label, color: "var(--c2)" },
          { label: "Period before", color: "var(--c-prev)", dashed: true },
        ]}
      />
      <PeriodColumns
        key={r.key}
        buckets={r.buckets}
        cur={h.hours.cur}
        prev={h.hours.prev}
        unit="hours"
        name="Hours worked"
        color="var(--c2)"
        height={190}
      />
    </Card>
  );
}

function WeekdayCard({ r }: { r: RangeStats }) {
  const h = r.hours!;
  return (
    <Card span={4} title="Busiest days" note="Average hours worked per weekday">
      <WeekdayColumns key={r.key} days={h.weekday} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, paddingTop: 4, borderTop: "1px solid var(--row-line)" }}>
        <Stat title="Approved" value={h.approvedShare === null ? "—" : `${Math.round(h.approvedShare * 100)}%`}>
          <Bar value={h.approvedShare ?? 0} max={1} height={6} />
        </Stat>
        <Stat title="Hours per driver" value={h.drivers ? int(h.hours.total / h.drivers) : "—"} />
      </div>
    </Card>
  );
}

function WorkforceCard({ s }: { s: Snapshot }) {
  const w = s.workforce!;
  const parts = w.status.map((c) => ({ label: c.key, value: c.count, color: STATUS_COLOR[c.key] ?? C[4] }));
  const emp = Object.fromEntries(w.employment.map((c) => [c.key, c.count]));
  return (
    <Card span={4} title="Drivers today" note={`${int(w.employed)} in employment`} href="/drivers">
      <div style={{ display: "flex", gap: 18, alignItems: "center" }}>
        <Donut parts={parts} centerLabel="in employment" size={136} />
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          {parts.map((p) => (
            <div key={p.label} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: p.color, flex: "none" }} />
              <span style={{ flex: 1, color: "var(--text2)" }}>{p.label}</span>
              <span style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{int(p.value)}</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, paddingTop: 12, borderTop: "1px solid var(--row-line)" }}>
        <Stat title="Onboarding" value={int(emp.Onboarding ?? 0)} />
        <Stat title="Offboarded" value={int(emp.Offboarded ?? 0)} />
      </div>
      {w.licences.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={label}>Licences held</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {w.licences.map((l) => (
              <span
                key={l.key}
                style={{ fontSize: 12, padding: "3px 9px", borderRadius: 99, background: "var(--chip)", color: "var(--text2)" }}
              >
                <strong style={{ fontFamily: F.mono }}>{l.key}</strong> {int(l.count)}
              </span>
            ))}
          </div>
        </div>
      )}
      {s.documents && <DocumentHealth d={s.documents} />}
    </Card>
  );
}

function DocumentHealth({ d }: { d: NonNullable<Snapshot["documents"]> }) {
  const parts = [
    { label: "Valid", value: d.valid, color: "var(--c1)" },
    { label: "Expiring in 30 days", value: d.soon, color: "var(--c5)" },
    { label: "Expired", value: d.expired, color: "var(--c3)" },
    { label: "Missing", value: d.missing, color: "var(--c4)" },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span style={label}>Document health</span>
        <Link href="/documents" style={{ fontSize: 12 }}>
          Documents
        </Link>
      </div>
      <StackBar parts={parts} height={10} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", fontSize: 12, color: "var(--muted)" }}>
        {parts.map((p) => (
          <span key={p.label} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: p.color }} />
            {p.label} <strong style={{ color: "var(--text)" }}>{int(p.value)}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

function FlowCard({ r }: { r: RangeStats }) {
  const f = r.flow!;
  const net = f.startsTotal - f.leaversTotal;
  return (
    <Card span={4} title="Drivers coming and going" note="Started and left, per period" href="/drivers">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
        <Stat title="Started" value={int(f.startsTotal)}>
          <Delta cur={f.startsTotal} prev={f.prevStarts || null} unit="num" />
        </Stat>
        <Stat title="Left" value={int(f.leaversTotal)} />
        <Stat title="Net" value={`${net > 0 ? "+" : net < 0 ? "−" : ""}${int(Math.abs(net))}`} />
      </div>
      <Legend
        items={[
          { label: "Started", color: "var(--c1)" },
          { label: "Left", color: "var(--c3)" },
        ]}
      />
      <SplitColumns
        key={r.key}
        buckets={r.buckets}
        up={f.starts}
        down={f.leavers}
        unit="num"
        upLabel="Started"
        downLabel="Left"
        netLabel="Net change"
        labels={5}
        height={150}
      />
    </Card>
  );
}

function ChargesCard({ r, s }: { r: RangeStats; s: Snapshot }) {
  const c = r.charges!;
  const max = Math.max(...c.kinds.map((k) => k.amount), 0);
  return (
    <Card span={4} title="Deductions" note="Charges to drivers and what payroll collected" href="/deductions">
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Stat title="New charges" value={eur(c.recorded)}>
          <Delta cur={c.recorded} prev={c.prevRecorded || null} unit="eur" />
        </Stat>
        <Stat title="Collected" value={eur(c.collected)}>
          <Delta cur={c.collected} prev={c.prevCollected || null} unit="eur" />
        </Stat>
      </div>
      {c.kinds.length === 0 ? (
        <div style={{ fontSize: 13, color: "var(--muted)" }}>No new charges in this period.</div>
      ) : (
        <div key={r.key} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {c.kinds.map((k, i) => (
            <div key={k.kind} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <div style={{ display: "flex", fontSize: 13, gap: 8 }}>
                <span style={{ flex: 1, color: "var(--text2)" }}>
                  {k.kind} <span style={{ color: "var(--muted)" }}>· {k.count}</span>
                </span>
                <span style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{eur(k.amount)}</span>
              </div>
              <Bar value={k.amount} max={max} height={6} index={i} />
            </div>
          ))}
        </div>
      )}
      {s.openCharges && (
        <div
          style={{
            marginTop: "auto",
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 12px",
            borderRadius: 14,
            background: "var(--warn-bg)",
            color: "var(--warn)",
            fontSize: 13,
          }}
        >
          <span aria-hidden="true" style={{ fontWeight: 700 }}>
            !
          </span>
          <span style={{ flex: 1 }}>
            <strong>{eur(s.openCharges.amount)}</strong> still open across {int(s.openCharges.drivers)} drivers
          </span>
        </div>
      )}
    </Card>
  );
}

function FleetCard({ s }: { s: Snapshot }) {
  const f = s.fleet!;
  const parts = f.byClass.map((c) => ({ label: c.key, value: c.count, color: CLASS_COLOR[c.key] ?? C[4] }));
  return (
    <Card span={4} title="Fleet" note={`${int(f.active)} active vehicles`} href="/fleet">
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span style={label}>By type</span>
        <StackBar parts={parts} />
        <Legend items={parts.map((p) => ({ label: `${p.label} ${int(p.value)}`, color: p.color }))} />
      </div>
      <Stat title="Assigned today" value={`${int(f.assigned)} of ${int(f.active)}`}>
        <Bar value={f.assigned} max={f.active} height={6} />
      </Stat>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={label}>APK</span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[
            { n: f.apkExpired, text: "expired", bg: "var(--crit-bg)", fg: "var(--crit)", icon: "!" },
            { n: f.apkSoon, text: "due within 30 days", bg: "var(--warn-bg)", fg: "var(--warn)", icon: "◷" },
          ].map((x) => (
            <span
              key={x.text}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: 12,
                fontWeight: 600,
                padding: "4px 10px",
                borderRadius: 99,
                background: x.n ? x.bg : "var(--chip)",
                color: x.n ? x.fg : "var(--muted)",
              }}
            >
              <span aria-hidden="true">{x.n ? x.icon : "✓"}</span>
              {int(x.n)} {x.text}
            </span>
          ))}
        </div>
      </div>
      {f.byOwnership.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: "auto" }}>
          {f.byOwnership.map((o) => (
            <span
              key={o.key}
              style={{ fontSize: 12, padding: "3px 9px", borderRadius: 99, background: "var(--chip)", color: "var(--text2)" }}
            >
              {o.key} <strong>{int(o.count)}</strong>
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}

function CashCard({ r, s }: { r: RangeStats; s: Snapshot }) {
  const b = r.bank!;
  const net = b.in - b.out;
  const empty = b.in === 0 && b.out === 0;
  return (
    <Card
      span={7}
      title="Cash flow"
      note={s.freshness.bank ? `Bank transactions up to ${s.freshness.bank}` : "Bank transactions"}
      href="/bank"
    >
      {!empty && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
          <Stat title="Money in" value={eur(b.in)}>
            <Delta cur={b.in} prev={b.prevIn || null} unit="eur" />
          </Stat>
          <Stat title="Money out" value={eur(b.out)}>
            <Delta cur={b.out} prev={b.prevOut || null} unit="eur" />
          </Stat>
          <Stat title="Net" value={`${net > 0 ? "+" : ""}${eur(net)}`} />
        </div>
      )}
      {empty ? (
        <EmptyState compact icon={ICONS.bank} title="No bank transactions in this period">
          {s.freshness.bank
            ? `The latest import runs to ${s.freshness.bank}. Pick 12 months, or import newer statements.`
            : "Import a bank statement to see cash flow."}
        </EmptyState>
      ) : (
        <>
          <Legend
            items={[
              { label: "Money in", color: "var(--c1)" },
              { label: "Money out", color: "var(--c3)" },
            ]}
          />
          <SplitColumns
            key={r.key}
            buckets={r.buckets}
            up={b.inflow}
            down={b.outflow}
            unit="eur"
            upLabel="Money in"
            downLabel="Money out"
            height={190}
          />
        </>
      )}
    </Card>
  );
}

// ── View ──────────────────────────────────────────────────────────────────

export function DashboardView({ eyebrow, heading, ranges, snapshot, expiring }: DashboardData) {
  const [range, setRange] = useState<RangeKey>("90d");
  const r = ranges[range];
  const s = snapshot;
  const nothing = !r.work && !r.hours && !r.flow && !r.charges && !r.bank && !s.workforce && !s.fleet && !expiring;

  return (
    <>
      <Topbar eyebrow={eyebrow} heading={heading} />

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", padding: "0 4px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <span style={{ font: `500 11px ${F.mono}`, letterSpacing: ".16em", color: "var(--green)" }}>{r.label.toUpperCase()}</span>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>
            {r.span} · compared with {r.compare}
          </span>
        </div>
        <div style={{ width: 320, maxWidth: "100%" }}>
          <Segmented label="Period" value={range} onChange={(v) => setRange(v as RangeKey)} options={RANGES} height={38} />
        </div>
      </div>

      {r.kpis.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(${r.kpis.length > 4 ? 170 : 220}px, 1fr))`, gap: 16 }}>
          {r.kpis.map((k, i) => (
            <KpiTile key={k.key} k={k} i={i} />
          ))}
        </div>
      )}

      {nothing ? (
        <section className="glass" style={{ borderRadius: 28, padding: 28 }}>
          <EmptyState icon={ICONS.lock} title="Nothing to show yet">
            Your dashboard fills with the areas you have access to. Someone with full access can give you access in Settings → Team.
          </EmptyState>
        </section>
      ) : (
        <div
          className="dash-grid"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(12, minmax(0, 1fr))",
            gridAutoFlow: "row dense",
            gap: 16,
            alignItems: "stretch",
          }}
        >
          {r.work && <WorkCard r={r} />}
          <Insights key={range} items={r.insights} />
          {r.work && <PartnersCard r={r} />}
          {r.hours && <WeekdayCard r={r} />}
          {s.workforce && <WorkforceCard s={s} />}
          {r.hours && <HoursCard r={r} />}
          {r.work && <RoutesCard r={r} />}
          {r.flow && s.workforce && <FlowCard r={r} />}
          {r.charges && <ChargesCard r={r} s={s} />}
          {s.fleet && <FleetCard s={s} />}
          {r.bank && <CashCard r={r} s={s} />}
          {expiring && <ExpiringDocuments {...expiring} />}
        </div>
      )}
    </>
  );
}
