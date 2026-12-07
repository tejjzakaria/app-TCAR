/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { may } from "@/lib/access";
import { RATES } from "@/lib/driver-pay";
import { getFormat, getT } from "@/lib/i18n/server";
import type { Formatters } from "@/lib/i18n/format";
import {
  countsOf,
  generalRateKey,
  lineKey,
  OFF,
  RATE_COLUMN,
  statementPay,
  withEntered,
  type Counts,
  type LineRates,
  type OffKey,
} from "@/lib/statement-pay";
import { requireUser } from "@/lib/supabase/server";
import type { CheckRoute, DriverCheckData, LineRate } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
/** The database is older than this view: a column or table it reads is not there yet. */
const missing = (code: string | undefined) => code === "42703" || code === "42P01" || code === "PGRST204" || code === "PGRST205";

/** "2026-11-14" → "2026-11-30" */
function monthEnd(iso: string) {
  const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0));
  return d.toISOString().slice(0, 10);
}

/** The days a statement covers, and the first day of its month. */
export function periodOf(s: { period_start: string | null; period_end: string | null; invoice_date: string | null; created_at: string }) {
  const start = s.period_start ?? s.period_end ?? s.invoice_date ?? s.created_at.slice(0, 10);
  const end = s.period_end && s.period_end >= start ? s.period_end : monthEnd(start);
  return { start, end, monthStart: `${start.slice(0, 7)}-01` };
}

/**
 * Each driver's rate for each line of a partner's statement, in this order:
 * - their own rate for that line on this partner's statements;
 * - their general rates (per stop, per package, per hour) for a line that counts stops, packages or hours;
 * - the partner's standard rate for that line.
 * Each is the latest dated on or before the statement's last day; a partner's
 * first standard rate for a line also covers the months before it.
 * `ready` is false while the database has no line rates yet.
 */
export async function lineRatesFor(
  supabase: SupabaseClient,
  partnerId: string | null,
  driverIds: string[],
  lines: string[],
  until: string,
): Promise<{ rates: Map<string, Record<string, LineRate>>; ready: boolean }> {
  const out = new Map<string, Record<string, LineRate>>();
  if (!driverIds.length) return { rates: out, ready: true };
  const [lineRes, generalRes] = await Promise.all([
    partnerId
      ? supabase
          .from("statement_rates")
          .select("driver_id, valid_from, description, rate")
          .eq("partner_id", partnerId)
          .or(`driver_id.is.null,driver_id.in.(${driverIds.join(",")})`)
          .order("valid_from", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("driver_rates")
      .select(`driver_id, valid_from, ${RATES.map((k) => RATE_COLUMN[k]).join(", ")}`)
      .in("driver_id", driverIds)
      .lte("valid_from", until)
      .order("valid_from", { ascending: false }),
  ]);
  if (lineRes.error && !missing(lineRes.error.code)) throw new Error(lineRes.error.message);
  if (generalRes.error && !missing(generalRes.error.code)) throw new Error(generalRes.error.message);

  type LineRow = { driver_id: string | null; valid_from: string; description: string; rate: unknown };
  const standard = new Map<string, number | null>();
  const own = new Map<string, number | null>(); // "driver|line"
  const rows = (lineRes.error ? [] : (lineRes.data ?? [])) as LineRow[];
  for (const r of rows) {
    const key = lineKey(r.description);
    if (r.driver_id === null) {
      // Newest first: the first row on or before the day wins; until one is seen, the oldest so far stands in.
      if (r.valid_from <= until) {
        if (!standard.has(`=${key}`)) standard.set(`=${key}`, num(r.rate));
      } else standard.set(`>${key}`, num(r.rate));
    } else if (r.valid_from <= until && !own.has(`${r.driver_id}|${key}`)) own.set(`${r.driver_id}|${key}`, num(r.rate));
  }
  const general = new Map<string, Record<string, unknown>>();
  for (const r of (generalRes.error ? [] : (generalRes.data ?? [])) as unknown as Record<string, unknown>[])
    if (!general.has(r.driver_id as string)) general.set(r.driver_id as string, r);

  for (const id of driverIds) {
    const g = general.get(id);
    const rates: Record<string, LineRate> = {};
    for (const line of lines) {
      if (own.has(`${id}|${line}`)) {
        rates[line] = { rate: own.get(`${id}|${line}`)!, source: "own" };
        continue;
      }
      const gk = generalRateKey(line);
      const gr = g && gk ? num(g[RATE_COLUMN[gk]]) : null;
      if (gr !== null) rates[line] = { rate: gr, source: "general" };
      else if (standard.has(`=${line}`)) rates[line] = { rate: standard.get(`=${line}`)!, source: "standard" };
      else if (standard.has(`>${line}`)) rates[line] = { rate: standard.get(`>${line}`)!, source: "standard" };
      else rates[line] = { rate: null, source: null };
    }
    out.set(id, rates);
  }
  return { rates: out, ready: !lineRes.error };
}

const ratesOnly = (r: Record<string, LineRate>): LineRates => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.rate]));

type LineRow = { position: number; description: string; quantity: unknown; unit_price: unknown; amount: unknown };
export type RouteRow = {
  id: string;
  position: number;
  code: string;
  label: string | null;
  driver_id: string | null;
  entered?: Record<string, unknown> | null;
  lines: LineRow[];
};

const STATEMENT =
  "id, partner_id, partner_name, invoice_number, invoice_date, period_start, period_end, created_at, partner:partners(name)";
const ROUTE = "id, position, code, label, driver_id, lines:partner_statement_lines(position, description, quantity, unit_price, amount)";

/** A statement with its routes and lines; `entered` only once the database has it. */
async function readStatement(supabase: SupabaseClient, id: string) {
  const first = await supabase
    .from("partner_statements")
    .select(`${STATEMENT}, routes:partner_statement_routes(${ROUTE}, entered)`)
    .eq("id", id)
    .maybeSingle();
  if (!first.error) return { data: first.data, ready: true };
  if (!missing(first.error.code)) throw new Error(first.error.message);
  const second = await supabase
    .from("partner_statements")
    .select(`${STATEMENT}, routes:partner_statement_routes(${ROUTE})`)
    .eq("id", id)
    .maybeSingle();
  if (second.error) throw new Error(second.error.message);
  return { data: second.data, ready: false };
}

const sortedLines = (r: RouteRow) => r.lines.slice().sort((a, b) => a.position - b.position);

function toRoute(r: RouteRow): CheckRoute {
  return {
    id: r.id,
    code: r.code,
    label: r.label,
    counts: countsOf(sortedLines(r).map((l) => ({ description: l.description, quantity: num(l.quantity) }))),
    entered: (r.entered ?? null) as Counts | null,
  };
}

/** Each line's description once, in the order the routes give them. */
function linesOf(routes: RouteRow[]) {
  const out: string[] = [];
  for (const r of routes.slice().sort((a, b) => a.position - b.position))
    for (const l of sortedLines(r)) {
      const k = lineKey(l.description);
      if (k && !out.includes(k)) out.push(k);
    }
  return out;
}

/** The drivers set on a statement, in the order of their first route. */
function driversInOrder(routes: RouteRow[]) {
  const ids: string[] = [];
  for (const r of routes.slice().sort((a, b) => a.position - b.position))
    if (r.driver_id && !ids.includes(r.driver_id)) ids.push(r.driver_id);
  return ids;
}

const time = (ts: string) =>
  new Intl.DateTimeFormat("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" }).format(new Date(ts));
const amsterdamDay = (ts: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date(ts));

function periodLabel(f: Formatters, start: string, end: string) {
  return start.slice(0, 4) === end.slice(0, 4) ? `${f.dayMonth(start)} – ${f.date(end)}` : `${f.date(start)} – ${f.date(end)}`;
}

/** One driver's work and pay on one statement; null when the driver drove none of its routes. */
export async function loadDriverCheck(statementId: string, driverId: string): Promise<DriverCheckData | null> {
  if (!UUID.test(statementId) || !UUID.test(driverId)) return null;
  const { supabase, user } = await requireUser();
  const [t, f] = await Promise.all([getT("invoicing"), getFormat()]);

  const { data, ready } = await readStatement(supabase, statementId);
  if (!data) return null;
  const allRoutes = (data.routes ?? []) as unknown as RouteRow[];
  const mine = allRoutes.filter((r) => r.driver_id === driverId).sort((a, b) => a.position - b.position);
  if (!mine.length) return null;

  const order = driversInOrder(allRoutes);
  const { start, end, monthStart } = periodOf(data);
  const partner = data.partner as unknown as { name: string } | null;

  const lines = linesOf(mine);
  const [driversRes, rateRes, savedRes, vanRes, fuelRes, finesRes, clientsRes] = await Promise.all([
    supabase.from("drivers").select("id, full_name, engagement, business:driver_business(company_name, pays_own_fuel)").in("id", order),
    lineRatesFor(supabase, data.partner_id, [driverId], lines, end),
    supabase.from("partner_statement_drivers").select("*").eq("statement_id", statementId).eq("driver_id", driverId).maybeSingle(),
    supabase
      .from("vehicle_assignments")
      .select("starts_on, vehicle:vehicles(plate, driver_rent_per_month)")
      .eq("driver_id", driverId)
      .lte("starts_on", end)
      .or(`ends_on.is.null,ends_on.gte.${start}`)
      .order("starts_on", { ascending: false })
      .limit(1),
    supabase.from("fuel_transactions").select("amount_excl").eq("driver_id", driverId).gte("occurred_on", start).lte("occurred_on", end),
    supabase
      .from("driver_charge_payments")
      .select("amount, charge:driver_charges!inner(driver_id)")
      .eq("pay_month", monthStart)
      .eq("charge.driver_id", driverId),
    data.partner_id
      ? supabase.from("driver_months").select("client").eq("partner_id", data.partner_id).not("client", "is", null).limit(2000)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (driversRes.error) throw new Error(t.couldNotLoadDrivers(driversRes.error.message));

  type DriverRow = {
    id: string;
    full_name: string;
    engagement?: string;
    business: { company_name: string; pays_own_fuel: boolean } | { company_name: string; pays_own_fuel: boolean }[] | null;
  };
  const drivers = new Map(((driversRes.data ?? []) as unknown as DriverRow[]).map((d) => [d.id, d]));
  const me = drivers.get(driverId);
  if (!me) return null;
  const business = Array.isArray(me.business) ? (me.business[0] ?? null) : me.business;

  const savedOk = !savedRes.error;
  if (savedRes.error && !missing(savedRes.error.code)) throw new Error(savedRes.error.message);
  const s = (savedOk ? savedRes.data : null) as Record<string, unknown> | null;

  const van = vanRes.error
    ? null
    : ((vanRes.data?.[0]?.vehicle ?? null) as unknown as { plate: string; driver_rent_per_month: unknown } | null);
  const paysOwnFuel = business?.pays_own_fuel ?? true;
  const fills = fuelRes.error ? [] : (fuelRes.data ?? []);
  const charges = finesRes.error ? [] : (finesRes.data ?? []);
  const round2 = (n: number) => Math.round(n * 100) / 100;

  const at = order.indexOf(driverId);
  const named = (id: string | undefined) => (id ? { id, name: drivers.get(id)?.full_name ?? "—" } : null);
  const clientOptions = [
    ...new Set(
      [
        partner?.name ?? data.partner_name,
        ...((clientsRes.data ?? []) as { client: string | null }[]).map((c) => c.client?.trim() ?? ""),
        typeof s?.client_name === "string" ? s.client_name : "",
      ].filter(Boolean),
    ),
  ];

  const savedOff = Object.fromEntries(OFF.map((k) => [k, s ? num(s[k]) : null])) as Record<OffKey, number | null>;
  const prices: Record<string, number | null> = Object.fromEntries(lines.map((k) => [k, null]));
  for (const r of mine)
    for (const l of r.lines) {
      const k = lineKey(l.description);
      if (prices[k] === null && l.unit_price !== null) prices[k] = num(l.unit_price);
    }

  return {
    statement: {
      id: data.id,
      partner: partner?.name ?? data.partner_name,
      partnerId: data.partner_id,
      number: data.invoice_number,
      period: periodLabel(f, start, end),
      month: f.month(monthStart.slice(0, 7)),
      monthStart,
    },
    driver: {
      id: driverId,
      name: me.full_name,
      employee: (me.engagement ?? "Employee") !== "Contractor",
      company: business?.company_name ?? null,
    },
    prev: named(order[at - 1]),
    next: named(order[at + 1]),
    place: { n: at + 1, of: order.length },
    routes: mine.map(toRoute),
    lines,
    prices,
    rates: rateRes.rates.get(driverId) ?? {},
    saved: {
      ...savedOff,
      clientName: typeof s?.client_name === "string" ? s.client_name : null,
    },
    auto: {
      van_rent: van ? (num(van.driver_rent_per_month) ?? 0) : 0,
      fuel: paysOwnFuel ? round2(fills.reduce((t, x) => t + Number(x.amount_excl), 0)) : 0,
      fines: round2(charges.reduce((t, x) => t + Number(x.amount), 0)),
      advance: 0,
      other_costs: 0,
      van: van?.plate ?? null,
      fillUps: paysOwnFuel ? fills.length : 0,
      charges: charges.length,
    },
    clientOptions,
    checked: typeof s?.checked_at === "string" ? `${f.date(amsterdamDay(s.checked_at))}, ${time(s.checked_at)}` : null,
    // Own rates are saved per partner: a statement without one cannot hold them.
    ready: ready && savedOk && rateRes.ready && data.partner_id !== null,
    canEdit: may(user, "invoicing", 2),
  };
}

/**
 * For the statement's table: what each route earns its driver (each line's
 * count × the driver's rate for it, before anything comes off), null where no
 * line has a rate, and which drivers were checked.
 */
export async function statementPays(
  supabase: SupabaseClient,
  statement: {
    id: string;
    partner_id: string | null;
    period_start: string | null;
    period_end: string | null;
    invoice_date: string | null;
    created_at: string;
  },
  routes: RouteRow[],
): Promise<{ pay: Map<string, number | null>; checked: Set<string> }> {
  const ids = driversInOrder(routes);
  const { end } = periodOf(statement);
  const [rateRes, checkedRes] = await Promise.all([
    lineRatesFor(supabase, statement.partner_id, ids, linesOf(routes), end),
    ids.length
      ? supabase.from("partner_statement_drivers").select("driver_id").eq("statement_id", statement.id).not("checked_at", "is", null)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const zero = Object.fromEntries(OFF.map((k) => [k, 0])) as Record<OffKey, number>;
  const pay = new Map<string, number | null>();
  for (const r of routes) {
    if (!r.driver_id) continue;
    const route = toRoute(r);
    const rates = ratesOnly(rateRes.rates.get(r.driver_id) ?? {});
    const result = statementPay(withEntered(route.counts, route.entered), rates, zero);
    pay.set(r.id, result.rows.some((x) => x.rate !== null) ? result.pay : null);
  }
  const checked = new Set(checkedRes.error ? [] : ((checkedRes.data ?? []) as { driver_id: string }[]).map((x) => x.driver_id));
  return { pay, checked };
}
