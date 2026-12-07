/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { may } from "@/lib/access";
import { addDays, daysBetween, mondayOf, todayIso } from "@/lib/dates";
import { RATES } from "@/lib/driver-pay";
import type { Formatters } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { getFormat, getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import { loadCoverage } from "@/lib/planning/coverage";
import { emptyRates, labelsOf, RATE_COLUMN, type Labels } from "@/lib/statement-pay";
import type { Depot, Partner, PartnersData, RateSet, ReqKey } from "./view";

type PartnerRow = {
  id: string;
  name: string;
  mono: string;
  account_manager: string | null;
  contract_renews_on: string | null;
};
type DepotRow = {
  id: string;
  partner_id: string;
  city: string;
  district: string;
  shift_times: string;
  shift_window: string;
  contact: string | null;
};
type RequestRow = {
  depot_id: string;
  starts_on: string;
  needed: number;
  filled: number;
};

/** Badge for a depot's next request that still has drivers to find. */
function requestState(requests: RequestRow[], today: string, t: Messages<"partners">, f: Formatters): { req: string; st: ReqKey } {
  const next = requests.find((r) => r.needed > r.filled);
  if (!next) return { req: t.req.allFilled, st: "ok" };
  const open = next.needed - next.filled;
  const days = daysBetween(today, next.starts_on);
  const when = f.dayMonth(next.starts_on);
  if (next.filled === 0 && days > 7) return { req: t.req.openFrom(open, when), st: "open" };
  return {
    req: t.req.toFillBy(open, when),
    st: days <= 2 ? "urgent" : "warn",
  };
}

/** Everything the Partners page shows, read as the signed-in user. */
export async function loadPartners(): Promise<PartnersData> {
  const { supabase, user } = await requireUser();
  const today = todayIso();
  const seeRates = may(user, "invoicing", 1);
  const [t, f] = await Promise.all([getT("partners"), getFormat()]);

  const [partnersRes, depotsRes, placementsRes, requestsRes, roster, ratesRes] = await Promise.all([
    supabase.from("partners").select("id, name, mono, account_manager, contract_renews_on").order("sort"),
    supabase.from("depots").select("id, partner_id, city, district, shift_times, shift_window, contact").order("sort"),
    // Placements running today. A driver can hold several, one per partner depot.
    supabase.from("placements").select("driver_id, depot_id").lte("starts_on", today).or(`ends_on.is.null,ends_on.gte.${today}`),
    supabase.from("partner_requests").select("depot_id, starts_on, needed, filled").gte("starts_on", today).order("starts_on"),
    // Fill rate: planned against needed drivers this week (the week the Planning page opens on).
    loadCoverage(supabase, mondayOf(today), addDays(mondayOf(today), 6)).catch((e: Error) => e),
    // Standard driver rates, newest first; only for those who may see pay. Older databases have none.
    seeRates
      ? supabase
          .from("partner_rates")
          .select(`partner_id, valid_from, ${RATES.map((k) => RATE_COLUMN[k]).join(", ")}`)
          .order("valid_from", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (partnersRes.error) throw new Error(t.errors.loadPartners(partnersRes.error.message));
  if (depotsRes.error) throw new Error(t.errors.loadDepots(depotsRes.error.message));
  if (placementsRes.error) throw new Error(t.errors.loadPlacements(placementsRes.error.message));
  if (requestsRes.error) throw new Error(t.errors.loadRequests(requestsRes.error.message));

  if (roster instanceof Error) throw new Error(t.errors.loadRoster(roster.message));

  const partnerRows = (partnersRes.data ?? []) as PartnerRow[];
  const depotRows = (depotsRes.data ?? []) as DepotRow[];
  const requests = (requestsRes.data ?? []) as RequestRow[];

  // Distinct drivers per depot: someone at two partners counts at both, but once at each.
  const placedAt = new Map<string, Set<string>>();
  for (const p of (placementsRes.data ?? []) as { driver_id: string; depot_id: string }[]) {
    if (!placedAt.has(p.depot_id)) placedAt.set(p.depot_id, new Set());
    placedAt.get(p.depot_id)!.add(p.driver_id);
  }
  const driversIn = (depotIds: Iterable<string>) => {
    const ids = new Set<string>();
    for (const id of depotIds) for (const d of placedAt.get(id) ?? []) ids.add(d);
    return ids.size;
  };
  const partnerName = new Map(partnerRows.map((p) => [p.id, p.name]));

  // Each partner's rates in its own words, from its latest statement ("Bezorging stop", "Normaal pakket").
  const labels = new Map<string, Labels["rates"]>();
  if (seeRates) {
    const { data: stmts } = await supabase.from("partner_statements").select("id, partner_id").order("created_at", { ascending: false });
    const latest = new Map<string, string>();
    for (const st of (stmts ?? []) as { id: string; partner_id: string | null }[])
      if (st.partner_id && !latest.has(st.partner_id)) latest.set(st.partner_id, st.id);
    if (latest.size) {
      const { data: routes } = await supabase
        .from("partner_statement_routes")
        .select("statement_id, position, lines:partner_statement_lines(position, description, quantity)")
        .in("statement_id", [...latest.values()])
        .order("position");
      type LabelRoute = { statement_id: string; lines: { position: number; description: string; quantity: unknown }[] };
      for (const [partnerId, statementId] of latest) {
        const lines = ((routes ?? []) as unknown as LabelRoute[])
          .filter((r) => r.statement_id === statementId)
          .flatMap((r) => r.lines.slice().sort((a, b) => a.position - b.position))
          .map((l) => ({ description: l.description, quantity: l.quantity === null ? null : Number(l.quantity) }));
        labels.set(partnerId, labelsOf(lines).rates);
      }
    }
  }

  const rateSets = new Map<string, RateSet[]>();
  for (const r of (ratesRes.error ? [] : (ratesRes.data ?? [])) as unknown as Record<string, unknown>[]) {
    const rates = emptyRates();
    for (const k of RATES) rates[k] = r[RATE_COLUMN[k]] === null ? null : Number(r[RATE_COLUMN[k]]);
    const id = r.partner_id as string;
    if (!rateSets.has(id)) rateSets.set(id, []);
    rateSets.get(id)!.push({ from: r.valid_from as string, rates });
  }

  const partners: Partner[] = partnerRows.map((p) => {
    const depotIds = new Set(depotRows.filter((d) => d.partner_id === p.id).map((d) => d.id));
    const drivers = driversIn(depotIds);
    const open = requests.filter((r) => depotIds.has(r.depot_id)).reduce((n, r) => n + Math.max(0, r.needed - r.filled), 0);
    let needed = 0;
    let filled = 0;
    for (const r of roster) {
      if (!depotIds.has(r.depotId)) continue;
      needed += r.needed;
      filled += Math.min(r.planned, r.needed);
    }
    const fillPct = needed > 0 ? Math.round((filled / needed) * 100) : null;
    return {
      id: p.id,
      name: p.name,
      mono: p.mono,
      depots: t.depotCount(depotIds.size),
      manager: t.manager(p.account_manager ?? t.notAssigned),
      drivers,
      open,
      fill: fillPct === null ? "—" : `${fillPct}%`,
      fillPct: fillPct ?? 0,
      contract: p.contract_renews_on ? t.contractRenews(f.date(p.contract_renews_on)) : t.noRenewal,
      raw: pickRaw(p, ["name", "mono", "account_manager", "contract_renews_on"]),
      rateSets: rateSets.get(p.id) ?? [],
      rateLabels: labels.get(p.id) ?? {},
    };
  });

  const depots: Depot[] = depotRows.map((d) => ({
    id: d.id,
    name: `${partnerName.get(d.partner_id) ?? ""} ${d.city}`.trim(),
    area: d.district,
    drivers: placedAt.get(d.id)?.size ?? 0,
    shift: d.shift_times,
    contact: d.contact ?? "—",
    raw: pickRaw(d, ["city", "district", "shift_times", "shift_window", "contact"]),
    ...requestState(
      requests.filter((r) => r.depot_id === d.id),
      today,
      t,
      f,
    ),
  }));

  // Each driver once, however many partners they work for.
  const placed = driversIn(depotRows.map((d) => d.id));
  const rates = partners.filter((p) => p.fill !== "—").map((p) => p.fillPct);
  const avgFill = rates.length ? `${Math.round(rates.reduce((a, b) => a + b, 0) / rates.length)}%` : "—";

  return {
    tiles: [
      { value: String(partners.length), label: t.tiles.partners },
      { value: String(depots.length), label: t.tiles.depots },
      { value: String(placed), label: t.tiles.placed },
      { value: avgFill, label: t.tiles.avgFill },
    ],
    partners,
    depots,
    rates: seeRates ? { canEdit: may(user, "invoicing", 2), ready: !ratesRes.error, today } : null,
  };
}
