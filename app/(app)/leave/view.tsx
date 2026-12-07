"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, type ReactNode } from "react";
import { EmptyAction } from "@/components/EmptyState";
import { ICONS } from "@/components/Icon";
import { ClearButton, DataTable, DriverLink, NoAccess, StatTiles, Toolbar, type Column } from "@/components/ListKit";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { Topbar } from "@/components/Topbar";
import { useRowKit } from "@/components/table/useRowKit";
import { num } from "@/lib/dates";
import { useFormat, useT } from "@/lib/i18n/client";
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

/** Rounded to a tenth of an hour, without "-0" from rounding noise. */
const r1 = (v: number) => Math.round(v * 10) / 10 || 0;
const h = (v: number) => num(r1(v), 1);
/** Over the balance by at least a tenth of an hour. */
const isOver = (p: LeavePart | null) => !!p && r1(p.balance) < 0;
const dash = <span style={{ color: "var(--muted)" }}>—</span>;

/** "160 + 12" (entitled plus carried over, with adjustments in the tooltip). */
function Entitled({ p }: { p: LeavePart | null }) {
  const t = useT("leave");
  if (!p) return dash;
  const extra = p.carried + p.adjustment;
  return (
    <span title={t.entitledTitle(h(p.entitled), h(p.carried), h(p.adjustment))}>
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
  const t = useT("leave");
  const f = useFormat();
  if (!p) return dash;
  const title = p.months
    ?.map((v, i) => (v ? t.monthHours(f.monthShort(i), h(v)) : null))
    .filter(Boolean)
    .join("\n");
  return <span title={title || undefined}>{h(p.taken)}</span>;
}

function Left({ p }: { p: LeavePart | null }) {
  if (!p) return dash;
  return <b style={{ color: isOver(p) ? "var(--crit)" : undefined }}>{h(p.balance)}</b>;
}

// ── View ──────────────────────────────────────────────────────────────────

/** `extra` shows under the table: pending leave and the sick reports from the driver app. */
export function LeaveView({ allowed, balances, thisYear, extra }: LeaveData & { extra?: ReactNode }) {
  const t = useT("leave");
  const tp = useT("pages").app.leave;
  if (!allowed) {
    return (
      <NoAccess eyebrow={tp.eyebrow} heading={tp.heading} icon={ICONS.leave} title={t.noAccessTitle}>
        {t.noAccessBody}
      </NoAccess>
    );
  }
  return <LeaveBody balances={balances} thisYear={thisYear} extra={extra} />;
}

function LeaveBody({ balances, thisYear, extra }: { balances: Balance[]; thisYear: number; extra?: ReactNode }) {
  const t = useT("leave");
  const tp = useT("pages").app.leave;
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

  // A row shows two stored balances (Holiday and ATV, stored kind names); each has its own editor.
  const part = (kind: "holiday" | "atv") => ({
    table: "leave_balances" as const,
    id: (b: Balance) => b[kind]?.id ?? `none:${b.key}`,
    name: (b: Balance) => `${b.driver} · ${kind === "holiday" ? "Holiday" : "ATV"} ${b.year}`,
    values: (b: Balance) => b[kind]?.raw ?? {},
    canEdit: (b: Balance) => !!b[kind]?.id,
    noDelete: true,
  });
  // The ATV editor only: the table's checkboxes and bulk bar come from the holiday kit below.
  const atvKit = useRowKit<Balance>({ ...part("atv"), editLabel: t.editAtv, bulk: false });
  const kit = useRowKit<Balance>({
    ...part("holiday"),
    editLabel: t.editHoliday,
    actions: (b) => (atvKit.editable(b) ? [{ label: t.editAtv, icon: ICONS.leave, onSelect: () => atvKit.openEdit(b) }] : []),
    bulk: {
      // Change field sets the holiday hours; the ATV hours stay one row at a time.
      csv: [
        { label: t.columns.driver, value: (b) => b.driver },
        { label: t.columns.status, value: (b) => b.status },
        { label: t.year, value: (b) => b.year },
        { label: t.columns.holidayEntitled, value: (b) => b.holiday?.entitled ?? null },
        { label: t.csvHolidayTaken, value: (b) => b.holiday?.taken ?? null },
        { label: t.columns.holidayLeft, value: (b) => b.holiday?.balance ?? null },
        { label: t.columns.atvEntitled, value: (b) => b.atv?.entitled ?? null },
        { label: t.csvAtvTaken, value: (b) => b.atv?.taken ?? null },
        { label: t.columns.atvLeft, value: (b) => b.atv?.balance ?? null },
      ],
    },
  });

  const columns: Column<Balance>[] = [
    { label: t.columns.driver, render: (b) => <DriverLink id={b.driverId} name={b.driver} /> },
    { label: t.columns.status, muted: true, render: (b) => b.status || "—" },
    { label: t.columns.holidayEntitled, field: "entitled_hours", align: "right", render: (b) => <Entitled p={b.holiday} /> },
    { label: t.columns.taken, align: "right", muted: true, render: (b) => <Taken p={b.holiday} /> },
    { label: t.columns.holidayLeft, align: "right", render: (b) => <Left p={b.holiday} /> },
    {
      label: t.columns.atvEntitled,
      align: "right",
      render: (b) => atvKit.cell(b, "entitled_hours", <Entitled p={b.atv} />, "right"),
    },
    { label: t.columns.taken, align: "right", muted: true, render: (b) => <Taken p={b.atv} /> },
    { label: t.columns.atvLeft, align: "right", render: (b) => <Left p={b.atv} /> },
  ];

  return (
    <>
      <Topbar eyebrow={tp.eyebrow} heading={tp.heading} />
      <StatTiles
        tiles={[
          { label: t.tiles.withBalance(year), value: inYear.length },
          { label: t.tiles.holidayLeft, value: h(holidayLeft) },
          { label: t.tiles.atvLeft, value: h(atvLeft) },
          {
            label: t.tiles.over,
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
          label={t.year}
          height={40}
          value={year}
          onChange={setYear}
          options={years.map((y) => ({ value: String(y), label: String(y) }))}
        />
        <SearchBox label={t.search} placeholder={t.searchPlaceholder} height={40} width={220} value={q} onChange={setQ} />
        <Select
          variant="pill"
          label={t.show}
          height={40}
          value={show}
          onChange={(v) => setShow(v as typeof show)}
          options={[
            { value: "all", label: t.filter.all },
            { value: "working", label: t.filter.working },
            { value: "over", label: t.filter.over },
            { value: "unused", label: t.filter.unused },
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
        all={rows}
        rowKey={(b) => b.key}
        empty={{
          icon: ICONS.leave,
          title: balances.length === 0 ? t.emptyTitle : t.noMatchTitle,
          text: balances.length === 0 ? t.emptyText : t.noMatchText,
          action: narrowed ? <EmptyAction onClick={clear}>{t.clearAll}</EmptyAction> : undefined,
        }}
        footer={<Pagination {...bar} noun={t.pager} note={t.footerNote} />}
      />
      {extra}
    </>
  );
}
