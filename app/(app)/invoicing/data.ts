/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { may } from "@/lib/access";
import { addDays, eur, num as fmtNum, todayIso } from "@/lib/dates";
import { getFormat, getT } from "@/lib/i18n/server";
import type { Formatters } from "@/lib/i18n/format";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import type { RouteDetails } from "@/lib/statements/fedex";
import { readMatching } from "@/lib/statements/matching";
import { readerFor } from "@/lib/statements/readers";
import { partsOf, statementPays, type RouteRow } from "./_check/data";
import type { StatementDay, StatementDetail, StatementDriver, StatementsData, StatementSummary } from "./statements";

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
  model: string | null;
  routes: { amount: number | string; driver_id: string | null; payable?: number | string | null }[];
};

/** What the import could not match, as stored; null when there is nothing. */
function readReview(f: Formatters, v: unknown): StatementDetail["review"] {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const tours = Array.isArray(o.tours_not_billed)
    ? (o.tours_not_billed as Record<string, unknown>[])
        .filter((x) => x && typeof x.code === "string")
        .map((x) => ({
          code: x.code as string,
          days: Number(x.days) || 0,
          names: Array.isArray(x.names) ? x.names.filter((n): n is string => typeof n === "string") : [],
        }))
    : [];
  const period = o.period as { from?: unknown; to?: unknown } | null | undefined;
  const fx = o.fedex && typeof o.fedex === "object" ? (o.fedex as Record<string, unknown>) : null;
  const fm = o.fedex_month && typeof o.fedex_month === "object" ? (o.fedex_month as Record<string, unknown>) : null;
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]).filter((x) => x && typeof x === "object") : []);
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((n): n is string => typeof n === "string") : []);
  return {
    toursNotBilled: tours,
    period: period && typeof period.from === "string" && typeof period.to === "string" ? periodLabel(f, period.from, period.to) : null,
    daily: typeof o.daily === "string" ? o.daily : null,
    fedex: fx
      ? {
          names: list(fx.names)
            .filter((x) => typeof x.name === "string")
            .map((x) => ({
              name: x.name as string,
              driverId: typeof x.driver_id === "string" ? x.driver_id : null,
              routes: strings(x.routes),
              days: Number(x.days) || 0,
            })),
          unnamed: list(fx.unnamed)
            .filter((x) => typeof x.code === "string" && typeof x.date === "string")
            .map((x) => ({ code: x.code as string, date: f.dayMonth(x.date as string) })),
          missing: list(fx.missing)
            .filter((x) => typeof x.code === "string")
            .map((x) => ({ code: x.code as string, dates: dayRanges(f, strings(x.dates)) })),
        }
      : null,
    fedexMonth:
      fm && typeof fm.month === "string"
        ? (() => {
            const month = fm.month as string;
            const first = `${month}-01`;
            const from = typeof fm.exportFrom === "string" ? fm.exportFrom : null;
            const to = typeof fm.exportTo === "string" ? fm.exportTo : null;
            const routes = strings(fm.exportRoutes);
            // Days of the month the package export(s) did not cover, for the routes counted from them.
            const before = from && from > first ? periodLabel(f, first, addDays(from, -1)) : null;
            const last = (() => {
              const [y, m] = month.split("-").map(Number);
              return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
            })();
            const after = to && to < last ? periodLabel(f, addDays(to, 1), last) : null;
            return {
              exportRoutes: routes,
              exportCovers: from && to ? periodLabel(f, from, to) : null,
              exportGaps: routes.length ? [before, after].filter((x): x is string => !!x) : [],
              noData: dayRanges(f, strings(fm.noData)),
            };
          })()
        : null,
  };
}

/** Days as runs of consecutive dates: ["2026-12-01", …, "2026-12-04", "2026-12-07"] → ["1 Dec – 4 Dec", "7 Dec"]. */
function dayRanges(f: Formatters, dates: string[]): string[] {
  const sorted = [...new Set(dates)].sort();
  const out: string[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && Date.parse(`${sorted[j + 1]}T12:00:00Z`) - Date.parse(`${sorted[j]}T12:00:00Z`) === 86_400_000) j++;
    out.push(j > i ? `${f.dayMonth(sorted[i])} – ${f.dayMonth(sorted[j])}` : f.dayMonth(sorted[i]));
    i = j + 1;
  }
  return out;
}

/** "1 Nov – 30 Nov 2026", or the one date that is known. */
function periodLabel(f: Formatters, start: string | null, end: string | null) {
  if (start && end)
    return start.slice(0, 7) === end.slice(0, 7) || start.slice(0, 4) === end.slice(0, 4)
      ? `${f.dayMonth(start)} – ${f.date(end)}`
      : `${f.date(start)} – ${f.date(end)}`;
  return start ? f.date(start) : end ? f.date(end) : "—";
}

/** A route's days, when its lines are dated: each day's billed amount and who drove it, where not the route's driver. */
function daysOf(f: Formatters, lines: { line_date: string | null; amount: unknown; driver_id?: string | null }[]): StatementDay[] {
  const byDay = new Map<string, StatementDay>();
  for (const l of lines) {
    if (!l.line_date) continue;
    const day = byDay.get(l.line_date);
    if (day) {
      day.amount = Math.round((day.amount + Number(l.amount)) * 100) / 100;
      day.lines++;
      day.driverId ??= l.driver_id ?? null;
    } else
      byDay.set(l.line_date, {
        date: l.line_date,
        label: f.weekdayDay(l.line_date),
        driverId: l.driver_id ?? null,
        amount: Number(l.amount),
        lines: 1,
      });
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Imported partner statements, the one opened (if any), and the drivers to pick from. */
export async function loadStatements(selectedId: string | null): Promise<StatementsData> {
  const { supabase, user } = await requireUser();
  const [t, f] = await Promise.all([getT("invoicing"), getFormat()]);

  const [listRes, driverRes, partnerRes] = await Promise.all([
    supabase
      .from("partner_statements")
      .select(
        "id, partner_id, partner_name, invoice_number, invoice_date, period_start, period_end, total_excl_vat, notes, model, created_at, partner:partners(name), routes:partner_statement_routes(amount, driver_id, payable:details->payable)",
      )
      .order("created_at", { ascending: false }),
    // With the archive column, or without it while the database has none yet (migration 20261208190000 not applied).
    (async () => {
      const read = (cols: string) =>
        supabase.from("drivers").select(`id, full_name, status${cols}, placements(ends_on, depot:depots(partner_id))`).order("full_name");
      const res = await read(", archived_at");
      return res.error && /archived/.test(res.error.message) ? read("") : res;
    })(),
    supabase.from("partners").select("id, name").order("name"),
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
      // A partner's Excel export counts stops and carries no amounts.
      total:
        row.model === "fedex-export"
          ? t.statements.payableTotal(
              fmtNum(
                row.routes.reduce((t, x) => t + (Number(x.payable) || 0), 0),
                0,
              ),
            )
          : eur(num(row.total_excl_vat) ?? revenue, 2),
      routes: row.routes.length,
      assigned: row.routes.filter((x) => x.driver_id !== null).length,
      imported: f.date(row.created_at.slice(0, 10)),
      raw: pickRaw(row, ["invoice_number", "invoice_date", "period_start", "period_end", "notes"]),
    };
  });

  // A driver can work for several partners: every partner with a placement that has not ended.
  const today = todayIso();
  type DriverRow = { id: string; full_name: string; status: string; archived_at?: string | null; placements: unknown };
  const drivers: StatementDriver[] = ((driverRes.data ?? []) as unknown as DriverRow[]).map((d) => {
    const placements = (d.placements ?? []) as unknown as { ends_on: string | null; depot: { partner_id: string } | null }[];
    const partnerIds = [
      ...new Set(placements.filter((p) => p.depot && (!p.ends_on || p.ends_on >= today)).map((p) => p.depot!.partner_id)),
    ];
    return { id: d.id, name: d.full_name, partnerIds, status: d.status, archived: !!d.archived_at };
  });

  let selected: StatementDetail | null = null;
  if (selectedId && UUID.test(selectedId)) {
    // Drivers per day, route details and matched drivers only once the database has them.
    const read = (level: 0 | 1 | 2) => {
      const days = level >= 1;
      const matched = level >= 2;
      // A plain string: the typed parser cannot follow the parts that come and go.
      const cols: string = `id, partner_id, partner_name, invoice_number, invoice_date, period_start, period_end, currency, group_label, total_excl_vat, vat_rate, vat_amount, total_incl_vat, notes, file_path, file_name, model, created_at${matched ? ", review, daily_file_path, daily_file_name" : ""}, partner:partners(name), routes:partner_statement_routes(id, position, code, label, printed_subtotal, amount, driver_id${days ? ", details" : ""}${matched ? ", matching" : ""}, lines:partner_statement_lines(position, description, line_date, quantity, unit_price, amount, remark${days ? ", driver_id" : ""}))`;
      return supabase.from("partner_statements").select(cols).eq("id", selectedId).maybeSingle();
    };
    const old = (e: { code?: string } | null) => !!e && (e.code === "42703" || e.code === "PGRST204");
    let res = await read(2);
    if (old(res.error)) res = await read(1);
    if (old(res.error)) res = await read(0);
    const { error } = res;
    if (error) throw new Error(t.couldNotLoadStatement(error.message));
    type FullRow = {
      id: string;
      partner_id: string | null;
      partner_name: string;
      invoice_number: string | null;
      invoice_date: string | null;
      period_start: string | null;
      period_end: string | null;
      currency: string;
      group_label: string | null;
      total_excl_vat: unknown;
      vat_rate: unknown;
      vat_amount: unknown;
      total_incl_vat: unknown;
      notes: string | null;
      file_path: string;
      file_name: string;
      model: string | null;
      created_at: string;
      review?: unknown;
      daily_file_path?: string | null;
      daily_file_name?: string | null;
      partner: unknown;
      routes: unknown;
    };
    const data = res.data as unknown as FullRow | null;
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
        driver_id?: string | null;
      };
      type DetailRoute = Omit<RouteRow, "lines"> & {
        printed_subtotal: unknown;
        amount: unknown;
        details?: RouteDetails | null;
        lines: LineRow[];
      };
      const routes = ((data.routes ?? []) as unknown as DetailRoute[]).slice().sort((a, b) => a.position - b.position);
      // Counts entered on a driver's check change what the route pays; older databases have none.
      const entered = await supabase.from("partner_statement_routes").select("id, entered").eq("statement_id", data.id);
      const enteredBy = new Map(
        entered.error ? [] : (entered.data ?? []).map((x) => [x.id as string, x.entered as Record<string, unknown> | null]),
      );
      const { pay, payBy, off, checked } = await statementPays(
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
        deductions: Object.fromEntries(off),
        review: readReview(f, data.review),
        dailyFile: data.daily_file_path ? { path: data.daily_file_path, name: data.daily_file_name ?? "daily.xlsx" } : null,
        reader: readerFor(partner ? { id: data.partner_id ?? "", name: partner.name } : null),
        routes: routes.map((r) => ({
          id: r.id,
          code: r.code,
          label: r.label,
          amount: Number(r.amount),
          printedSubtotal: num(r.printed_subtotal),
          driverId: r.driver_id,
          drivers: [...partsOf(r).keys()],
          days: daysOf(f, r.lines),
          details: r.details ?? null,
          matching: readMatching(r.matching),
          pay: pay.get(r.id) ?? null,
          payBy: payBy.get(r.id) ?? [],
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

  const partners = ((partnerRes.data ?? []) as { id: string; name: string }[]).map((p) => ({ ...p, reader: readerFor(p) }));
  return { list, selected, drivers, partners, canEdit: may(user, "invoicing", 2) };
}
