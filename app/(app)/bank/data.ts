/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { fetchAll } from "@/lib/fetch-all";
import { resolveMonth } from "@/lib/month-nav";
import { monthBounds } from "@/lib/months";
import { requireAccess } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import type { BankData, Transaction } from "./view";

type One<T> = T | null;
type Row = {
  id: string;
  account: string;
  currency: string;
  booked_on: string;
  value_on: string | null;
  amount: number | string;
  balance_before: number | string | null;
  balance_after: number | string | null;
  description: string | null;
  period_end: string | null;
  partner: One<{ id: string; name: string }>;
  invoice: One<{ number: string }>;
};

/** "NL12INGB0001234567" → "•••• 4567": the page never needs the full account number. */
const maskAccount = (a: string) => {
  const clean = a.replace(/\s+/g, "");
  return clean.length > 6 ? `•••• ${clean.slice(-4)}` : clean;
};

/** One month of bank transactions. Bank area only. */
export async function loadBank(requested: string | null): Promise<BankData> {
  const { supabase, allowed } = await requireAccess("bank");
  if (!allowed) return { allowed: false, month: null, months: [], transactions: [], closing: [] };

  const nav = await resolveMonth(supabase, "bank_transactions", "booked_on", requested);
  if (!nav) return { allowed: true, month: null, months: [], transactions: [], closing: [] };

  const { first, last } = monthBounds(nav.month);
  const rows = await fetchAll<Row>(
    (from, to) =>
      supabase
        .from("bank_transactions")
        .select(
          "id, account, currency, booked_on, value_on, amount, balance_before, balance_after, description, period_end, partner:partners(id, name), invoice:invoices(number)",
        )
        .gte("booked_on", first)
        .lte("booked_on", last)
        .order("booked_on", { ascending: false })
        .order("id")
        .range(from, to),
    "bank transactions",
  );

  const transactions: Transaction[] = rows.map((r) => ({
    id: r.id,
    account: maskAccount(r.account),
    currency: r.currency,
    date: r.booked_on,
    valueOn: r.value_on,
    amount: Number(r.amount),
    balanceAfter: r.balance_after === null ? null : Number(r.balance_after),
    description: r.description,
    partnerId: r.partner?.id ?? null,
    partner: r.partner?.name ?? null,
    periodEnd: r.period_end,
    invoice: r.invoice?.number ?? null,
    raw: pickRaw(r, ["description", "period_end"]),
  }));

  return { allowed: true, month: nav.month, months: nav.months, transactions, closing: closingBalances(rows) };
}

/**
 * The balance after the last transaction of the month, per account. Several
 * transactions can share the last day: the last one is the one whose balance
 * no other transaction that day starts from.
 */
function closingBalances(rows: Row[]): { account: string; balance: number }[] {
  const out: { account: string; balance: number }[] = [];
  for (const account of new Set(rows.map((r) => r.account))) {
    const mine = rows.filter((r) => r.account === account && r.balance_after !== null);
    if (mine.length === 0) continue;
    const lastDay = mine.reduce((d, r) => (r.booked_on > d ? r.booked_on : d), "");
    const day = mine.filter((r) => r.booked_on === lastDay);
    const starts = new Set(day.map((r) => (r.balance_before === null ? null : Number(r.balance_before))));
    const last = day.find((r) => !starts.has(Number(r.balance_after))) ?? day[0];
    out.push({ account: maskAccount(account), balance: Number(last.balance_after) });
  }
  return out;
}
