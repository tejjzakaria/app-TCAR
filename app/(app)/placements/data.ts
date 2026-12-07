/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { loadArchived } from "@/lib/archive/server";
import { daysBetween, todayIso } from "@/lib/dates";
import { getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import type { Placement, PlacementsData, StatusKey, Ymd } from "./view";

/** A placement ending within this many days is "ending soon". */
const ENDING_DAYS = 60;

const ymd = (iso: string): Ymd => [+iso.slice(0, 4), +iso.slice(5, 7), +iso.slice(8, 10)];

/** Status of a placement on `today`. */
export function placementStatus(startsOn: string, endsOn: string | null, today: string): StatusKey {
  if (startsOn > today) return "starting";
  if (endsOn && endsOn < today) return "ended";
  if (endsOn && daysBetween(today, endsOn) <= ENDING_DAYS) return "ending";
  return "active";
}

/** Everything the Placements page shows, read as the signed-in user. */
export async function loadPlacements(): Promise<PlacementsData> {
  const { supabase } = await requireUser();
  const today = todayIso();
  const year = today.slice(0, 4);
  const [t, tc] = await Promise.all([getT("placements"), getT("common")]);

  const [{ data, error }, notesRes, archived] = await Promise.all([
    supabase
      .from("placements")
      .select(
        "id, driver_id, depot_id, contract_type, starts_on, ends_on, route, partner_ref, driver:drivers(full_name), depot:depots(city, partner:partners(id, name))",
      )
      .order("starts_on"),
    // Notes on their own: a database without the column (migration 20261208170000) still shows the page.
    supabase.from("placements").select("id, note").not("note", "is", null),
    loadArchived(supabase),
  ]);
  if (error) throw new Error(t.errors.load(error.message));
  const notes = new Map(((notesRes.error ? [] : notesRes.data) ?? []).map((n) => [n.id as string, n.note as string]));

  // Archived drivers' placements are left out.
  const placements: Placement[] = (data ?? [])
    .filter((r) => !archived.drivers.has(r.driver_id as string))
    .map((r) => {
      const driver = r.driver as unknown as { full_name: string } | null;
      const depot = r.depot as unknown as {
        city: string;
        partner: { id: string; name: string } | null;
      } | null;
      const startsOn = r.starts_on as string;
      const endsOn = r.ends_on as string | null;
      const k = placementStatus(startsOn, endsOn, today);
      return {
        id: r.id as string,
        driverId: r.driver_id as string,
        depotId: r.depot_id as string,
        partnerId: depot?.partner?.id ?? null,
        name: driver?.full_name ?? tc.unknownDriver,
        partner: depot ? (depot.partner ? `${depot.partner.name} · ${depot.city}` : depot.city) : "—",
        type: r.contract_type === "Fixed-term" ? "Fixed-term" : "Agency",
        start: ymd(startsOn),
        end: endsOn ? ymd(endsOn) : null,
        startsOn,
        endsOn,
        route: (r.route as string | null) ?? null,
        partnerRef: (r.partner_ref as string | null) ?? null,
        note: notes.get(r.id as string) ?? null,
        k,
        endedThisYear: k === "ended" && endsOn !== null && endsOn.slice(0, 4) === year,
        raw: { ...pickRaw(r, ["contract_type", "starts_on", "ends_on", "route", "partner_ref"]), note: notes.get(r.id as string) ?? null },
      };
    });

  const counts: Record<StatusKey, number> = {
    active: 0,
    starting: 0,
    ending: 0,
    ended: 0,
  };
  for (const p of placements) {
    if (p.k === "active" || p.k === "ending") counts.active += 1;
    if (p.k === "starting") counts.starting += 1;
    if (p.k === "ending") counts.ending += 1;
    if (p.endedThisYear) counts.ended += 1;
  }

  return { placements, counts, today };
}
