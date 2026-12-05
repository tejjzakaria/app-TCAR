"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { EmptyAction } from "@/components/EmptyState";
import { ICONS } from "@/components/Icon";
import { ClearButton, DataTable, DriverLink, NoAccess, StatTiles, Toolbar, type Column } from "@/components/ListKit";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { Topbar } from "@/components/Topbar";
import { useRowKit } from "@/components/table/useRowKit";
import { matches } from "@/lib/search";
import type { FieldValue } from "@/lib/tables/types";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

/** One kind of leave (Holiday or ATV) for one driver and year, in hours. */
export type LeavePart = {
  entitled: number;
  carried: number;
  adjustment: number;
  taken: number;
  /** Entitled + carried over + adjustments − taken. */
  balance: number;
  /** Hours taken per month (January first), or null when none were booked. */
  months: number[] | null;
  /** The stored balance row (null when there is none to edit). */
  id: string | null;
  raw: Record<string, FieldValue>;
};
export type Balance = {
  key: string;
  driverId: string;
  driver: string;
  status: string;
  year: number;
  holiday: LeavePart | null;
  atv: LeavePart | null;
};
export type LeaveData = { allowed: boolean; balances: Balance[]; thisYear: number };

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Rounded to a tenth of an hour, without "-0" from rounding noise. */
const r1 = (v: number) => Math.round(v * 10) / 10 || 0;
const h = (v: number) => {
  const x = r1(v);
  return (x < 0 ? "−" : "") + Math.abs(x).toLocaleString("en-US", { maximumFractionDigits: 1 });
};
/** Over the balance by at least a tenth of an hour. */
const isOver = (p: LeavePart | null) => !!p && r1(p.balance) < 0;
const dash = <span style={{ color: "var(--muted)" }}>—</span>;

/** "160 + 12" (entitled plus carried over, with adjustments in the tooltip). */
function Entitled({ p }: { p: LeavePart | null }) {
  if (!p) return dash;
  const extra = p.carried + p.adjustment;
  return (
    <span title={`${h(p.entitled)} h entitled, ${h(p.carried)} h carried over, ${h(p.adjustment)} h adjusted`}>
      {h(p.entitled)}
      {extra ? (
        <span style={{ color: "var(--muted)" }}>
          {" "}
          {extra > 0 ? "+" : "−"} {h(Math.abs(extra))}
        </span>
      ) : null}
    </span>
  );
}

function Taken({ p }: { p: LeavePart | null }) {
  if (!p) return dash;
  const title = p.months
    ?.map((v, i) => (v ? `${MON[i]}: ${h(v)} h` : null))
    .filter(Boolean)
    .join("\n");
  return <span title={title || undefined}>{h(p.taken)}</span>;
}

function Left({ p }: { p: LeavePart | null }) {
  if (!p) return dash;
  return <b style={{ color: isOver(p) ? "var(--crit)" : undefined }}>{h(p.balance)}</b>;
}

// ── View ──────────────────────────────────────────────────────────────────

export function LeaveView({ allowed, balances, thisYear }: LeaveData) {
  if (!allowed) {
    return (
      <NoAccess eyebrow="PEOPLE" heading="Leave" icon={ICONS.leave} title="You have no access to leave balances">
        Holiday and ATV hours are pay data. Someone with full access can give you access in Settings → Team.
      </NoAccess>
    );
  }
  return <LeaveBody balances={balances} thisYear={thisYear} />;
}

function LeaveBody({ balances, thisYear }: { balances: Balance[]; thisYear: number }) {
  const years = [...new Set(balances.map((b) => b.year))].sort((a, b) => b - a);
  const [year, setYear] = useState(String(years.includes(thisYear) ? thisYear : (years[0] ?? thisYear)));
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"all" | "over" | "unused" | "working">("all");

  const inYear = balances.filter((b) => String(b.year) === year);
  const rows = inYear.filter(
    (b) =>
      (show === "all" ||
        (show === "over" && (isOver(b.holiday) || isOver(b.atv))) ||
        (show === "unused" && !!b.holiday && b.holiday.taken === 0 && b.holiday.balance > 0) ||
        (show === "working" && b.status === "Working")) &&
      matches(q, b.driver, b.status),
  );
  const narrowed = q.trim() !== "" || show !== "all";
  const clear = () => {
    setQ("");
    setShow("all");
  };
  const { rows: pageRows, bar } = usePagination(rows, { storageKey: "leave", resetKey: `${year}|${q}|${show}` });

  const holidayLeft = inYear.reduce((t, b) => t + Math.max(0, b.holiday?.balance ?? 0), 0);
  const atvLeft = inYear.reduce((t, b) => t + Math.max(0, b.atv?.balance ?? 0), 0);
  const over = inYear.filter((b) => isOver(b.holiday) || isOver(b.atv)).length;

  // A row shows two stored balances (Holiday and ATV); each has its own editor.
  const part = (kind: "holiday" | "atv") => ({
    table: "leave_balances" as const,
    id: (b: Balance) => b[kind]?.id ?? `none:${b.key}`,
    name: (b: Balance) => `${b.driver} · ${kind === "holiday" ? "Holiday" : "ATV"} ${b.year}`,
    values: (b: Balance) => b[kind]?.raw ?? {},
    canEdit: (b: Balance) => !!b[kind]?.id,
    noDelete: true,
  });
  const atvKit = useRowKit<Balance>({ ...part("atv"), editLabel: "Edit ATV balance" });
  const kit = useRowKit<Balance>({
    ...part("holiday"),
    editLabel: "Edit holiday balance",
    actions: (b) => (atvKit.editable(b) ? [{ label: "Edit ATV balance", icon: ICONS.leave, onSelect: () => atvKit.openEdit(b) }] : []),
  });

  const columns: Column<Balance>[] = [
    { label: "Driver", render: (b) => <DriverLink id={b.driverId} name={b.driver} /> },
    { label: "Status", muted: true, render: (b) => b.status || "—" },
    { label: "Holiday entitled", field: "entitled_hours", align: "right", render: (b) => <Entitled p={b.holiday} /> },
    { label: "Taken", align: "right", muted: true, render: (b) => <Taken p={b.holiday} /> },
    { label: "Holiday left", align: "right", render: (b) => <Left p={b.holiday} /> },
    {
      label: "ATV entitled",
      align: "right",
      render: (b) => atvKit.cell(b, "entitled_hours", <Entitled p={b.atv} />, "right"),
    },
    { label: "Taken", align: "right", muted: true, render: (b) => <Taken p={b.atv} /> },
    { label: "ATV left", align: "right", render: (b) => <Left p={b.atv} /> },
  ];

  return (
    <>
      <Topbar eyebrow="PEOPLE" heading="Leave" />
      <StatTiles
        tiles={[
          { label: `Drivers with a balance in ${year}`, value: inYear.length },
          { label: "Holiday hours left", value: h(holidayLeft) },
          { label: "ATV hours left", value: h(atvLeft) },
          {
            label: "Drivers over their balance",
            value: over,
            tone: over ? "crit" : undefined,
            onClick: () => setShow((s) => (s === "over" ? "all" : "over")),
            active: show === "over",
          },
        ]}
      />
      <Toolbar>
        <Select
          variant="pill"
          label="Year"
          height={40}
          value={year}
          onChange={setYear}
          options={years.map((y) => ({ value: String(y), label: String(y) }))}
        />
        <SearchBox label="Search leave" placeholder="Driver…" height={40} width={220} value={q} onChange={setQ} />
        <Select
          variant="pill"
          label="Show"
          height={40}
          value={show}
          onChange={(v) => setShow(v as typeof show)}
          options={[
            { value: "all", label: "Everyone" },
            { value: "working", label: "Working now" },
            { value: "over", label: "Over their balance" },
            { value: "unused", label: "No holiday taken yet" },
          ]}
        />
        {narrowed && <ClearButton onClick={clear} />}
      </Toolbar>
      {atvKit.dialogs}
      <DataTable
        minWidth={940}
        kit={kit}
        columns={columns}
        rows={pageRows}
        rowKey={(b) => b.key}
        empty={{
          icon: ICONS.leave,
          title: balances.length === 0 ? "No leave balances yet" : "Nothing matches",
          text: balances.length === 0 ? "Holiday and ATV balances from payroll show up here." : "Try another name, or clear the filters.",
          action: narrowed ? <EmptyAction onClick={clear}>Clear search and filters</EmptyAction> : undefined,
        }}
        footer={<Pagination {...bar} noun="drivers" note={<> · Hours. Hover a number for the details.</>} />}
      />
    </>
  );
}
