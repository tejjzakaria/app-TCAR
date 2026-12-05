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
import { eur, fmtDate } from "@/lib/dates";
import { monthLabel } from "@/lib/months";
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
  if (!allowed) {
    return (
      <NoAccess eyebrow="ADMIN" heading="Bank" icon={ICONS.bank} title="You have no access to the bank">
        Bank transactions are financial data. Someone with full access can give you access in Settings → Team.
      </NoAccess>
    );
  }
  if (!month) {
    return (
      <>
        <Topbar eyebrow="ADMIN" heading="Bank" />
        <section style={panelGlass}>
          <EmptyState icon={ICONS.bank} title="No bank transactions yet">
            Transactions from the bank export show up here after the spreadsheet import.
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
    name: (t) => `${fmtDate(t.date)} · ${t.amount > 0 ? "+" : ""}${money(t.amount)}`,
    values: (t) => t.raw,
  });

  const columns: Column<Transaction>[] = [
    {
      label: "Date",
      nowrap: true,
      render: (t) => (
        <span title={t.valueOn && t.valueOn !== t.date ? `Value date ${fmtDate(t.valueOn)}` : undefined}>{dateCell(t.date)}</span>
      ),
    },
    ...(accounts.length > 1
      ? [{ label: "Account", muted: true, nowrap: true, render: (t: Transaction) => t.account } as Column<Transaction>]
      : []),
    {
      label: "Description",
      field: "description",
      render: (t) => {
        const d = readSepa(t.description);
        return (
          <span title={t.description ?? undefined} style={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 520 }}>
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
      label: "Partner",
      render: (t) =>
        t.partner ? (
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontWeight: 600 }}>{t.partner}</span>
            {(t.periodEnd || t.invoice) && (
              <span style={{ fontSize: 12, color: "var(--muted)" }}>
                {[t.periodEnd && `week to ${fmtDate(t.periodEnd)}`, t.invoice && `invoice ${t.invoice}`].filter(Boolean).join(" · ")}
              </span>
            )}
          </span>
        ) : (
          <span style={{ color: "var(--muted)" }}>—</span>
        ),
    },
    {
      label: "Amount",
      align: "right",
      nowrap: true,
      render: (t) => (
        <b style={{ color: t.amount > 0 ? "var(--ok)" : undefined }}>{t.amount > 0 ? `+${money(t.amount)}` : money(t.amount)}</b>
      ),
    },
    {
      label: "Balance after",
      align: "right",
      muted: true,
      nowrap: true,
      render: (t) => (t.balanceAfter === null ? "—" : money(t.balanceAfter)),
    },
  ];

  return (
    <>
      <Topbar eyebrow="ADMIN" heading="Bank" />
      <StatTiles
        tiles={[
          {
            label: `Money in, ${monthLabel(month)}`,
            value: eur(moneyIn),
            tone: "ok",
            onClick: () => setDirection((d) => (d === "in" ? "all" : "in")),
            active: direction === "in",
          },
          {
            label: "Money out",
            value: eur(moneyOut),
            onClick: () => setDirection((d) => (d === "out" ? "all" : "out")),
            active: direction === "out",
          },
          { label: "Net", value: eur(moneyIn + moneyOut), tone: moneyIn + moneyOut < 0 ? "crit" : undefined },
          {
            label: closing.length > 1 ? `Balance at month end (${closing.length} accounts)` : "Balance at month end",
            value: closing.length ? eur(closingTotal) : "—",
          },
        ]}
      />
      <Toolbar>
        <MonthPicker month={month} months={months} path="/bank" />
        <SearchBox
          label="Search transactions"
          placeholder="Description, amount, invoice…"
          height={40}
          width={250}
          value={q}
          onChange={setQ}
        />
        <Select
          variant="pill"
          label="Show"
          height={40}
          value={direction}
          onChange={(v) => setDirection(v as typeof direction)}
          options={[
            { value: "all", label: "In and out" },
            { value: "in", label: "Money in" },
            { value: "out", label: "Money out" },
          ]}
        />
        <Select
          variant="pill"
          label="Partner"
          height={40}
          value={partner}
          onChange={setPartner}
          options={[
            { value: ALL, label: "All" },
            { value: "none", label: "Not matched" },
            ...partners.map((p) => ({ value: p, label: p })),
          ]}
        />
        {accounts.length > 1 && (
          <Select
            variant="pill"
            label="Account"
            height={40}
            value={account}
            onChange={setAccount}
            options={[{ value: ALL, label: "All" }, ...accounts.map((a) => ({ value: a, label: a }))]}
          />
        )}
        {narrowed && <ClearButton onClick={clear} />}
      </Toolbar>
      <DataTable
        minWidth={1020}
        kit={kit}
        columns={columns}
        rows={pageRows}
        rowKey={(t) => t.id}
        empty={{
          icon: ICONS.bank,
          title: transactions.length === 0 ? `No transactions in ${monthLabel(month)}` : "Nothing matches",
          text: transactions.length === 0 ? "Pick another month." : "Try another description or amount, or clear the filters.",
          action: narrowed ? <EmptyAction onClick={clear}>Clear search and filters</EmptyAction> : undefined,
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
            <td colSpan={columns.length - 2} style={{ padding: "10px 16px" }}>
              Total{narrowed ? " for these filters" : ""}
            </td>
            <td style={{ padding: "10px 8px", textAlign: "right" }}>{money(shownSum)}</td>
            <td colSpan={2} />
          </tr>
        }
        footer={
          <Pagination
            {...bar}
            noun="transactions"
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
