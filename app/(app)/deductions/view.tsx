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
import { monthLabel } from "@/lib/months";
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
  amount: number;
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
    t.amount += c.amount;
    t.deducted += c.deducted;
    t.open += c.open;
    if (c.date && (!t.last || c.date > t.last)) t.last = c.date;
  }
  return [...map.values()].sort((a, b) => b.open - a.open || a.driver.localeCompare(b.driver));
}

// ── View ──────────────────────────────────────────────────────────────────

export function DeductionsView({ allowed, charges, year }: DeductionsData) {
  if (!allowed) {
    return (
      <NoAccess eyebrow="ADMIN" heading="Deductions" icon={ICONS.deductions} title="You have no access to deductions">
        Fines and damage passed on to drivers are pay data. Someone with full access can give you access in Settings → Team.
      </NoAccess>
    );
  }
  return <DeductionsBody charges={charges} year={year} />;
}

function DeductionsBody({ charges, year }: { charges: ChargeLine[]; year: number }) {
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

  const open = charges.reduce((t, c) => t + c.open, 0);
  const openCount = charges.filter((c) => c.open > 0).length;
  const deductedThisYear = charges
    .flatMap((c) => c.payments)
    .filter((p) => p.month.startsWith(String(year)))
    .reduce((t, p) => t + p.amount, 0);
  const driversOpen = new Set(charges.filter((c) => c.open > 0).map((c) => c.driverId ?? c.driver)).size;
  const sums = {
    amount: filtered.reduce((t, c) => t + c.amount, 0),
    deducted: filtered.reduce((t, c) => t + c.deducted, 0),
    open: filtered.reduce((t, c) => t + c.open, 0),
  };

  const totalRow = (lead: number, tail: number) => (
    <tr style={{ borderTop: "1px solid var(--row-line)", background: "var(--head)", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
      <td colSpan={lead} style={{ padding: "10px 16px" }}>
        Total{narrowed ? " for these filters" : ""}
      </td>
      <td style={{ padding: "10px 8px", textAlign: "right" }}>{money(sums.amount)}</td>
      <td style={{ padding: "10px 8px", textAlign: "right" }}>{money(sums.deducted)}</td>
      <td style={{ padding: "10px 8px", textAlign: "right", color: sums.open ? "var(--warn)" : undefined }}>{money(sums.open)}</td>
      {tail > 0 && <td colSpan={tail} />}
    </tr>
  );

  const kit = useRowKit<ChargeLine>({
    table: "driver_charges",
    id: (c) => c.id,
    name: (c) => `${c.kind} · ${c.driver}`,
    values: (c) => c.raw,
  });

  const chargeColumns: Column<ChargeLine>[] = [
    { label: "Date", field: "occurred_on", nowrap: true, render: (c) => dateCell(c.date) },
    { label: "Driver", render: (c) => <DriverLink id={c.driverId} name={c.driver} /> },
    { label: "Kind", field: "kind", render: (c) => c.kind },
    {
      label: "What happened",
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
              {[c.location, c.reference && `Ref. ${c.reference}`].filter(Boolean).join(" · ")}
            </span>
          </span>
        );
      },
    },
    { label: "Amount", field: "amount", align: "right", render: (c) => money(c.amount) },
    {
      label: "Deducted",
      align: "right",
      render: (c) =>
        c.deducted ? (
          <span title={c.payments.map((p) => `${monthLabel(p.month)}: ${money(p.amount)}`).join("\n")} style={{ color: "var(--text2)" }}>
            {money(c.deducted)}
          </span>
        ) : (
          <span style={{ color: "var(--muted)" }}>—</span>
        ),
    },
    {
      label: "Still open",
      align: "right",
      render: (c) => (c.open ? <b style={{ color: "var(--warn)" }}>{money(c.open)}</b> : <span style={{ color: "var(--muted)" }}>—</span>),
    },
    { label: "Status", field: "status", render: (c) => <Chip tone={STATUS_TONE[c.status] ?? "neutral"}>{c.status}</Chip> },
  ];
  const driverColumns: Column<DriverTotal>[] = [
    { label: "Driver", render: (d) => <DriverLink id={d.driverId} name={d.driver} /> },
    { label: "Charges", align: "right", muted: true, render: (d) => d.count },
    { label: "Last one", nowrap: true, muted: true, render: (d) => dateCell(d.last) },
    { label: "Amount", align: "right", render: (d) => money(d.amount) },
    { label: "Deducted", align: "right", muted: true, render: (d) => money(d.deducted) },
    {
      label: "Still open",
      align: "right",
      render: (d) => (d.open ? <b style={{ color: "var(--warn)" }}>{money(d.open)}</b> : <span style={{ color: "var(--muted)" }}>—</span>),
    },
  ];
  const empty = {
    icon: ICONS.deductions,
    title: charges.length === 0 ? "No fines or damage yet" : "Nothing matches",
    text:
      charges.length === 0
        ? "Fines, damage and other charges passed on to drivers show up here."
        : "Try another name or reference, or clear the filters.",
    action: narrowed ? <EmptyAction onClick={clear}>Clear search and filters</EmptyAction> : undefined,
  };

  return (
    <>
      <Topbar eyebrow="ADMIN" heading="Deductions" />
      <StatTiles
        tiles={[
          {
            label: "Still to deduct",
            value: eur(open),
            tone: open ? "warn" : undefined,
            onClick: () => setState((s) => (s === "open" ? "all" : "open")),
            active: state === "open",
          },
          { label: "Open charges", value: openCount },
          { label: `Deducted from pay in ${year}`, value: eur(deductedThisYear) },
          { label: "Drivers with something open", value: driversOpen },
        ]}
      />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <Tabs
          label="Deductions"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "charges", label: "Charges", count: filtered.length },
            { id: "drivers", label: "Per driver", count: drivers.length },
          ]}
        />
        <Toolbar>
          <SearchBox label="Search deductions" placeholder="Driver, plate, reference…" height={40} width={230} value={q} onChange={setQ} />
          <Select
            variant="pill"
            label="Status"
            height={40}
            value={state}
            onChange={setState}
            options={[
              { value: "all", label: "All" },
              { value: "open", label: "Still open" },
              { value: "done", label: "Paid off or waived" },
              ...statuses.map((s) => ({ value: s, label: s, group: "Exact status" })),
            ]}
          />
          <Select
            variant="pill"
            label="Kind"
            height={40}
            value={kind}
            onChange={setKind}
            options={[{ value: ALL, label: "All" }, ...kinds.map((k) => ({ value: k, label: k }))]}
          />
          <Select
            variant="pill"
            label="Year"
            height={40}
            value={period}
            onChange={setPeriod}
            options={[{ value: ALL, label: "All" }, ...years.map((y) => ({ value: y, label: y }))]}
          />
          {narrowed && <ClearButton onClick={clear} />}
        </Toolbar>
      </div>
      {tab === "charges" ? (
        <DataTable
          minWidth={1120}
          kit={kit}
          columns={chargeColumns}
          rows={chargePage.rows}
          rowKey={(c) => c.id}
          empty={empty}
          foot={totalRow(4, 2)}
          footer={<Pagination {...chargePage.bar} noun="charges" />}
        />
      ) : (
        <DataTable
          minWidth={780}
          columns={driverColumns}
          rows={driverPage.rows}
          rowKey={(d) => d.key}
          empty={empty}
          foot={totalRow(3, 0)}
          footer={<Pagination {...driverPage.bar} noun="drivers" />}
        />
      )}
    </>
  );
}
