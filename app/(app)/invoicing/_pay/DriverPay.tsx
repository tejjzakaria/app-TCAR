"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useMemo, useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Icon, ICONS } from "@/components/Icon";
import { Chip, DataTable, DriverLink, StatTiles, Tabs, Toolbar, type Column, type Tone } from "@/components/ListKit";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { eur } from "@/lib/dates";
import { addSums, sumsOf, type PaySums } from "@/lib/driver-pay";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { matches } from "@/lib/search";
import { toast } from "@/lib/toast";
import { fillMonth, setPayStatus } from "./actions";
import { PayDialog } from "./PayDialog";
import { ENTITIES, type DriverPayData, type PayRow, type PayStatus } from "./types";

type StatusTab = "all" | PayStatus;
const STATUSES: PayStatus[] = ["Draft", "Ready", "Invoiced"];
const TONE: Record<PayStatus, Tone> = { Draft: "neutral", Ready: "info", Invoiced: "ok" };
const money = (v: number) => eur(v, 2);

/**
 * A month of contractor pay: one row per driver and client, with what they
 * earned (their own rates × counts), what comes off, what is left to pay and
 * Team Cargo's margin. Rows are filled from the portal and stay editable until
 * they are invoiced.
 */
export function DriverPay({ data }: { data: DriverPayData }) {
  const t = useT("invoicing").pay;
  const f = useFormat();
  const router = useRouter();
  const [moving, startMove] = useTransition();
  const [busy, setBusy] = useState(false);
  const [entity, setEntity] = useState("all");
  const [tab, setTab] = useState<StatusTab>("all");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const go = (m: string) => startMove(() => router.push(`/invoicing?tab=drivers&month=${m}`, { scroll: false }));
  const monthPick = (
    <span style={{ opacity: moving ? 0.6 : 1 }}>
      <Select
        variant="pill"
        label={t.month}
        height={40}
        value={data.month}
        onChange={go}
        options={data.months.map((m) => ({ value: m, label: f.month(m) }))}
      />
    </span>
  );

  const rows = useMemo(() => (data.available ? data.rows : []), [data]);
  const sums = useMemo(() => new Map(rows.map((r) => [r.id, sumsOf(r)])), [rows]);
  const byEntity = rows.filter((r) => entity === "all" || r.costEntity === entity);
  const shown = byEntity.filter(
    (r) => (tab === "all" || r.status === tab) && matches(q, r.driver, r.company, r.agency, r.partner, r.client, r.route, r.plate),
  );
  const total = addSums(shown.map((r) => sums.get(r.id) as PaySums));
  const drafts = shown.filter((r) => r.status === "Draft");
  const open = rows.find((r) => r.id === openId) ?? null;

  if (!data.available)
    return (
      <>
        <Toolbar>{monthPick}</Toolbar>
        <div style={notice}>
          <strong style={{ display: "block", color: "var(--text)", marginBottom: 2 }}>{t.notAvailable}</strong>
          {t.notAvailableText}
        </div>
      </>
    );

  const fill = async () => {
    setBusy(true);
    const res = await fillMonth(data.month);
    setBusy(false);
    if (res.ok) toast({ text: t.filled(res.written), tone: res.written ? "ok" : "info" });
    else toast({ text: res.error, tone: "crit" });
  };

  const status = async (list: PayRow[], to: PayStatus) => {
    setBusy(true);
    const res = await setPayStatus(
      list.map((r) => r.id),
      to,
    );
    setBusy(false);
    if (res.ok) toast({ text: to === "Ready" ? t.readyDone(list.length) : t.draftDone, tone: "ok" });
    else toast({ text: res.error, tone: "crit" });
  };

  const columns: Column<PayRow>[] = [
    {
      label: t.colDriver,
      card: "main",
      render: (r) => (
        <div style={{ minWidth: 0 }}>
          <DriverLink id={r.driverId} name={r.driver} />
          {(r.company || r.agency) && (
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{[r.company, r.agency].filter(Boolean).join(" · ")}</div>
          )}
        </div>
      ),
    },
    {
      label: t.colClient,
      render: (r) => (
        <div>
          {r.partner ?? r.client ?? <span style={{ color: "var(--muted)" }}>{t.noClient}</span>}
          {r.route && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{r.route}</div>}
        </div>
      ),
    },
    { label: t.pay, align: "right", nowrap: true, render: (r) => <span style={tnum}>{money(sums.get(r.id)!.pay)}</span> },
    {
      label: t.colOff,
      align: "right",
      nowrap: true,
      muted: true,
      render: (r) => {
        const d = sums.get(r.id)!.deductions;
        return <span style={tnum}>{d ? `−${money(d)}` : "—"}</span>;
      },
    },
    {
      label: t.toPay,
      align: "right",
      nowrap: true,
      render: (r) => {
        const v = sums.get(r.id)!.toPay;
        return <strong style={{ ...tnum, color: v < 0 ? "var(--crit)" : "var(--text)" }}>{money(v)}</strong>;
      },
    },
    {
      label: t.margin,
      align: "right",
      nowrap: true,
      render: (r) => {
        const s = sums.get(r.id)!;
        return <span style={{ ...tnum, color: s.margin < 0 ? "var(--crit)" : "var(--text)" }}>{money(s.margin)}</span>;
      },
    },
    {
      label: t.colStatus,
      nowrap: true,
      render: (r) => (
        <Chip tone={TONE[r.status]} dot>
          {t.status[r.status]}
        </Chip>
      ),
    },
    {
      label: <span className="sr-only-tc">{t.dialog.close}</span>,
      align: "right",
      nowrap: true,
      card: "plain",
      render: (r) => {
        const editable = data.canEdit && r.status !== "Invoiced";
        return (
          <span style={{ display: "inline-flex", gap: 6, justifyContent: "flex-end" }}>
            {editable && (
              <button
                type="button"
                className="btn2"
                disabled={busy}
                onClick={() => void status([r], r.status === "Draft" ? "Ready" : "Draft")}
                style={pill}
              >
                {r.status === "Draft" ? t.markReady : t.toDraft}
              </button>
            )}
            <button
              type="button"
              className="btn2"
              onClick={() => setOpenId(r.id)}
              aria-label={editable ? t.edit(r.driver) : t.view(r.driver)}
              title={editable ? t.edit(r.driver) : t.view(r.driver)}
              style={{ ...pill, width: 30, padding: 0, justifyContent: "center" }}
            >
              <Icon d={editable ? ICONS.edit : ICONS.eye} size={14} />
            </button>
          </span>
        );
      },
    },
  ];

  const foot =
    shown.length > 1 ? (
      <tr style={{ borderTop: "2px solid var(--line)", fontWeight: 700 }}>
        <td className="mt-main" style={footTd} colSpan={2}>
          {t.total}
        </td>
        <td data-label={t.pay} style={{ ...footTd, ...tnum, textAlign: "right" }}>
          {money(total.pay)}
        </td>
        <td data-label={t.colOff} style={{ ...footTd, ...tnum, textAlign: "right" }}>
          {total.deductions ? `−${money(total.deductions)}` : "—"}
        </td>
        <td data-label={t.toPay} style={{ ...footTd, ...tnum, textAlign: "right" }}>
          {money(total.toPay)}
        </td>
        <td data-label={t.margin} style={{ ...footTd, ...tnum, textAlign: "right" }}>
          {money(total.margin)}
        </td>
        <td colSpan={2} className="mt-hide" />
      </tr>
    ) : undefined;

  return (
    <>
      <StatTiles
        tiles={[
          { label: t.pay, value: money(total.pay) },
          { label: t.toPay, value: money(total.toPay) },
          { label: t.revenue, value: money(total.revenue) },
          { label: t.margin, value: money(total.margin), tone: total.margin < 0 ? "crit" : undefined },
        ]}
      />

      <Toolbar>
        {monthPick}
        <Select
          variant="pill"
          label={t.entity}
          height={40}
          value={entity}
          onChange={setEntity}
          options={[{ value: "all", label: t.allEntities }, ...ENTITIES.map((e) => ({ value: e, label: e }))]}
        />
        <Tabs
          label={t.statusLabel}
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "all", label: t.all, count: byEntity.length },
            ...STATUSES.map((s) => ({ id: s, label: t.status[s], count: byEntity.filter((r) => r.status === s).length })),
          ]}
        />
        <SearchBox value={q} onChange={setQ} placeholder={t.search} label={t.search} height={40} />
        <span style={{ flex: 1 }} />
        {data.canEdit && drafts.length > 0 && (
          <button type="button" className="btn2" disabled={busy} onClick={() => void status(drafts, "Ready")} style={ghost}>
            {t.readyAll(drafts.length)}
          </button>
        )}
        {data.canEdit && (
          <button
            type="button"
            className="btnl"
            disabled={busy}
            onClick={() => void fill()}
            style={{ ...ghost, border: 0, background: "var(--btn)", color: "#FFFFFF" }}
          >
            <Icon d={ICONS.plus} size={15} />
            {busy ? t.filling : t.fill}
          </button>
        )}
      </Toolbar>

      {data.canEdit && data.missing > 0 && rows.length > 0 && <div style={notice}>{t.missing(data.missing)}</div>}

      <DataTable
        columns={columns}
        rows={shown}
        rowKey={(r) => r.id}
        minWidth={1000}
        foot={foot}
        empty={
          rows.length
            ? { icon: ICONS.search, title: t.noMatch }
            : { icon: ICONS.invoicing, title: t.noRows, text: data.canEdit ? t.noRowsText : undefined }
        }
      />

      {open && (
        <PayDialog
          key={open.id}
          row={open}
          month={data.month}
          partners={data.partners}
          canEdit={data.canEdit}
          canDelete={data.canDelete}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}

const tnum: CSSProperties = { fontVariantNumeric: "tabular-nums" };
const footTd: CSSProperties = { padding: "14px 12px", whiteSpace: "nowrap" };
const notice: CSSProperties = { padding: "12px 16px", borderRadius: 14, background: "var(--chip)", color: "var(--text2)", fontSize: 13.5 };
const pill: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  height: 30,
  padding: "0 12px",
  borderRadius: 99,
  border: "1px solid var(--line-strong)",
  background: "var(--field)",
  color: "var(--text)",
  font: `600 12px ${F.body}`,
  cursor: "pointer",
};
const ghost: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  height: 40,
  padding: "0 16px",
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  font: `600 14px ${F.body}`,
  cursor: "pointer",
};
