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
  emptyRates,
  labelsOf,
  OFF,
  RATE_COLUMN,
  readLines,
  statementPay,
  withEntered,
  type OffKey,
  type Rates,
  type Work,
} from "@/lib/statement-pay";
import { requireUser } from "@/lib/supabase/server";
import type { CheckLine, CheckRoute, DriverCheckData } from "./types";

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

/** Where a driver's rates on a statement come from: their own, or the partner's standard rates. */
export type RateSet = { rates: Rates; from: string; source: "driver" | "partner" };

/** The newest row of each owner (the rows come newest first), read as rates. */
function latestRates(rows: Record<string, unknown>[], owner: string, source: RateSet["source"]) {
  const out = new Map<string, RateSet>();
  for (const r of rows) {
    const id = r[owner] as string;
    if (out.has(id)) continue;
    const rates = emptyRates();
    for (const k of RATES) rates[k] = num(r[RATE_COLUMN[k]]);
    out.set(id, { rates, from: r.valid_from as string, source });
  }
  return out;
}

const RATE_COLUMNS = RATES.map((k) => RATE_COLUMN[k]).join(", ");

/**
 * A partner's standard rates that apply on a day: the latest set dated on or
 * before it. The first set also covers the months before it, so standard
 * rates set today pay statements already imported.
 */
export async function partnerRatesFor(supabase: SupabaseClient, partnerId: string | null, until: string): Promise<RateSet | null> {
  if (!partnerId) return null;
  const { data, error } = await supabase
    .from("partner_rates")
    .select(`partner_id, valid_from, ${RATE_COLUMNS}`)
    .eq("partner_id", partnerId)
    .order("valid_from", { ascending: false });
  if (error) {
    if (missing(error.code)) return null;
    throw new Error(error.message);
  }
  const rows = (data ?? []) as unknown as Record<string, unknown>[];
  const row = rows.find((r) => (r.valid_from as string) <= until) ?? rows[rows.length - 1];
  return row ? (latestRates([row], "partner_id", "partner").get(partnerId) ?? null) : null;
}

/**
 * Each driver's rates that apply on a statement: the latest set of their own
 * dated on or before its last day, else the partner's standard rates.
 */
export async function ratesFor(
  supabase: SupabaseClient,
  driverIds: string[],
  partnerId: string | null,
  until: string,
): Promise<Map<string, RateSet>> {
  if (!driverIds.length) return new Map();
  const [own, standard] = await Promise.all([
    supabase
      .from("driver_rates")
      .select(`driver_id, valid_from, ${RATE_COLUMNS}`)
      .in("driver_id", driverIds)
      .lte("valid_from", until)
      .order("valid_from", { ascending: false }),
    partnerRatesFor(supabase, partnerId, until),
  ]);
  if (own.error && !missing(own.error.code)) throw new Error(own.error.message);
  const out = latestRates((own.data ?? []) as unknown as Record<string, unknown>[], "driver_id", "driver");
  if (standard) for (const id of driverIds) if (!out.has(id)) out.set(id, standard);
  return out;
}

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

function toRoute(r: RouteRow): CheckRoute {
  const lines: CheckLine[] = r.lines
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((l) => ({ description: l.description, quantity: num(l.quantity), unitPrice: num(l.unit_price), amount: Number(l.amount) }));
  const { work, surcharges, other } = readLines(lines);
  return {
    id: r.id,
    code: r.code,
    label: r.label,
    statement: work,
    entered: (r.entered ?? null) as Partial<Work> | null,
    surcharges,
    other,
  };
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

  const [driversRes, rateMap, savedRes, vanRes, fuelRes, finesRes, clientsRes] = await Promise.all([
    supabase.from("drivers").select("id, full_name, engagement, business:driver_business(company_name, pays_own_fuel)").in("id", order),
    ratesFor(supabase, [driverId], data.partner_id, end),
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
  const rateSet = rateMap.get(driverId);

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
    rates: rateSet?.rates ?? emptyRates(),
    // Standard rates dated after the statement apply as the partner's first set: no date to show.
    ratesFrom: rateSet && rateSet.from <= end ? rateSet.from : null,
    ratesSource: rateSet?.source ?? null,
    labels: labelsOf(
      allRoutes
        .slice()
        .sort((a, b) => a.position - b.position)
        .flatMap((r) => r.lines.slice().sort((a, b) => a.position - b.position))
        .map((l) => ({ description: l.description, quantity: num(l.quantity) })),
    ),
    saved: {
      ...savedOff,
      surcharges: s ? num(s.surcharges) : null,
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
    ready: ready && savedOk,
    canEdit: may(user, "invoicing", 2),
  };
}

/**
 * For the statement's table: what each route earns its driver (work × rates
 * + surcharges, before anything comes off) and which drivers were checked.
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
  const [rateMap, checkedRes] = await Promise.all([
    ratesFor(supabase, ids, statement.partner_id, end),
    ids.length
      ? supabase.from("partner_statement_drivers").select("driver_id").eq("statement_id", statement.id).not("checked_at", "is", null)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const zero = Object.fromEntries(OFF.map((k) => [k, 0])) as Record<OffKey, number>;
  const pay = new Map<string, number | null>();
  for (const r of routes) {
    if (!r.driver_id) continue;
    const set = rateMap.get(r.driver_id);
    if (!set) {
      pay.set(r.id, null);
      continue;
    }
    const route = toRoute(r);
    pay.set(r.id, statementPay(withEntered(route.statement, route.entered), set.rates, route.surcharges, zero).pay);
  }
  const checked = new Set(checkedRes.error ? [] : ((checkedRes.data ?? []) as { driver_id: string }[]).map((x) => x.driver_id));
  return { pay, checked };
}
