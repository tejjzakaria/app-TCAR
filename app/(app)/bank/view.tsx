"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { EmptyAction, EmptyState } from "@/components/EmptyState";
import { ICONS } from "@/components/Icon";
import {
  ClearButton,
  DataTable,
  MonthPicker,
  Mono,
  NoAccess,
  StatTiles,
  Toolbar,
  dateCell,
  panelGlass,
  type Column,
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

export type Transaction = {
  id: string;
  /** The company account, masked to its last four characters. */
  account: string;
  currency: string;
  date: string;
  valueOn: string | null;
  /** Positive in, negative out. */
  amount: number;
  balanceAfter: number | null;
  description: string | null;
  /** The partner that paid, once matched. */
  partnerId: string | null;
  partner: string | null;
  /** The partner's settlement week it pays. */
  periodEnd: string | null;
  invoice: string | null;
  /** Stored values of the editable fields, for the row editors. */
  raw: Record<string, FieldValue>;
};
export type BankData = {
  allowed: boolean;
  /** "YYYY-MM" shown, or null when there are no transactions at all. */
  month: string | null;
  months: string[];
  transactions: Transaction[];
  /** Balance at the end of the month, per account. */
  closing: { account: string; balance: number }[];
};

/**
 * Bank exports write SEPA details as "/TRTP/…/NAME/…/REMI/…". Picks out who
 * it was with and the payment reference; other text is shown as it is.
 */
function readSepa(desc: string | null): { name: string | null; text: string } {
  if (!desc) return { name: null, text: "—" };
  if (!desc.startsWith("/")) return { name: null, text: desc };
  const parts: Record<string, string> = {};
  const re = /\/(TRTP|CSID|NAME|MARF|REMI|IBAN|BIC|EREF|ORDP|ID|SVCL|PURP|ISDT|RTRN|BENM|CNTP)\//g;
  const hits = [...desc.matchAll(re)];
  hits.forEach((m, i) => {
    const start = m.index! + m[0].length;
    const end = i + 1 < hits.length ? hits[i + 1].index! : desc.length;
    parts[m[1]] ??= desc.slice(start, end).replace(/\/+$/, "").trim();
  });
  const text = parts.REMI || parts.TRTP || desc;
  return { name: parts.NAME || null, text };
}

const ALL = "all";
const money = (v: number) => eur(v, 2);

// ── View ──────────────────────────────────────────────────────────────────

export function BankView({ allowed, month, months, transactions, closing }: BankData) {
  const t = useT("bank");
  const page = useT("pages").app.bank;
  if (!allowed) {
    return (
      <NoAccess eyebrow={page.eyebrow} heading={page.heading} icon={ICONS.bank} title={t.noAccess}>
        {t.noAccessBody}
      </NoAccess>
    );
  }
  if (!month) {
    return (
      <>
        <Topbar eyebrow={page.eyebrow} heading={page.heading} />
        <section style={panelGlass}>
          <EmptyState icon={ICONS.bank} title={t.emptyTitle}>
            {t.emptyText}
          </EmptyState>
        </section>
      </>
    );
  }
  return <BankBody month={month} months={months} transactions={transactions} closing={closing} />;
}

function BankBody({
  month,
  months,
  transactions,
  closing,
}: {
  month: string;
  months: string[];
  transactions: Transaction[];
  closing: BankData["closing"];
}) {
  const t = useT("bank");
  const tc = useT("common");
  const page = useT("pages").app.bank;
  const f = useFormat();
  // "November 2026" / "november 2026", for use inside a sentence.
  const monthText = `${f.monthName(+month.slice(5, 7) - 1)} ${month.slice(0, 4)}`;
  const [q, setQ] = useState("");
  const [direction, setDirection] = useState<"all" | "in" | "out">("all");
  const [account, setAccount] = useState(ALL);
  const [partner, setPartner] = useState(ALL);

  const accounts = [...new Set(transactions.map((t) => t.account))].sort();
  const partners = [...new Set(transactions.map((t) => t.partner).filter((p): p is string => !!p))].sort();
  const rows = transactions.filter(
    (t) =>
      (direction === "all" || (direction === "in" ? t.amount > 0 : t.amount < 0)) &&
      (account === ALL || t.account === account) &&
      (partner === ALL || (partner === "none" ? !t.partner : t.partner === partner)) &&
      matches(q, t.description, t.partner, t.invoice, t.amount.toFixed(2)),
  );
  const narrowed = q.trim() !== "" || direction !== "all" || account !== ALL || partner !== ALL;
  const clear = () => {
    setQ("");
    setDirection("all");
    setAccount(ALL);
    setPartner(ALL);
  };
  const { rows: pageRows, bar } = usePagination(rows, { storageKey: "bank", resetKey: `${q}|${direction}|${account}|${partner}` });

  const moneyIn = transactions.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const moneyOut = transactions.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0);
  const shownSum = rows.reduce((s, t) => s + t.amount, 0);
  const closingTotal = closing.reduce((s, c) => s + c.balance, 0);

  const kit = useRowKit<Transaction>({
    table: "bank_transactions",
    id: (t) => t.id,
    name: (x) => `${f.date(x.date)} · ${x.amount > 0 ? "+" : ""}${money(x.amount)}`,
    values: (t) => t.raw,
    bulk: {
      csv: [
        { label: t.colDate, value: (x) => x.date },
        { label: t.csvValueDate, value: (x) => x.valueOn },
        { label: t.colAccount, value: (x) => x.account },
        { label: t.colDescription, value: (x) => x.description },
        { label: t.colAmount, value: (x) => x.amount },
        { label: t.csvCurrency, value: (x) => x.currency },
        { label: t.colBalanceAfter, value: (x) => x.balanceAfter },
        { label: t.colPartner, value: (x) => x.partner },
        { label: t.csvInvoice, value: (x) => x.invoice },
      ],
    },
  });

  const columns: Column<Transaction>[] = [
    {
      label: t.colDate,
      nowrap: true,
      render: (x) => <span title={x.valueOn && x.valueOn !== x.date ? t.valueDate(f.date(x.valueOn)) : undefined}>{dateCell(x.date)}</span>,
    },
    ...(accounts.length > 1
      ? [{ label: t.colAccount, muted: true, nowrap: true, render: (x: Transaction) => x.account } as Column<Transaction>]
      : []),
    {
      label: t.colDescription,
      card: "main",
      field: "description",
      render: (x) => {
        const d = readSepa(x.description);
        return (
          <span title={x.description ?? undefined} style={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 520 }}>
            {d.name && (
              <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</span>
            )}
            <span
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                color: d.name ? "var(--muted)" : "var(--text2)",
                fontSize: d.name ? 12 : 14,
              }}
            >
              {d.text}
            </span>
          </span>
        );
      },
    },
    {
      label: t.colPartner,
      render: (x) =>
        x.partner ? (
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontWeight: 600 }}>{x.partner}</span>
            {(x.periodEnd || x.invoice) && (
              <span style={{ fontSize: 12, color: "var(--muted)" }}>
                {[x.periodEnd && t.weekTo(f.date(x.periodEnd)), x.invoice && t.invoice(x.invoice)].filter(Boolean).join(" · ")}
              </span>
            )}
          </span>
        ) : (
          <span style={{ color: "var(--muted)" }}>—</span>
        ),
    },
    {
      label: t.colAmount,
      align: "right",
      nowrap: true,
      render: (x) => (
        <b style={{ color: x.amount > 0 ? "var(--ok)" : undefined }}>{x.amount > 0 ? `+${money(x.amount)}` : money(x.amount)}</b>
      ),
    },
    {
      label: t.colBalanceAfter,
      align: "right",
      muted: true,
      nowrap: true,
      render: (x) => (x.balanceAfter === null ? "—" : money(x.balanceAfter)),
    },
  ];

  return (
    <>
      <Topbar eyebrow={page.eyebrow} heading={page.heading} />
      <StatTiles
        tiles={[
          {
            label: t.moneyInMonth(monthText),
            value: eur(moneyIn),
            tone: "ok",
            onClick: () => setDirection((d) => (d === "in" ? "all" : "in")),
            active: direction === "in",
          },
          {
            label: t.moneyOut,
            value: eur(moneyOut),
            onClick: () => setDirection((d) => (d === "out" ? "all" : "out")),
            active: direction === "out",
          },
          { label: t.net, value: eur(moneyIn + moneyOut), tone: moneyIn + moneyOut < 0 ? "crit" : undefined },
          {
            label: t.balanceAtEnd(closing.length),
            value: closing.length ? eur(closingTotal) : "—",
          },
        ]}
      />
      <Toolbar>
        <MonthPicker month={month} months={months} path="/bank" />
        <SearchBox label={t.search} placeholder={t.searchPlaceholder} height={40} width={250} value={q} onChange={setQ} />
        <Select
          variant="pill"
          label={t.show}
          height={40}
          value={direction}
          onChange={(v) => setDirection(v as typeof direction)}
          options={[
            { value: "all", label: t.inAndOut },
            { value: "in", label: t.moneyIn },
            { value: "out", label: t.moneyOut },
          ]}
        />
        <Select
          variant="pill"
          label={t.colPartner}
          height={40}
          value={partner}
          onChange={setPartner}
          options={[
            { value: ALL, label: tc.all },
            { value: "none", label: t.notMatched },
            ...partners.map((p) => ({ value: p, label: p })),
          ]}
        />
        {accounts.length > 1 && (
          <Select
            variant="pill"
            label={t.colAccount}
            height={40}
            value={account}
            onChange={setAccount}
            options={[{ value: ALL, label: tc.all }, ...accounts.map((a) => ({ value: a, label: a }))]}
          />
        )}
        {narrowed && <ClearButton onClick={clear}>{tc.clearFilters}</ClearButton>}
      </Toolbar>
      <DataTable
        minWidth={1020}
        kit={kit}
        columns={columns}
        rows={pageRows}
        all={rows}
        rowKey={(t) => t.id}
        empty={{
          icon: ICONS.bank,
          title: transactions.length === 0 ? t.noneInMonth(monthText) : t.nothingMatches,
          text: transactions.length === 0 ? t.pickAnother : t.tryAnother,
          action: narrowed ? <EmptyAction onClick={clear}>{t.clearSearchFilters}</EmptyAction> : undefined,
        }}
        foot={
          <tr
            style={{
              borderTop: "1px solid var(--row-line)",
              background: "var(--head)",
              fontWeight: 600,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <td colSpan={columns.length - 2 + (kit.bulk.on ? 1 : 0)} style={{ padding: "10px 16px" }}>
              {t.total(narrowed)}
            </td>
            <td style={{ padding: "10px 8px", textAlign: "right" }}>{money(shownSum)}</td>
            <td colSpan={2} />
          </tr>
        }
        footer={
          <Pagination
            {...bar}
            noun={t.noun}
            note={
              closing.length > 1 ? (
                <>
                  {" · "}
                  {closing.map((c) => (
                    <span key={c.account} style={{ marginRight: 8 }}>
                      <Mono>{c.account}</Mono> {money(c.balance)}
                    </span>
                  ))}
                </>
              ) : undefined
            }
          />
        }
      />
    </>
  );
}
