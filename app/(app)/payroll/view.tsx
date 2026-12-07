"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { saveRow } from "@/app/(app)/rows";
import { EmptyAction } from "@/components/EmptyState";
import { Icon, ICONS } from "@/components/Icon";
import { Chip, ClearButton, DataTable, Mono, NoAccess, StatTiles, Toolbar, dateCell, type Column, type Tone } from "@/components/ListKit";
import { Pagination, usePagination } from "@/components/Pagination";
import { Select } from "@/components/Select";
import { EditRowDialog, type EditField } from "@/components/table/EditRowDialog";
import { useRowKit, type RowAction } from "@/components/table/useRowKit";
import { Topbar } from "@/components/Topbar";
import { todayIso } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { fieldDef } from "@/lib/tables/registry";
import type { FieldDef, FieldValue } from "@/lib/tables/types";
import { toast } from "@/lib/toast";
import { addPayrollPeriod } from "./actions";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type PeriodLine = {
  id: string;
  employer: string;
  adpClientNumber: string | null;
  year: number;
  period: number;
  startsOn: string;
  endsOn: string;
  /** Open, Exported or Closed (stored values). */
  status: string;
  exportedAt: string | null;
  /** Pay lines in the period. */
  lines: number;
  /** Stored values of the editable fields, for the row editors. */
  raw: Record<string, FieldValue>;
};
export type NewPeriodDefaults = {
  employer: string;
  adpClientNumber: string | null;
  year: number;
  period: number;
  startsOn: string | null;
  endsOn: string | null;
};
export type PayrollData = { allowed: boolean; periods: PeriodLine[]; today: string; defaults: NewPeriodDefaults | null };

const ALL = "all";
const STATUS_TONE: Record<string, Tone> = { Open: "warn", Exported: "info", Closed: "ok" };
const paid = (p: PeriodLine) => p.status === "Exported" || p.status === "Closed";
/** A moment as its date in Amsterdam. */
const nlDay = (ts: string) => todayIso(new Date(ts));

// ── View ──────────────────────────────────────────────────────────────────

export function PayrollView({ allowed, periods, today, defaults }: PayrollData) {
  const t = useT("payroll");
  const page = useT("pages").app.payroll;
  if (!allowed) {
    return (
      <NoAccess eyebrow={page.eyebrow} heading={page.heading} icon={ICONS.payroll} title={t.noAccess}>
        {t.noAccessBody}
      </NoAccess>
    );
  }
  return <PayrollBody periods={periods} today={today} defaults={defaults} />;
}

function PayrollBody({ periods, today, defaults }: { periods: PeriodLine[]; today: string; defaults: NewPeriodDefaults | null }) {
  const t = useT("payroll");
  const tc = useT("common");
  const tt = useT("table");
  const page = useT("pages").app.payroll;
  const f = useFormat();
  const [status, setStatus] = useState(ALL);
  const [year, setYear] = useState(ALL);
  const [adding, setAdding] = useState(false);

  const name = (p: PeriodLine) => t.periodName(p.year, p.period);
  const years = [...new Set(periods.map((p) => String(p.year)))].sort().reverse();
  const filtered = periods.filter((p) => (status === ALL || p.status === status) && (year === ALL || String(p.year) === year));
  const narrowed = status !== ALL || year !== ALL;
  const clear = () => {
    setStatus(ALL);
    setYear(ALL);
  };
  const pager = usePagination(filtered, { storageKey: "payroll", resetKey: `${status}|${year}` });

  const current = periods.find((p) => p.startsOn <= today && p.endsOn >= today) ?? null;
  const lastExport = periods.reduce<string | null>((a, p) => (p.exportedAt && (!a || p.exportedAt > a) ? p.exportedAt : a), null);
  const paidUntil = periods.filter(paid).reduce<string | null>((a, p) => (!a || p.endsOn > a ? p.endsOn : a), null);

  const setStatusOf = async (p: PeriodLine, next: "Open" | "Exported" | "Closed") => {
    const r = await saveRow("payroll_periods", p.id, { status: next });
    toast(r.ok ? { text: t.saved(name(p)) } : { tone: "crit", text: r.error });
  };

  const kit = useRowKit<PeriodLine>({
    table: "payroll_periods",
    id: (p) => p.id,
    name,
    values: (p) => p.raw,
    actions: (p): RowAction[] =>
      p.status === "Open"
        ? [{ label: t.markExported, icon: ICONS.check, onSelect: () => void setStatusOf(p, "Exported") }]
        : p.status === "Exported"
          ? [
              { label: t.close, icon: ICONS.lock, onSelect: () => void setStatusOf(p, "Closed") },
              { label: t.reopen, onSelect: () => void setStatusOf(p, "Open") },
            ]
          : [{ label: t.reopen, onSelect: () => void setStatusOf(p, "Open") }],
  });

  const columns: Column<PeriodLine>[] = [
    {
      label: t.colPeriod,
      card: "main",
      nowrap: true,
      render: (p) => (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
          {name(p)}
          {current?.id === p.id && <Chip tone="info">{t.tileCurrent}</Chip>}
        </span>
      ),
    },
    {
      label: t.colEmployer,
      field: "employer",
      render: (p) => (
        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {p.employer}
          {p.adpClientNumber && (
            <span style={{ fontSize: 12, color: "var(--muted)" }}>
              ADP <Mono>{p.adpClientNumber}</Mono>
            </span>
          )}
        </span>
      ),
    },
    { label: tt.fields.payroll_periods.starts_on, field: "starts_on", nowrap: true, render: (p) => dateCell(p.startsOn) },
    { label: tt.fields.payroll_periods.ends_on, field: "ends_on", nowrap: true, render: (p) => dateCell(p.endsOn) },
    { label: t.colStatus, field: "status", render: (p) => <Chip tone={STATUS_TONE[p.status] ?? "neutral"}>{p.status}</Chip> },
    { label: t.colExported, nowrap: true, muted: true, render: (p) => (p.exportedAt ? f.date(nlDay(p.exportedAt)) : t.none) },
    { label: t.colLines, align: "right", muted: true, render: (p) => f.num(p.lines) },
  ];

  const empty = {
    icon: ICONS.payroll,
    title: periods.length === 0 ? t.emptyTitle : t.nothingMatches,
    text: periods.length === 0 ? t.emptyText : t.tryAnother,
    action: narrowed ? <EmptyAction onClick={clear}>{t.clearFilters}</EmptyAction> : undefined,
  };

  return (
    <>
      <Topbar eyebrow={page.eyebrow} heading={page.heading} />
      <StatTiles
        tiles={[
          {
            label: t.tileOpen,
            value: periods.filter((p) => p.status === "Open").length,
            onClick: () => setStatus((s) => (s === "Open" ? ALL : "Open")),
            active: status === "Open",
          },
          { label: t.tileCurrent, value: current ? t.periodTile(current.year, current.period) : t.none },
          { label: t.tileLastExported, value: lastExport ? f.date(nlDay(lastExport)) : t.none },
          { label: t.tilePaidUntil, value: paidUntil ? f.date(paidUntil) : t.none },
        ]}
      />
      <p style={{ margin: 0, fontSize: 13, color: "var(--text2)", maxWidth: 760 }}>{t.explainer}</p>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <Toolbar>
          <Select
            variant="pill"
            label={t.status}
            height={40}
            value={status}
            onChange={setStatus}
            options={[{ value: ALL, label: tc.all }, ...["Open", "Exported", "Closed"].map((s) => ({ value: s, label: s }))]}
          />
          <Select
            variant="pill"
            label={t.yearFilter}
            height={40}
            value={year}
            onChange={setYear}
            options={[{ value: ALL, label: tc.all }, ...years.map((y) => ({ value: y, label: y }))]}
          />
          {narrowed && <ClearButton onClick={clear}>{tc.clearFilters}</ClearButton>}
        </Toolbar>
        {kit.mayEdit && defaults && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            style={{
              height: 40,
              padding: "0 16px",
              borderRadius: 12,
              border: 0,
              background: "var(--btn)",
              color: "#fff",
              font: `600 14px ${F.body}`,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Icon d={ICONS.plus} size={16} />
            {t.newPeriod}
          </button>
        )}
      </div>
      <DataTable
        minWidth={980}
        kit={kit}
        columns={columns}
        rows={pager.rows}
        all={filtered}
        rowKey={(p) => p.id}
        empty={empty}
        footer={<Pagination {...pager.bar} noun={t.periodsNoun} />}
      />
      {adding && defaults && <NewPeriodDialog defaults={defaults} onClose={() => setAdding(false)} />}
    </>
  );
}

/** Adds a period, filled in with the one after the latest. */
function NewPeriodDialog({ defaults, onClose }: { defaults: NewPeriodDefaults; onClose: () => void }) {
  const t = useT("payroll");
  const tt = useT("table");
  const tc = useT("common");
  const field = (key: string) => fieldDef(tt, "payroll_periods", key)!;
  const yearDef: FieldDef = { kind: "number", int: true, min: 2000, max: 2100, required: true, label: t.year };
  const periodDef: FieldDef = { kind: "number", int: true, min: 1, max: 13, required: true, label: t.period };
  const fields: EditField[] = [
    { key: "year", def: yearDef, value: defaults.year },
    { key: "period", def: periodDef, value: defaults.period },
    { key: "starts_on", def: field("starts_on"), value: defaults.startsOn },
    { key: "ends_on", def: field("ends_on"), value: defaults.endsOn },
    { key: "employer", def: field("employer"), value: defaults.employer },
    { key: "adp_client_number", def: field("adp_client_number"), value: defaults.adpClientNumber },
    { key: "status", def: field("status"), value: "Open" },
  ];
  return (
    <EditRowDialog
      title={t.newPeriodTitle}
      fields={fields}
      submitAll
      submitLabel={tc.add}
      onClose={onClose}
      onSave={async (values) => {
        const r = await addPayrollPeriod({
          employer: values.employer,
          adp_client_number: values.adp_client_number,
          year: values.year,
          period: values.period,
          starts_on: values.starts_on,
          ends_on: values.ends_on,
          status: values.status,
        });
        if (!r.ok) return { error: r.error, field: r.field };
        toast({ text: t.added(t.periodName(Number(values.year), Number(values.period))) });
        return null;
      }}
    />
  );
}
