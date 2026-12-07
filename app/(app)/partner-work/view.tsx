"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { ICONS } from "@/components/Icon";
import {
  ClearButton,
  DataTable,
  DriverLink,
  MonthPicker,
  Mono,
  NoAccess,
  StatTiles,
  Toolbar,
  dateCell,
  panelGlass,
  type Column,
} from "@/components/ListKit";
import { EmptyAction, EmptyState } from "@/components/EmptyState";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { useRowKit } from "@/components/table/useRowKit";
import { Topbar } from "@/components/Topbar";
import { capFirst, eur, num } from "@/lib/dates";
import { useFormat, useT } from "@/lib/i18n/client";
import { matches } from "@/lib/search";
import type { FieldValue } from "@/lib/tables/types";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type WorkLine = {
  id: string;
  partnerId: string;
  partner: string;
  depot: string | null;
  date: string;
  periodEnd: string | null;
  route: string | null;
  driverId: string | null;
  /** The driver in the portal, when the line is linked to one. */
  driver: string | null;
  /** The name as the partner wrote it. */
  driverAsWritten: string | null;
  activity: string | null;
  vehicleClass: string | null;
  hours: number | null;
  stops: number | null;
  delivered: number | null;
  billable: number | null;
  quantity: number | null;
  rate: number | null;
  amount: number | null;
  source: string;
  note: string | null;
  /** Stored values of the editable fields, for the row editors. */
  raw: Record<string, FieldValue>;
};
export type PartnerWorkData = {
  allowed: boolean;
  /** "YYYY-MM" shown, or null when there is no partner work at all. */
  month: string | null;
  months: string[];
  lines: WorkLine[];
};

/** All lines of one route on one day, for the "per route and day" view. */
type RouteDay = {
  key: string;
  date: string;
  partner: string;
  depot: string | null;
  route: string | null;
  drivers: { id: string | null; name: string }[];
  lines: number;
  hours: number;
  stops: number;
  amount: number;
  /** False when no line of the route-day has an amount (stop scans only). */
  paid: boolean;
  unlinked: boolean;
};

const ALL = "all";
const sum = (xs: (number | null)[]) => xs.reduce<number>((t, x) => t + (x ?? 0), 0);
const fmt = (v: number | null, digits = 2) => (v === null ? "—" : num(v, digits));
const money = (v: number | null) => (v === null ? "—" : eur(v, 2));

function groupByRouteDay(lines: WorkLine[]): RouteDay[] {
  const map = new Map<string, RouteDay>();
  for (const l of lines) {
    const key = `${l.partnerId}|${l.date}|${l.route ?? ""}`;
    let g = map.get(key);
    if (!g) {
      g = {
        key,
        date: l.date,
        partner: l.partner,
        depot: l.depot,
        route: l.route,
        drivers: [],
        lines: 0,
        hours: 0,
        stops: 0,
        amount: 0,
        paid: false,
        unlinked: false,
      };
      map.set(key, g);
    }
    g.lines += 1;
    g.hours += l.hours ?? 0;
    g.stops += l.stops ?? 0;
    g.amount += l.amount ?? 0;
    if (l.amount !== null) g.paid = true;
    const name = l.driver ?? l.driverAsWritten;
    if (!l.driverId) g.unlinked = true;
    if (name && !g.drivers.some((d) => d.name === name)) g.drivers.push({ id: l.driverId, name });
  }
  return [...map.values()];
}

// ── View ──────────────────────────────────────────────────────────────────

export function PartnerWorkView({ allowed, month, months, lines }: PartnerWorkData) {
  const t = useT("partnerWork");
  const page = useT("pages").app.partnerWork;
  if (!allowed) {
    return (
      <NoAccess eyebrow={page.eyebrow} heading={page.heading} icon={ICONS.route} title={t.noAccess}>
        {t.noAccessBody}
      </NoAccess>
    );
  }
  if (!month) {
    return (
      <>
        <Topbar eyebrow={page.eyebrow} heading={page.heading} />
        <section style={panelGlass}>
          <EmptyState icon={ICONS.route} title={t.emptyTitle}>
            {t.emptyText}
          </EmptyState>
        </section>
      </>
    );
  }

  return <PartnerWorkBody month={month} months={months} lines={lines} />;
}

function PartnerWorkBody({ month, months, lines }: { month: string; months: string[]; lines: WorkLine[] }) {
  const t = useT("partnerWork");
  const tc = useT("common");
  const page = useT("pages").app.partnerWork;
  const f = useFormat();
  // "November 2026" / "november 2026", for use inside a sentence.
  const monthText = `${f.monthName(+month.slice(5, 7) - 1)} ${month.slice(0, 4)}`;
  const [q, setQ] = useState("");
  const [partner, setPartner] = useState(ALL);
  const [source, setSource] = useState(ALL);
  const [linked, setLinked] = useState<"all" | "linked" | "unlinked">("all");
  const [view, setView] = useState<"lines" | "routes">("routes");

  const partners = [...new Set(lines.map((l) => l.partner))].sort();
  const sources = [...new Set(lines.map((l) => l.source))].sort();
  const filtered = lines.filter(
    (l) =>
      (partner === ALL || l.partner === partner) &&
      (source === ALL || l.source === source) &&
      (linked === "all" || (linked === "linked" ? !!l.driverId : !l.driverId)) &&
      matches(q, l.route, l.driver, l.driverAsWritten, l.activity, l.partner, l.depot, l.note),
  );
  const groups = view === "routes" ? groupByRouteDay(filtered) : [];
  const narrowed = q.trim() !== "" || partner !== ALL || source !== ALL || linked !== "all";
  const clear = () => {
    setQ("");
    setPartner(ALL);
    setSource(ALL);
    setLinked("all");
  };

  const resetKey = `${q}|${partner}|${source}|${linked}|${view}`;
  const linePage = usePagination(filtered, { storageKey: "partner-work", resetKey });
  const groupPage = usePagination(groups, { storageKey: "partner-work", resetKey });

  const routeDays = new Set(lines.map((l) => `${l.partnerId}|${l.date}|${l.route ?? ""}`)).size;
  const unlinked = lines.filter((l) => !l.driverId).length;
  const total = sum(filtered.map((l) => l.amount));

  const empty = {
    icon: ICONS.route,
    title: lines.length === 0 ? t.noneInMonth(monthText) : t.nothingMatches,
    text: lines.length === 0 ? t.pickAnother : t.tryAnother,
    action: narrowed ? <EmptyAction onClick={clear}>{t.clearSearchFilters}</EmptyAction> : undefined,
  };
  const foot = (cols: number, amountCol: number) => (
    <tr style={{ borderTop: "1px solid var(--row-line)", background: "var(--head)", fontWeight: 600 }}>
      <td colSpan={amountCol} style={{ padding: "10px 16px" }}>
        {t.total(narrowed)}
      </td>
      <td style={{ padding: "10px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{eur(total, 2)}</td>
      {cols - amountCol - 1 > 0 && <td colSpan={cols - amountCol - 1} />}
    </tr>
  );

  const tt = useT("table");
  const tw = tt.fields.partner_work;
  const kit = useRowKit<WorkLine>({
    table: "partner_work",
    id: (l) => l.id,
    name: (l) => `${l.route ?? l.partner} · ${f.date(l.date)}`,
    values: (l) => l.raw,
    bulk: {
      csv: [
        { label: t.colDate, value: (l) => l.date },
        { label: capFirst(tt.nouns.partner.one), value: (l) => l.partner },
        { label: capFirst(tt.nouns.depot.one), value: (l) => l.depot },
        { label: t.colRoute, value: (l) => l.route },
        { label: t.colDriver, value: (l) => l.driver },
        { label: tw.driver_name, value: (l) => l.driverAsWritten },
        { label: tw.activity, value: (l) => l.activity },
        { label: tw.vehicle_class, value: (l) => l.vehicleClass },
        { label: tw.hours, value: (l) => l.hours },
        { label: tw.stops, value: (l) => l.stops },
        { label: tw.stops_delivered, value: (l) => l.delivered },
        { label: tw.stops_billable, value: (l) => l.billable },
        { label: tw.quantity, value: (l) => l.quantity },
        { label: tw.rate, value: (l) => l.rate },
        { label: tw.amount, value: (l) => l.amount },
        { label: t.colSource, value: (l) => l.source },
        { label: tw.note, value: (l) => l.note },
      ],
    },
  });

  const lineColumns: Column<WorkLine>[] = [
    { label: t.colDate, field: "work_date", nowrap: true, render: (l) => dateCell(l.date) },
    { label: t.colPartnerDepot, muted: true, render: (l) => [l.partner, l.depot].filter(Boolean).join(" · ") },
    { label: t.colRoute, field: "route", render: (l) => (l.route ? <Mono>{l.route}</Mono> : "—") },
    { label: t.colDriver, render: (l) => <Driver id={l.driverId} name={l.driver} written={l.driverAsWritten} /> },
    { label: t.colWhat, field: "activity", muted: true, render: (l) => [l.activity, l.vehicleClass].filter(Boolean).join(" · ") || "—" },
    { label: t.colHours, field: "hours", align: "right", render: (l) => fmt(l.hours) },
    {
      label: t.colStops,
      field: "stops",
      align: "right",
      render: (l) =>
        l.stops === null ? (
          "—"
        ) : (
          <span title={l.delivered !== null ? t.stopsTip(l.delivered, l.billable) : undefined}>{l.stops}</span>
        ),
    },
    {
      label: t.colQtyRate,
      align: "right",
      muted: true,
      render: (l) => (l.quantity !== null && l.rate !== null ? `${fmt(l.quantity, 3)} × ${money(l.rate)}` : "—"),
    },
    {
      label: t.colAmount,
      field: "amount",
      align: "right",
      render: (l) => <b style={{ color: (l.amount ?? 0) < 0 ? "var(--crit)" : undefined }}>{money(l.amount)}</b>,
    },
    { label: t.colSource, muted: true, render: (l) => l.source },
  ];
  const groupColumns: Column<RouteDay>[] = [
    { label: t.colDate, nowrap: true, render: (g) => dateCell(g.date) },
    { label: t.colPartnerDepot, muted: true, render: (g) => [g.partner, g.depot].filter(Boolean).join(" · ") },
    { label: t.colRoute, render: (g) => (g.route ? <Mono>{g.route}</Mono> : "—") },
    {
      label: t.colDriver,
      render: (g) =>
        g.drivers.length === 0 ? (
          <span style={{ color: "var(--muted)" }}>{t.notGiven}</span>
        ) : (
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {g.drivers.map((d) => (
              <Driver key={d.name} id={d.id} name={d.id ? d.name : null} written={d.name} />
            ))}
          </span>
        ),
    },
    { label: t.colLines, align: "right", muted: true, render: (g) => g.lines },
    { label: t.colHours, align: "right", render: (g) => (g.hours ? fmt(g.hours) : "—") },
    { label: t.colStops, align: "right", render: (g) => (g.stops ? num(g.stops) : "—") },
    {
      label: t.colAmount,
      align: "right",
      render: (g) => (g.paid ? <b>{eur(g.amount, 2)}</b> : <span style={{ color: "var(--muted)" }}>—</span>),
    },
  ];

  return (
    <>
      <Topbar eyebrow={page.eyebrow} heading={page.heading} />
      <StatTiles
        tiles={[
          { label: t.paidIn(monthText), value: eur(sum(lines.map((l) => l.amount))) },
          { label: t.routesDriven, value: routeDays },
          { label: t.drivers, value: new Set(lines.filter((l) => l.driverId).map((l) => l.driverId)).size },
          {
            label: t.unlinkedLines,
            value: unlinked,
            tone: unlinked ? "warn" : undefined,
            onClick: () => setLinked((v) => (v === "unlinked" ? "all" : "unlinked")),
            active: linked === "unlinked",
          },
        ]}
      />
      <Toolbar>
        <MonthPicker month={month} months={months} path="/partner-work" />
        <Select
          variant="pill"
          label={t.show}
          height={40}
          value={view}
          onChange={(v) => setView(v as typeof view)}
          options={[
            { value: "routes", label: t.perRoute },
            { value: "lines", label: t.everyLine },
          ]}
        />
        <SearchBox label={t.search} placeholder={t.searchPlaceholder} height={40} width={220} value={q} onChange={setQ} />
        <Select
          variant="pill"
          label={t.partner}
          height={40}
          value={partner}
          onChange={setPartner}
          options={[{ value: ALL, label: t.allPartners }, ...partners.map((p) => ({ value: p, label: p }))]}
        />
        <Select
          variant="pill"
          label={t.source}
          height={40}
          value={source}
          onChange={setSource}
          options={[{ value: ALL, label: tc.all }, ...sources.map((s) => ({ value: s, label: s }))]}
        />
        <Select
          variant="pill"
          label={t.driver}
          height={40}
          value={linked}
          onChange={(v) => setLinked(v as typeof linked)}
          options={[
            { value: "all", label: tc.all },
            { value: "linked", label: t.linked },
            { value: "unlinked", label: t.notLinked },
          ]}
        />
        {narrowed && <ClearButton onClick={clear}>{tc.clearFilters}</ClearButton>}
      </Toolbar>
      {view === "routes" ? (
        <DataTable
          minWidth={980}
          columns={groupColumns}
          rows={groupPage.rows}
          rowKey={(g) => g.key}
          empty={empty}
          foot={foot(groupColumns.length, 7)}
          footer={<Pagination {...groupPage.bar} noun={t.routesNoun} />}
        />
      ) : (
        <DataTable
          minWidth={1280}
          kit={kit}
          columns={lineColumns}
          rows={linePage.rows}
          all={filtered}
          rowKey={(l) => l.id}
          empty={empty}
          foot={kit.bulk.on ? foot(lineColumns.length + 2, 9) : foot(lineColumns.length + 1, 8)}
          footer={<Pagination {...linePage.bar} noun={t.linesNoun} />}
        />
      )}
    </>
  );
}

/** The linked driver, or the name the partner wrote with a "not linked" note. */
function Driver({ id, name, written }: { id: string | null; name: string | null; written: string | null }) {
  const t = useT("partnerWork");
  if (id && name) return <DriverLink id={id} name={name} />;
  if (!written) return <span style={{ color: "var(--muted)" }}>—</span>;
  return (
    <span title={t.notLinkedTitle}>
      {written} <span style={{ fontSize: 12, color: "var(--warn)" }}>{t.notLinkedNote}</span>
    </span>
  );
}
