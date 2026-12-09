"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { EmptyAction } from "@/components/EmptyState";
import { ICONS } from "@/components/Icon";
import {
  Chip,
  ClearButton,
  DataTable,
  DriverLink,
  Mono,
  NoAccess,
  StatTiles,
  Tabs,
  Toolbar,
  dateCell,
  type Column,
  type Tone,
} from "@/components/ListKit";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { useRowKit } from "@/components/table/useRowKit";
import { Topbar } from "@/components/Topbar";
import { eur } from "@/lib/dates";
import { useFormat, useT } from "@/lib/i18n/client";
import { matches } from "@/lib/search";
import type { FieldValue } from "@/lib/tables/types";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type ChargeLine = {
  id: string;
  driverId: string | null;
  driver: string;
  kind: string;
  /** When it happened (or was recorded). */
  date: string | null;
  /** The amount on the fine (or of the charge). */
  amount: number;
  /** The company's administration fee on it, VAT excluded (0 when none). */
  adminFee: number;
  /** What the driver pays: amount + adminFee. */
  total: number;
  /** Taken from pay so far. */
  deducted: number;
  /** Still to deduct; 0 when settled or waived. */
  open: number;
  status: string;
  description: string | null;
  location: string | null;
  reference: string | null;
  plate: string | null;
  settledOn: string | null;
  /** Monthly deductions, oldest first. */
  payments: { month: string; amount: number; deductedOn: string | null }[];
  /** Stored values of the editable fields, for the row editors. */
  raw: Record<string, FieldValue>;
};
export type DeductionsData = { allowed: boolean; charges: ChargeLine[]; year: number };

type DriverTotal = {
  key: string;
  driverId: string | null;
  driver: string;
  count: number;
  amount: number;
  deducted: number;
  open: number;
  last: string | null;
};

const ALL = "all";
const STATUS_TONE: Record<string, Tone> = { Open: "warn", Deducting: "info", Settled: "ok", Waived: "neutral", Disputed: "crit" };
const money = (v: number) => eur(v, 2);

function perDriver(charges: ChargeLine[]): DriverTotal[] {
  const map = new Map<string, DriverTotal>();
  for (const c of charges) {
    const key = c.driverId ?? c.driver;
    let t = map.get(key);
    if (!t) {
      t = { key, driverId: c.driverId, driver: c.driver, count: 0, amount: 0, deducted: 0, open: 0, last: null };
      map.set(key, t);
    }
    t.count += 1;
    t.amount += c.total;
    t.deducted += c.deducted;
    t.open += c.open;
    if (c.date && (!t.last || c.date > t.last)) t.last = c.date;
  }
  return [...map.values()].sort((a, b) => b.open - a.open || a.driver.localeCompare(b.driver));
}

// ── View ──────────────────────────────────────────────────────────────────

export function DeductionsView({ allowed, charges, year }: DeductionsData) {
  const t = useT("deductions");
  const page = useT("pages").app.deductions;
  if (!allowed) {
    return (
      <NoAccess eyebrow={page.eyebrow} heading={page.heading} icon={ICONS.deductions} title={t.noAccess}>
        {t.noAccessBody}
      </NoAccess>
    );
  }
  return <DeductionsBody charges={charges} year={year} />;
}

function DeductionsBody({ charges, year }: { charges: ChargeLine[]; year: number }) {
  const t = useT("deductions");
  const tc = useT("common");
  const page = useT("pages").app.deductions;
  const f = useFormat();
  const [tab, setTab] = useState<"charges" | "drivers">("charges");
  const [q, setQ] = useState("");
  const [state, setState] = useState<"all" | "open" | "done" | string>("all");
  const [kind, setKind] = useState(ALL);
  const [period, setPeriod] = useState(ALL);

  const kinds = [...new Set(charges.map((c) => c.kind))].sort();
  const statuses = [...new Set(charges.map((c) => c.status))].sort();
  const years = [...new Set(charges.map((c) => c.date?.slice(0, 4)).filter((y): y is string => !!y))].sort().reverse();

  const filtered = charges.filter(
    (c) =>
      (state === "all" || (state === "open" ? c.open > 0 : state === "done" ? c.open === 0 : c.status === state)) &&
      (kind === ALL || c.kind === kind) &&
      (period === ALL || c.date?.startsWith(period)) &&
      matches(q, c.driver, c.kind, c.description, c.location, c.reference, c.plate, c.status),
  );
  const drivers = perDriver(filtered);
  const narrowed = q.trim() !== "" || state !== "all" || kind !== ALL || period !== ALL;
  const clear = () => {
    setQ("");
    setState("all");
    setKind(ALL);
    setPeriod(ALL);
  };
  const resetKey = `${q}|${state}|${kind}|${period}|${tab}`;
  const chargePage = usePagination(filtered, { storageKey: "deductions", resetKey });
  const driverPage = usePagination(drivers, { storageKey: "deductions-drivers", resetKey });

  const open = charges.reduce((sum, c) => sum + c.open, 0);
  const openCount = charges.filter((c) => c.open > 0).length;
  const deductedThisYear = charges
    .flatMap((c) => c.payments)
    .filter((p) => p.month.startsWith(String(year)))
    .reduce((sum, p) => sum + p.amount, 0);
  const driversOpen = new Set(charges.filter((c) => c.open > 0).map((c) => c.driverId ?? c.driver)).size;
  const sums = {
    amount: filtered.reduce((sum, c) => sum + c.total, 0),
    deducted: filtered.reduce((sum, c) => sum + c.deducted, 0),
    open: filtered.reduce((sum, c) => sum + c.open, 0),
  };

  const totalRow = (lead: number, tail: number) => (
    <tr style={{ borderTop: "1px solid var(--row-line)", background: "var(--head)", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
      <td colSpan={lead} style={{ padding: "10px 16px" }}>
        {t.total(narrowed)}
      </td>
      <td style={{ padding: "10px 8px", textAlign: "right" }}>{money(sums.amount)}</td>
      <td style={{ padding: "10px 8px", textAlign: "right" }}>{money(sums.deducted)}</td>
      <td style={{ padding: "10px 8px", textAlign: "right", color: sums.open ? "var(--warn)" : undefined }}>{money(sums.open)}</td>
      {tail > 0 && <td colSpan={tail} />}
    </tr>
  );

  const tf = useT("table").fields.driver_charges;
  const kit = useRowKit<ChargeLine>({
    table: "driver_charges",
    id: (c) => c.id,
    name: (c) => `${c.kind} · ${c.driver}`,
    values: (c) => c.raw,
    bulk: {
      csv: [
        { label: t.colDate, value: (c) => c.date },
        { label: t.colDriver, value: (c) => c.driver },
        { label: t.colKind, value: (c) => c.kind },
        { label: tf.description, value: (c) => c.description },
        { label: tf.location, value: (c) => c.location },
        { label: tf.reference, value: (c) => c.reference },
        { label: tf.plate, value: (c) => c.plate },
        { label: t.csvFine, value: (c) => c.amount },
        { label: t.csvAdminFee, value: (c) => c.adminFee },
        { label: t.csvTotal, value: (c) => c.total },
        { label: t.colDeducted, value: (c) => c.deducted },
        { label: t.colOpen, value: (c) => c.open },
        { label: t.colStatus, value: (c) => c.status },
        { label: tf.settled_on, value: (c) => c.settledOn },
      ],
    },
  });

  const chargeColumns: Column<ChargeLine>[] = [
    { label: t.colDate, field: "occurred_on", nowrap: true, render: (c) => dateCell(c.date) },
    { label: t.colDriver, card: "main", render: (c) => <DriverLink id={c.driverId} name={c.driver} /> },
    { label: t.colKind, field: "kind", render: (c) => c.kind },
    {
      label: t.colWhat,
      field: "description",
      render: (c) => {
        const text = c.description ?? "";
        return (
          <span style={{ display: "flex", flexDirection: "column", gap: 3, maxWidth: 380 }}>
            {text && (
              <span
                title={text.length > 90 ? text : undefined}
                style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--text2)" }}
              >
                {text}
              </span>
            )}
            <span style={{ fontSize: 12, color: "var(--muted)", display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {c.plate && <Mono>{c.plate}</Mono>}
              {[c.location, c.reference && t.reference(c.reference)].filter(Boolean).join(" · ")}
            </span>
          </span>
        );
      },
    },
    {
      label: t.colAmount,
      field: "amount",
      align: "right",
      render: (c) =>
        c.adminFee ? (
          <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
            <span>{money(c.total)}</span>
            <span style={{ fontSize: 11, color: "var(--muted)", whiteSpace: "nowrap" }}>
              {t.withFee(money(c.amount), money(c.adminFee))}
            </span>
          </span>
        ) : (
          money(c.amount)
        ),
    },
    {
      label: t.colDeducted,
      align: "right",
      render: (c) =>
        c.deducted ? (
          <span title={c.payments.map((p) => `${f.month(p.month)}: ${money(p.amount)}`).join("\n")} style={{ color: "var(--text2)" }}>
            {money(c.deducted)}
          </span>
        ) : (
          <span style={{ color: "var(--muted)" }}>—</span>
        ),
    },
    {
      label: t.colOpen,
      align: "right",
      render: (c) => (c.open ? <b style={{ color: "var(--warn)" }}>{money(c.open)}</b> : <span style={{ color: "var(--muted)" }}>—</span>),
    },
    { label: t.colStatus, field: "status", render: (c) => <Chip tone={STATUS_TONE[c.status] ?? "neutral"}>{c.status}</Chip> },
  ];
  const driverColumns: Column<DriverTotal>[] = [
    { label: t.colDriver, render: (d) => <DriverLink id={d.driverId} name={d.driver} /> },
    { label: t.colCharges, align: "right", muted: true, render: (d) => d.count },
    { label: t.colLast, nowrap: true, muted: true, render: (d) => dateCell(d.last) },
    { label: t.colAmount, align: "right", render: (d) => money(d.amount) },
    { label: t.colDeducted, align: "right", muted: true, render: (d) => money(d.deducted) },
    {
      label: t.colOpen,
      align: "right",
      render: (d) => (d.open ? <b style={{ color: "var(--warn)" }}>{money(d.open)}</b> : <span style={{ color: "var(--muted)" }}>—</span>),
    },
  ];
  const empty = {
    icon: ICONS.deductions,
    title: charges.length === 0 ? t.emptyTitle : t.nothingMatches,
    text: charges.length === 0 ? t.emptyText : t.tryAnother,
    action: narrowed ? <EmptyAction onClick={clear}>{t.clearSearchFilters}</EmptyAction> : undefined,
  };

  return (
    <>
      <Topbar eyebrow={page.eyebrow} heading={page.heading} />
      <StatTiles
        tiles={[
          {
            label: t.stillToDeduct,
            value: eur(open),
            tone: open ? "warn" : undefined,
            onClick: () => setState((s) => (s === "open" ? "all" : "open")),
            active: state === "open",
          },
          { label: t.openCharges, value: openCount },
          { label: t.deductedIn(year), value: eur(deductedThisYear) },
          { label: t.driversOpen, value: driversOpen },
        ]}
      />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <Tabs
          label={page.heading}
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "charges", label: t.tabCharges, count: filtered.length },
            { id: "drivers", label: t.tabDrivers, count: drivers.length },
          ]}
        />
        <Toolbar>
          <SearchBox label={t.search} placeholder={t.searchPlaceholder} height={40} width={230} value={q} onChange={setQ} />
          <Select
            variant="pill"
            label={t.status}
            height={40}
            value={state}
            onChange={setState}
            options={[
              { value: "all", label: tc.all },
              { value: "open", label: t.stillOpen },
              { value: "done", label: t.paidOff },
              ...statuses.map((s) => ({ value: s, label: s, group: t.exactStatus })),
            ]}
          />
          <Select
            variant="pill"
            label={t.kind}
            height={40}
            value={kind}
            onChange={setKind}
            options={[{ value: ALL, label: tc.all }, ...kinds.map((k) => ({ value: k, label: k }))]}
          />
          <Select
            variant="pill"
            label={t.year}
            height={40}
            value={period}
            onChange={setPeriod}
            options={[{ value: ALL, label: tc.all }, ...years.map((y) => ({ value: y, label: y }))]}
          />
          {narrowed && <ClearButton onClick={clear}>{tc.clearFilters}</ClearButton>}
        </Toolbar>
      </div>
      {tab === "charges" ? (
        <DataTable
          minWidth={1120}
          kit={kit}
          columns={chargeColumns}
          rows={chargePage.rows}
          all={filtered}
          rowKey={(c) => c.id}
          empty={empty}
          foot={totalRow(kit.bulk.on ? 5 : 4, 2)}
          footer={<Pagination {...chargePage.bar} noun={t.chargesNoun} />}
        />
      ) : (
        <DataTable
          minWidth={780}
          columns={driverColumns}
          rows={driverPage.rows}
          rowKey={(d) => d.key}
          empty={empty}
          foot={totalRow(3, 0)}
          footer={<Pagination {...driverPage.bar} noun={t.driversNoun} />}
        />
      )}
    </>
  );
}
