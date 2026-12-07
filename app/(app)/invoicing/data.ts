/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { may } from "@/lib/access";
import { eur, todayIso } from "@/lib/dates";
import { getFormat, getT } from "@/lib/i18n/server";
import type { Formatters } from "@/lib/i18n/format";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import { statementPays, type RouteRow } from "./_check/data";
import type { StatementDetail, StatementDriver, StatementsData, StatementSummary } from "./statements";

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
  routes: { amount: number | string; driver_id: string | null }[];
};

/** "1 Nov – 30 Nov 2026", or the one date that is known. */
function periodLabel(f: Formatters, start: string | null, end: string | null) {
  if (start && end)
    return start.slice(0, 7) === end.slice(0, 7) || start.slice(0, 4) === end.slice(0, 4)
      ? `${f.dayMonth(start)} – ${f.date(end)}`
      : `${f.date(start)} – ${f.date(end)}`;
  return start ? f.date(start) : end ? f.date(end) : "—";
}

/** Imported partner statements, the one opened (if any), and the drivers to pick from. */
export async function loadStatements(selectedId: string | null): Promise<StatementsData> {
  const { supabase, user } = await requireUser();
  const [t, f] = await Promise.all([getT("invoicing"), getFormat()]);

  const [listRes, driverRes] = await Promise.all([
    supabase
      .from("partner_statements")
      .select(
        "id, partner_id, partner_name, invoice_number, invoice_date, period_start, period_end, total_excl_vat, notes, created_at, partner:partners(name), routes:partner_statement_routes(amount, driver_id)",
      )
      .order("created_at", { ascending: false }),
    supabase.from("drivers").select("id, full_name, status, placements(ends_on, depot:depots(partner_id))").order("full_name"),
  ]);
  if (listRes.error) throw new Error(t.couldNotLoadStatements(listRes.error.message));
  if (driverRes.error) throw new Error(t.couldNotLoadDrivers(driverRes.error.message));

  const list: StatementSummary[] = (listRes.data ?? []).map((r) => {
    const row = r as unknown as StatementRow;
    const revenue = row.routes.reduce((t, x) => t + Number(x.amount), 0);
    return {
      id: row.id,
      partner: row.partner?.name ?? row.partner_name,
      partnerId: row.partner_id,
      number: row.invoice_number ?? "—",
      period: periodLabel(f, row.period_start, row.period_end),
      total: eur(num(row.total_excl_vat) ?? revenue, 2),
      routes: row.routes.length,
      assigned: row.routes.filter((x) => x.driver_id !== null).length,
      imported: f.date(row.created_at.slice(0, 10)),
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
        "id, partner_id, partner_name, invoice_number, invoice_date, period_start, period_end, currency, group_label, total_excl_vat, vat_rate, vat_amount, total_incl_vat, notes, file_path, file_name, model, created_at, partner:partners(name), routes:partner_statement_routes(id, position, code, label, printed_subtotal, amount, driver_id, lines:partner_statement_lines(position, description, line_date, quantity, unit_price, amount, remark))",
      )
      .eq("id", selectedId)
      .maybeSingle();
    if (error) throw new Error(t.couldNotLoadStatement(error.message));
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
      type DetailRoute = Omit<RouteRow, "lines"> & { printed_subtotal: unknown; amount: unknown; lines: LineRow[] };
      const routes = ((data.routes ?? []) as unknown as DetailRoute[]).slice().sort((a, b) => a.position - b.position);
      // Counts entered on a driver's check change what the route pays; older databases have none.
      const entered = await supabase.from("partner_statement_routes").select("id, entered").eq("statement_id", data.id);
      const enteredBy = new Map(
        entered.error ? [] : (entered.data ?? []).map((x) => [x.id as string, x.entered as Record<string, unknown> | null]),
      );
      const { pay, checked } = await statementPays(
        supabase,
        data,
        routes.map((r) => ({ ...r, entered: enteredBy.get(r.id) ?? null })),
      );
      selected = {
        id: data.id,
        partner: partner?.name ?? data.partner_name,
        partnerId: data.partner_id,
        printedPartner: data.partner_name,
        number: data.invoice_number,
        date: data.invoice_date ? f.date(data.invoice_date) : null,
        period: periodLabel(f, data.period_start, data.period_end),
        currency: data.currency,
        groupLabel: data.group_label ?? t.statements.defaultGroup,
        totalExcl: num(data.total_excl_vat),
        vatRate: num(data.vat_rate),
        vat: num(data.vat_amount),
        totalIncl: num(data.total_incl_vat),
        notes: data.notes,
        filePath: data.file_path,
        fileName: data.file_name,
        imported: f.date((data.created_at as string).slice(0, 10)),
        checked: [...checked],
        routes: routes.map((r) => ({
          id: r.id,
          code: r.code,
          label: r.label,
          amount: Number(r.amount),
          printedSubtotal: num(r.printed_subtotal),
          driverId: r.driver_id,
          pay: pay.get(r.id) ?? null,
          lines: r.lines
            .slice()
            .sort((a, b) => a.position - b.position)
            .map((l) => ({
              description: l.description,
              date: l.line_date ? f.dayMonth(l.line_date) : null,
              quantity: num(l.quantity),
              unitPrice: num(l.unit_price),
              amount: Number(l.amount),
              remark: l.remark,
            })),
        })),
      };
    }
  }

  return { list, selected, drivers, canEdit: may(user, "invoicing", 2) };
}
