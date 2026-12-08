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
  HOURS_LINE,
  lineKey,
  OFF,
  paidCounts,
  RATE_COLUMN,
  statementPay,
  withEntered,
  type Counts,
  type LineRates,
  type OffKey,
} from "@/lib/statement-pay";
import { PAYABLE_LINE } from "@/lib/statements/fedex";
import { readMatching, splitLine, weightsFor } from "@/lib/statements/matching";
import { requireUser } from "@/lib/supabase/server";
import { hoursByRoute, hoursOnDays, payMethodsFor } from "./hours";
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

type LineRow = {
  position: number;
  description: string;
  quantity: unknown;
  unit_price: unknown;
  amount: unknown;
  line_date?: string | null;
  /** Who drove the line's day, where not the route's driver. */
  driver_id?: string | null;
};
export type RouteRow = {
  id: string;
  position: number;
  code: string;
  label: string | null;
  driver_id: string | null;
  entered?: Record<string, unknown> | null;
  /** Who drove it as matched from the partner's daily report: pay splits each line between them by their work. */
  matching?: unknown;
  lines: LineRow[];
};

const STATEMENT =
  "id, partner_id, partner_name, invoice_number, invoice_date, period_start, period_end, created_at, partner:partners(name)";
const LINE = "position, description, quantity, unit_price, amount";
const ROUTE = `id, position, code, label, driver_id, lines:partner_statement_lines(${LINE})`;
const ROUTE_DAYS = `id, position, code, label, driver_id, entered, lines:partner_statement_lines(${LINE}, line_date, driver_id)`;
const ROUTE_MATCHED = `id, position, code, label, driver_id, entered, matching, lines:partner_statement_lines(${LINE}, line_date, driver_id)`;

/** A statement with its routes and lines; `entered`, drivers per day and matching only once the database has them. */
async function readStatement(supabase: SupabaseClient, id: string) {
  const tries = [ROUTE_MATCHED, ROUTE_DAYS, `${ROUTE}, entered`, ROUTE] as const;
  for (const [i, route] of tries.entries()) {
    const res = await supabase
      .from("partner_statements")
      .select(`${STATEMENT}, routes:partner_statement_routes(${route})`)
      .eq("id", id)
      .maybeSingle();
    if (!res.error) return { data: res.data, ready: i < 3 };
    if (!missing(res.error.code) || i === tries.length - 1) throw new Error(res.error.message);
  }
  throw new Error("unreachable");
}

const sortedLines = (r: RouteRow) => r.lines.slice().sort((a, b) => a.position - b.position);

/**
 * A route's lines by who drove them, the route's driver first: a line's own
 * driver, else the route's. A route without lines is its driver's alone.
 * A route matched from a daily report splits every line between the people
 * on it by their work (a Saturday surcharge by Saturday work); the part of
 * someone not matched to a driver is no one's.
 */
export function partsOf(r: RouteRow): Map<string, LineRow[]> {
  const matching = readMatching(r.matching);
  if (matching?.people.length) {
    const out = new Map<string, LineRow[]>();
    const main = matching.people.find((p) => p.driver_id)?.driver_id;
    if (main) out.set(main, []);
    for (const p of matching.people) if (p.driver_id && !out.has(p.driver_id)) out.set(p.driver_id, []);
    for (const l of sortedLines(r)) {
      const parts = splitLine(num(l.quantity), Number(l.amount), weightsFor(matching, l.description));
      // One driver can stand behind two names in the report: their parts add up.
      const mine = new Map<string, { quantity: number | null; amount: number }>();
      parts.forEach((part, i) => {
        const who = matching.people[i].driver_id;
        if (!who) return;
        const had = mine.get(who);
        mine.set(
          who,
          had
            ? {
                quantity: had.quantity === null ? null : had.quantity + (part.quantity ?? 0),
                amount: Math.round((had.amount + part.amount) * 100) / 100,
              }
            : part,
        );
      });
      for (const [who, part] of mine)
        if (part.amount !== 0 || (part.quantity ?? 0) !== 0) out.get(who)!.push({ ...l, quantity: part.quantity, amount: part.amount });
    }
    for (const [who, lines] of out) if (!lines.length && r.lines.length) out.delete(who);
    return out;
  }
  const out = new Map<string, LineRow[]>();
  if (r.driver_id) out.set(r.driver_id, []);
  for (const l of sortedLines(r)) {
    const who = l.driver_id ?? r.driver_id;
    if (!who) continue;
    if (!out.has(who)) out.set(who, []);
    out.get(who)!.push(l);
  }
  if (r.driver_id && r.lines.length && !out.get(r.driver_id)!.length) out.delete(r.driver_id);
  return out;
}

const dayCount = (lines: LineRow[]) => new Set(lines.map((l) => l.line_date ?? "")).size;

/** The part of a route one driver drove: their lines, and their days of all when they did not drive it all. */
function partOf(r: RouteRow, driverId: string): (RouteRow & { share: CheckRoute["share"] }) | null {
  const parts = partsOf(r);
  const lines = parts.get(driverId);
  if (!lines) return null;
  const matching = readMatching(r.matching);
  if (matching?.people.length) {
    const all = new Set(matching.people.flatMap((p) => p.days));
    const mine = new Set(matching.people.filter((p) => p.driver_id === driverId).flatMap((p) => p.days));
    const shared = mine.size < all.size;
    return { ...r, lines, share: shared ? { days: mine.size, of: all.size } : null };
  }
  const shared = lines.length < r.lines.length;
  return { ...r, lines, share: shared ? { days: dayCount(lines), of: dayCount(r.lines) } : null };
}

function toRoute(r: RouteRow & { share?: CheckRoute["share"] }): CheckRoute {
  return {
    id: r.id,
    code: r.code,
    label: r.label,
    counts: countsOf(sortedLines(r).map((l) => ({ description: l.description, quantity: num(l.quantity) }))),
    // Counts entered for a whole route do not apply to part of it.
    entered: r.share ? null : ((r.entered ?? null) as Counts | null),
    share: r.share ?? null,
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

/** The drivers set on a statement (for a route or some of its days), in the order of their first route. */
function driversInOrder(routes: RouteRow[]) {
  const ids: string[] = [];
  for (const r of routes.slice().sort((a, b) => a.position - b.position))
    for (const id of partsOf(r).keys()) if (!ids.includes(id)) ids.push(id);
  return ids;
}

const time = (ts: string) =>
  new Intl.DateTimeFormat("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" }).format(new Date(ts));
const amsterdamDay = (ts: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date(ts));

function periodLabel(f: Formatters, start: string, end: string) {
  return start.slice(0, 4) === end.slice(0, 4) ? `${f.dayMonth(start)} – ${f.date(end)}` : `${f.date(start)} – ${f.date(end)}`;
}

export type AutoOff = {
  van_rent: number;
  fuel: number;
  fines: number;
  van: string | null;
  fillUps: number;
  charges: number;
};

/**
 * What comes off each driver's pay on a statement unless something else is
 * entered on their check: the rent of the van they had in the period, their
 * fuel when they pay their own, and the fines set to come off that month.
 */
export async function autoDeductions(
  supabase: SupabaseClient,
  driverIds: string[],
  period: { start: string; end: string; monthStart: string },
): Promise<Map<string, AutoOff>> {
  const out = new Map<string, AutoOff>(driverIds.map((id) => [id, { van_rent: 0, fuel: 0, fines: 0, van: null, fillUps: 0, charges: 0 }]));
  if (!driverIds.length) return out;
  const { start, end, monthStart } = period;
  const [businessRes, vanRes, fuelRes, finesRes] = await Promise.all([
    supabase.from("driver_business").select("driver_id, pays_own_fuel").in("driver_id", driverIds),
    supabase
      .from("vehicle_assignments")
      .select("driver_id, starts_on, vehicle:vehicles(plate, driver_rent_per_month)")
      .in("driver_id", driverIds)
      .lte("starts_on", end)
      .or(`ends_on.is.null,ends_on.gte.${start}`)
      .order("starts_on", { ascending: false }),
    supabase
      .from("fuel_transactions")
      .select("driver_id, amount_excl")
      .in("driver_id", driverIds)
      .gte("occurred_on", start)
      .lte("occurred_on", end),
    supabase
      .from("driver_charge_payments")
      .select("amount, charge:driver_charges!inner(driver_id)")
      .eq("pay_month", monthStart)
      .in("charge.driver_id", driverIds),
  ]);
  const round2 = (n: number) => Math.round(n * 100) / 100;
  // Without a business record a driver pays their own fuel.
  const ownFuel = new Map(
    (businessRes.error ? [] : ((businessRes.data ?? []) as { driver_id: string; pays_own_fuel: boolean }[])).map((b) => [
      b.driver_id,
      b.pays_own_fuel,
    ]),
  );
  // The latest van each driver had in the period.
  type VanRow = { driver_id: string; vehicle: { plate: string; driver_rent_per_month: unknown } | null };
  for (const v of vanRes.error ? [] : ((vanRes.data ?? []) as unknown as VanRow[])) {
    const o = out.get(v.driver_id);
    if (!o || o.van !== null || !v.vehicle) continue;
    o.van = v.vehicle.plate;
    o.van_rent = num(v.vehicle.driver_rent_per_month) ?? 0;
  }
  for (const f of fuelRes.error ? [] : ((fuelRes.data ?? []) as { driver_id: string; amount_excl: unknown }[])) {
    const o = out.get(f.driver_id);
    if (!o || ownFuel.get(f.driver_id) === false) continue;
    o.fuel += Number(f.amount_excl);
    o.fillUps += 1;
  }
  type ChargeRow = { amount: unknown; charge: { driver_id: string } | { driver_id: string }[] | null };
  for (const c of finesRes.error ? [] : ((finesRes.data ?? []) as unknown as ChargeRow[])) {
    const charge = Array.isArray(c.charge) ? c.charge[0] : c.charge;
    const o = charge ? out.get(charge.driver_id) : undefined;
    if (!o) continue;
    o.fines += Number(c.amount);
    o.charges += 1;
  }
  for (const o of out.values()) {
    o.fuel = round2(o.fuel);
    o.fines = round2(o.fines);
  }
  return out;
}

/** One driver's work and pay on one statement; null when the driver drove none of its routes. */
export async function loadDriverCheck(statementId: string, driverId: string): Promise<DriverCheckData | null> {
  if (!UUID.test(statementId) || !UUID.test(driverId)) return null;
  const { supabase, user } = await requireUser();
  const [t, f] = await Promise.all([getT("invoicing"), getFormat()]);

  const { data, ready } = await readStatement(supabase, statementId);
  if (!data) return null;
  const allRoutes = (data.routes ?? []) as unknown as RouteRow[];
  // The routes this driver drove, each with only the lines of their days.
  const mine = allRoutes
    .map((r) => partOf(r, driverId))
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .sort((a, b) => a.position - b.position);
  if (!mine.length) return null;

  const order = driversInOrder(allRoutes);
  const { start, end, monthStart } = periodOf(data);
  const partner = data.partner as unknown as { name: string } | null;

  // A statement from a partner's export: paid per payable stop or per hour, with an hourly rate to set.
  const exported = linesOf(mine).includes(PAYABLE_LINE);
  const lines = exported ? [...linesOf(mine), HOURS_LINE] : linesOf(mine);
  const myDays = new Set(mine.flatMap((r) => r.lines.map((l) => l.line_date).filter((d): d is string => !!d)));
  const [driversRes, rateRes, savedRes, autoRes, clientsRes, methodRes, hoursRes] = await Promise.all([
    supabase.from("drivers").select("id, full_name, engagement, business:driver_business(company_name, pays_own_fuel)").in("id", order),
    lineRatesFor(supabase, data.partner_id, [driverId], lines, end),
    supabase.from("partner_statement_drivers").select("*").eq("statement_id", statementId).eq("driver_id", driverId).maybeSingle(),
    autoDeductions(supabase, [driverId], { start, end, monthStart }),
    data.partner_id
      ? supabase.from("driver_months").select("client").eq("partner_id", data.partner_id).not("client", "is", null).limit(2000)
      : Promise.resolve({ data: [], error: null }),
    exported ? payMethodsFor(supabase, data.partner_id, [driverId], end) : Promise.resolve(null),
    exported ? hoursOnDays(supabase, data.partner_id, new Map([[driverId, myDays]])) : Promise.resolve(null),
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

  const auto = autoRes.get(driverId)!;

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
    auto: { ...auto, advance: 0, other_costs: 0 },
    clientOptions,
    hourly:
      exported && hoursRes
        ? (() => {
            const byDay = hoursRes.get(driverId);
            return {
              method: methodRes?.methods.get(driverId) ?? "stop",
              auto: Math.round([...(byDay?.values() ?? [])].reduce((t, h) => t + h, 0) * 100) / 100,
              saved: s ? num(s.hours) : null,
              byRoute: hoursByRoute(
                mine.map((r) => ({ routeId: r.id, days: r.lines.map((l) => l.line_date).filter((d): d is string => !!d) })),
                byDay,
              ),
              days: myDays.size,
              daysWithHours: byDay?.size ?? 0,
            };
          })()
        : null,
    checked: typeof s?.checked_at === "string" ? `${f.date(amsterdamDay(s.checked_at))}, ${time(s.checked_at)}` : null,
    // Own rates are saved per partner: a statement without one cannot hold them.
    ready: ready && savedOk && rateRes.ready && data.partner_id !== null && (methodRes?.ready ?? true),
    canEdit: may(user, "invoicing", 2),
  };
}

/** The statement's driver rows: checked, and what was entered on each check (hours, deductions) once the database has those. */
function readDrivers(supabase: SupabaseClient, statementId: string) {
  return supabase.from("partner_statement_drivers").select("*").eq("statement_id", statementId);
}

/**
 * For the statement's table: what each route earns its driver (each line's
 * count × the driver's rate for it, before anything comes off), null where no
 * line has a rate; what comes off each driver's pay once, as on their check;
 * and which drivers were checked.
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
): Promise<{
  pay: Map<string, number | null>;
  payBy: Map<string, { driverId: string; pay: number | null }[]>;
  off: Map<string, number>;
  checked: Set<string>;
}> {
  const ids = driversInOrder(routes);
  const period = periodOf(statement);
  const { end } = period;
  const exported = linesOf(routes).includes(PAYABLE_LINE);
  // Each driver's days on the statement, for their hours when they are paid per hour.
  const daysOf = new Map<string, Set<string>>(ids.map((id) => [id, new Set()]));
  if (exported)
    for (const r of routes) for (const [id, lines] of partsOf(r)) for (const l of lines) if (l.line_date) daysOf.get(id)!.add(l.line_date);
  const [rateRes, checkedRes, methodRes, hoursRes, autoRes] = await Promise.all([
    lineRatesFor(supabase, statement.partner_id, ids, exported ? [...linesOf(routes), HOURS_LINE] : linesOf(routes), end),
    ids.length ? readDrivers(supabase, statement.id) : Promise.resolve({ data: [], error: null }),
    exported ? payMethodsFor(supabase, statement.partner_id, ids, end) : Promise.resolve(null),
    exported ? hoursOnDays(supabase, statement.partner_id, daysOf) : Promise.resolve(null),
    autoDeductions(supabase, ids, period),
  ]);
  const saved = new Map(
    (checkedRes.error ? [] : ((checkedRes.data ?? []) as Record<string, unknown>[])).map((x) => [x.driver_id as string, x]),
  );
  // Each driver's deductions as their check shows them: what was entered, else the automatic amount.
  const off = new Map(
    ids.map((id) => {
      const row = saved.get(id);
      const auto = { ...autoRes.get(id)!, advance: 0, other_costs: 0 };
      const total = OFF.reduce((t, k) => t + (row && row[k] !== null && row[k] !== undefined ? Number(row[k]) : auto[k]), 0);
      return [id, Math.round(total * 100) / 100] as const;
    }),
  );
  const savedHours = new Map(
    (checkedRes.error ? [] : ((checkedRes.data ?? []) as { driver_id: string; hours?: unknown }[]))
      .filter((x) => x.hours !== null && x.hours !== undefined)
      .map((x) => [x.driver_id, Number(x.hours)]),
  );
  // Per driver paid per hour: their Hours page hours per route, scaled to the hours entered on their check.
  const hourShare = new Map<string, Record<string, number>>();
  for (const id of ids) {
    if (methodRes?.methods.get(id) !== "hour") continue;
    const parts = routes.flatMap((r) => {
      const lines = partsOf(r).get(id);
      return lines ? [{ routeId: r.id, days: lines.map((l) => l.line_date).filter((d): d is string => !!d) }] : [];
    });
    const auto = hoursByRoute(parts, hoursRes?.get(id));
    const autoTotal = Object.values(auto).reduce((t, h) => t + h, 0);
    const total = savedHours.get(id) ?? autoTotal;
    hourShare.set(
      id,
      Object.fromEntries(parts.map((p) => [p.routeId, autoTotal > 0 ? (auto[p.routeId] * total) / autoTotal : total / parts.length])),
    );
  }
  const zero = Object.fromEntries(OFF.map((k) => [k, 0])) as Record<OffKey, number>;
  const pay = new Map<string, number | null>();
  // Each driver's own part of a route's pay, for routes several drivers share.
  const payBy = new Map<string, { driverId: string; pay: number | null }[]>();
  for (const r of routes) {
    const parts: { driverId: string; pay: number | null }[] = [];
    // Each driver's days at their own rates (or their hours, per hour); null while no line of any has a rate.
    let total: number | null = null;
    for (const id of partsOf(r).keys()) {
      const route = toRoute(partOf(r, id)!);
      const share = hourShare.get(id);
      const counts = share
        ? paidCounts(route.counts, "hour", share[r.id] ?? 0)
        : paidCounts(withEntered(route.counts, route.entered), "stop", 0);
      const result = statementPay(counts, ratesOnly(rateRes.rates.get(id) ?? {}), zero);
      const priced = result.rows.some((x) => x.rate !== null);
      if (priced) total = Math.round(((total ?? 0) + result.pay) * 100) / 100;
      parts.push({ driverId: id, pay: priced ? Math.round(result.pay * 100) / 100 : null });
    }
    if (partsOf(r).size) {
      pay.set(r.id, total);
      payBy.set(r.id, parts);
    }
  }
  const checked = new Set(
    checkedRes.error
      ? []
      : ((checkedRes.data ?? []) as { driver_id: string; checked_at: string | null }[]).filter((x) => x.checked_at).map((x) => x.driver_id),
  );
  return { pay, payBy, off, checked };
}
