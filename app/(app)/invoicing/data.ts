/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { addDays, daysBetween, eur, fmtDate, fmtDayMonth, mondayOf, todayIso } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import type { StatementDetail, StatementDriver, StatementsData, StatementSummary } from "./statements";
import type { BilledBar, Invoice, InvoicingData, StatusKey } from "./view";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

type Row = {
  id: string;
  number: string;
  period: string;
  amount: number | string;
  issued_on: string | null;
  due_on: string | null;
  paid_on: string | null;
  status: "draft" | "sent" | "paid";
};

/** ISO week number of the week containing `iso`. */
function isoWeek(iso: string) {
  const thursday = addDays(mondayOf(iso), 3);
  return Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
}

/** "2026-11" → "2026-10" */
function prevMonth(ym: string) {
  const y = +ym.slice(0, 4);
  const m = +ym.slice(5, 7);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** Everything the Invoicing page shows, read as the signed-in user. */
export async function loadInvoicing(): Promise<InvoicingData> {
  const { supabase } = await requireUser();
  const today = todayIso();

  const { data, error } = await supabase
    .from("invoices")
    .select("id, number, period, amount, issued_on, due_on, paid_on, status, partner:partners(id, name)")
    .order("number", { ascending: false });
  if (error) throw new Error(`Could not load invoices: ${error.message}`);

  const rows = (data ?? []).map((r) => {
    const row = r as unknown as Row & { partner: { id: string; name: string } | null };
    const amount = Number(row.amount);
    const overdue = row.status === "sent" && !!row.due_on && row.due_on < today;
    const k: StatusKey = overdue ? "overdue" : row.status;
    return { row, amount, k, partner: row.partner?.name ?? "—", partnerId: row.partner?.id ?? null };
  });

  const invoices: Invoice[] = rows.map(({ row, amount, k, partner, partnerId }) => ({
    id: row.id,
    no: row.number,
    partner,
    partnerId,
    period: row.period,
    amount: eur(amount),
    due:
      row.status === "draft"
        ? "Not sent"
        : row.status === "paid"
          ? row.paid_on
            ? `Paid ${fmtDayMonth(row.paid_on)}`
            : "Paid"
          : row.due_on
            ? fmtDate(row.due_on)
            : "—",
    k,
    raw: pickRaw({ ...row, amount }, ["number", "period", "amount", "issued_on", "due_on", "paid_on", "status"]),
  }));

  // Outstanding: everything sent and not yet paid (overdue included).
  const open = rows.filter((x) => x.row.status === "sent");
  const outstanding = open.reduce((t, x) => t + x.amount, 0);

  // Overdue: sent and past the due date, most late first.
  const late = rows
    .filter((x) => x.k === "overdue")
    .map((x) => ({ ...x, days: daysBetween(x.row.due_on as string, today) }))
    .sort((a, b) => b.days - a.days);
  const lateNames = Array.from(new Set(late.map((x) => x.partner)));
  const maxLate = late[0]?.days ?? 0;
  const dayWord = `${maxLate} day${maxLate === 1 ? "" : "s"} late`;
  const overdue = {
    value: eur(late.reduce((t, x) => t + x.amount, 0)),
    label: late.length
      ? `Overdue · ${lateNames.join(", ")}, ${lateNames.length > 1 || late.length > 1 ? "up to " : ""}${dayWord}`
      : "Nothing overdue",
  };

  // Billed: non-draft invoices issued in the latest month that has any.
  const issued = rows.filter((x) => x.row.status !== "draft" && x.row.issued_on);
  const latestMonth = issued.reduce<string | null>((m, x) => {
    const ym = (x.row.issued_on as string).slice(0, 7);
    return !m || ym > m ? ym : m;
  }, null);

  let billed: InvoicingData["billed"] = null;
  let bars: BilledBar[] = [];
  if (latestMonth) {
    const inMonth = issued.filter((x) => (x.row.issued_on as string).startsWith(latestMonth));
    const total = inMonth.reduce((t, x) => t + x.amount, 0);
    const before = prevMonth(latestMonth);
    const prevTotal = issued.filter((x) => (x.row.issued_on as string).startsWith(before)).reduce((t, x) => t + x.amount, 0);
    const change = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
    const month = MONTH_NAMES[+latestMonth.slice(5, 7) - 1];

    const perPartner = new Map<string, number>();
    for (const x of inMonth) perPartner.set(x.partner, (perPartner.get(x.partner) ?? 0) + x.amount);
    const sorted = Array.from(perPartner.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const max = sorted[0]?.[1] ?? 0;
    bars = sorted.map(([name, v]) => ({
      name,
      v: eur(v),
      w: (max > 0 ? (v / max) * 100 : 0).toFixed(1) + "%",
      tip: `${name}: ${eur(v)} billed in ${month}`,
    }));

    billed = {
      value: eur(total),
      month,
      sub: `${month} ${latestMonth.slice(0, 4)} · ${eur(total)}`,
      badge: change === null ? null : `${change >= 0 ? "+" : "−"}${Math.abs(change)}%`,
    };
  }

  const monday = mondayOf(today);
  const week = {
    no: isoWeek(today),
    range: `${fmtDayMonth(monday)} – ${fmtDayMonth(addDays(monday, 6))}`,
  };

  return {
    invoices,
    outstanding: eur(outstanding),
    overdue,
    billed,
    bars,
    week,
  };
}

// ── Partner statements ───────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

type StatementRow = {
  id: string;
  partner_id: string | null;
  partner_name: string;
  invoice_number: string | null;
  invoice_date: string | null;
  period_start: string | null;
  period_end: string | null;
  total_excl_vat: number | string | null;
  notes: string | null;
  created_at: string;
  partner: { name: string } | null;
  routes: { amount: number | string; driver_id: string | null; driver_pay: number | string | null }[];
};

/** "1 Nov – 30 Nov 2026", or the one date that is known. */
function periodLabel(start: string | null, end: string | null) {
  if (start && end)
    return start.slice(0, 7) === end.slice(0, 7) || start.slice(0, 4) === end.slice(0, 4)
      ? `${fmtDayMonth(start)} – ${fmtDate(end)}`
      : `${fmtDate(start)} – ${fmtDate(end)}`;
  return start ? fmtDate(start) : end ? fmtDate(end) : "—";
}

/** Imported partner statements, the one opened (if any), and the drivers to pick from. */
export async function loadStatements(selectedId: string | null): Promise<StatementsData> {
  const { supabase } = await requireUser();

  const [listRes, driverRes] = await Promise.all([
    supabase
      .from("partner_statements")
      .select(
        "id, partner_id, partner_name, invoice_number, invoice_date, period_start, period_end, total_excl_vat, notes, created_at, partner:partners(name), routes:partner_statement_routes(amount, driver_id, driver_pay)",
      )
      .order("created_at", { ascending: false }),
    supabase.from("drivers").select("id, full_name, status, placements(ends_on, depot:depots(partner_id))").order("full_name"),
  ]);
  if (listRes.error) throw new Error(`Could not load partner statements: ${listRes.error.message}`);
  if (driverRes.error) throw new Error(`Could not load drivers: ${driverRes.error.message}`);

  const list: StatementSummary[] = (listRes.data ?? []).map((r) => {
    const row = r as unknown as StatementRow;
    const revenue = row.routes.reduce((t, x) => t + Number(x.amount), 0);
    const paid = row.routes.filter((x) => x.driver_pay !== null);
    const pay = paid.reduce((t, x) => t + Number(x.driver_pay), 0);
    return {
      id: row.id,
      partner: row.partner?.name ?? row.partner_name,
      partnerId: row.partner_id,
      number: row.invoice_number ?? "—",
      period: periodLabel(row.period_start, row.period_end),
      total: eur(num(row.total_excl_vat) ?? revenue, 2),
      routes: row.routes.length,
      assigned: paid.length,
      margin: paid.length ? eur(revenue - pay, 2) : null,
      imported: fmtDate(row.created_at.slice(0, 10)),
      raw: pickRaw(row, ["invoice_number", "invoice_date", "period_start", "period_end", "notes"]),
    };
  });

  // A driver can work for several partners: every partner with a placement that has not ended.
  const today = todayIso();
  const drivers: StatementDriver[] = (driverRes.data ?? []).map((d) => {
    const placements = (d.placements ?? []) as unknown as { ends_on: string | null; depot: { partner_id: string } | null }[];
    const partnerIds = [
      ...new Set(placements.filter((p) => p.depot && (!p.ends_on || p.ends_on >= today)).map((p) => p.depot!.partner_id)),
    ];
    return { id: d.id, name: d.full_name, partnerIds, status: d.status };
  });

  let selected: StatementDetail | null = null;
  if (selectedId && UUID.test(selectedId)) {
    const { data, error } = await supabase
      .from("partner_statements")
      .select(
        "id, partner_id, partner_name, invoice_number, invoice_date, period_start, period_end, currency, group_label, total_excl_vat, vat_rate, vat_amount, total_incl_vat, notes, file_path, file_name, model, created_at, partner:partners(name), routes:partner_statement_routes(id, position, code, label, printed_subtotal, amount, driver_id, driver_pay, lines:partner_statement_lines(position, description, line_date, quantity, unit_price, amount, remark))",
      )
      .eq("id", selectedId)
      .maybeSingle();
    if (error) throw new Error(`Could not load the statement: ${error.message}`);
    if (data) {
      const partner = data.partner as unknown as { name: string } | null;
      type LineRow = {
        position: number;
        description: string;
        line_date: string | null;
        quantity: unknown;
        unit_price: unknown;
        amount: unknown;
        remark: string | null;
      };
      type RouteRow = {
        id: string;
        position: number;
        code: string;
        label: string | null;
        printed_subtotal: unknown;
        amount: unknown;
        driver_id: string | null;
        driver_pay: unknown;
        lines: LineRow[];
      };
      const routes = ((data.routes ?? []) as unknown as RouteRow[]).slice().sort((a, b) => a.position - b.position);
      selected = {
        id: data.id,
        partner: partner?.name ?? data.partner_name,
        partnerId: data.partner_id,
        printedPartner: data.partner_name,
        number: data.invoice_number,
        date: data.invoice_date ? fmtDate(data.invoice_date) : null,
        period: periodLabel(data.period_start, data.period_end),
        currency: data.currency,
        groupLabel: data.group_label ?? "Route",
        totalExcl: num(data.total_excl_vat),
        vatRate: num(data.vat_rate),
        vat: num(data.vat_amount),
        totalIncl: num(data.total_incl_vat),
        notes: data.notes,
        filePath: data.file_path,
        fileName: data.file_name,
        imported: fmtDate((data.created_at as string).slice(0, 10)),
        routes: routes.map((r) => ({
          id: r.id,
          code: r.code,
          label: r.label,
          amount: Number(r.amount),
          printedSubtotal: num(r.printed_subtotal),
          driverId: r.driver_id,
          pay: num(r.driver_pay),
          lines: r.lines
            .slice()
            .sort((a, b) => a.position - b.position)
            .map((l) => ({
              description: l.description,
              date: l.line_date ? fmtDayMonth(l.line_date) : null,
              quantity: num(l.quantity),
              unitPrice: num(l.unit_price),
              amount: Number(l.amount),
              remark: l.remark,
            })),
        })),
      };
    }
  }

  return { list, selected, drivers };
}
