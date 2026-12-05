/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { addDays, daysBetween, todayIso } from "@/lib/dates";
import type { Formatters } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { getFormat, getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import { resolveWeek } from "../planning/week";
import type { Depot, Partner, PartnersData, ReqKey } from "./view";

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
type RosterRow = { depot_id: string; needed: number; filled: number };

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
  const { supabase } = await requireUser();
  const today = todayIso();
  const [t, f] = await Promise.all([getT("partners"), getFormat()]);

  const [partnersRes, depotsRes, placementsRes, requestsRes, nav] = await Promise.all([
    supabase.from("partners").select("id, name, mono, account_manager, contract_renews_on").order("sort"),
    supabase.from("depots").select("id, partner_id, city, district, shift_times, shift_window, contact").order("sort"),
    // Placements running today. A driver can hold several, one per partner depot.
    supabase.from("placements").select("driver_id, depot_id").lte("starts_on", today).or(`ends_on.is.null,ends_on.gte.${today}`),
    supabase.from("partner_requests").select("depot_id, starts_on, needed, filled").gte("starts_on", today).order("starts_on"),
    // Fill rate uses the same roster week the Planning page opens on.
    resolveWeek(supabase, "roster_days", "day", today, null, "upcoming"),
  ]);
  if (partnersRes.error) throw new Error(t.errors.loadPartners(partnersRes.error.message));
  if (depotsRes.error) throw new Error(t.errors.loadDepots(depotsRes.error.message));
  if (placementsRes.error) throw new Error(t.errors.loadPlacements(placementsRes.error.message));
  if (requestsRes.error) throw new Error(t.errors.loadRequests(requestsRes.error.message));

  let roster: RosterRow[] = [];
  if (nav) {
    const { data, error } = await supabase
      .from("roster_days")
      .select("depot_id, needed, filled")
      .gte("day", nav.week)
      .lte("day", addDays(nav.week, 6));
    if (error) throw new Error(t.errors.loadRoster(error.message));
    roster = (data ?? []) as RosterRow[];
  }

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

  const partners: Partner[] = partnerRows.map((p) => {
    const depotIds = new Set(depotRows.filter((d) => d.partner_id === p.id).map((d) => d.id));
    const drivers = driversIn(depotIds);
    const open = requests.filter((r) => depotIds.has(r.depot_id)).reduce((n, r) => n + Math.max(0, r.needed - r.filled), 0);
    let needed = 0;
    let filled = 0;
    for (const r of roster) {
      if (!depotIds.has(r.depot_id)) continue;
      needed += r.needed;
      filled += r.filled;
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
  };
}
