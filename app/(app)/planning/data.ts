/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { addDays, todayIso } from "@/lib/dates";
import { getFormat, getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { isoWeek, resolveWeek, weekRangeLabel } from "./week";
import type { Day, Depot, OpenShift, PlanningData } from "./view";

type DepotRow = {
  id: string;
  city: string;
  shift_window: string;
  partner: { name: string } | null;
};
type RosterRow = {
  depot_id: string;
  day: string;
  needed: number;
  filled: number;
};

/** Everything the Planning page shows for one roster week, read as the signed-in user. */
export async function loadPlanning(requestedWeek: string | null): Promise<PlanningData> {
  const { supabase } = await requireUser();
  const today = todayIso();
  const [t, f] = await Promise.all([getT("planning"), getFormat()]);

  const [nav, depotsRes] = await Promise.all([
    resolveWeek(supabase, "roster_days", "day", today, requestedWeek, "upcoming"),
    supabase.from("depots").select("id, city, shift_window, partner:partners(name)").order("sort"),
  ]);
  if (depotsRes.error) throw new Error(t.errors.loadDepots(depotsRes.error.message));
  const depotRows = (depotsRes.data ?? []) as unknown as DepotRow[];

  if (!nav)
    return {
      week: null,
      prevWeek: null,
      nextWeek: null,
      days: [],
      depots: [],
      openShifts: [],
    };

  const { data, error } = await supabase
    .from("roster_days")
    .select("depot_id, day, needed, filled")
    .gte("day", nav.week)
    .lte("day", addDays(nav.week, 6));
  if (error) throw new Error(t.errors.loadRoster(error.message));

  const dates = Array.from({ length: 7 }, (_, i) => addDays(nav.week, i));
  const days: Day[] = dates.map((iso) => ({
    iso,
    d: f.weekday(iso).toUpperCase(),
    n: +iso.slice(8, 10),
  }));

  const cell = new Map<string, [number, number]>();
  for (const r of (data ?? []) as RosterRow[]) cell.set(`${r.depot_id}|${r.day}`, [r.needed, r.filled]);

  const depots: Depot[] = depotRows.map((d) => ({
    id: d.id,
    name: d.partner?.name ?? d.city,
    area: d.city,
    w: dates.map((iso) => cell.get(`${d.id}|${iso}`) ?? [0, 0]),
  }));

  // Open shifts in day order, then depot order.
  const openShifts: OpenShift[] = [];
  dates.forEach((iso, i) => {
    depotRows.forEach((d, j) => {
      const [need, fill] = depots[j].w[i];
      if (fill >= need) return;
      openShifts.push({
        key: `${d.id}-${i}`,
        depotId: d.id,
        day: iso,
        depot: d.partner ? `${d.partner.name} · ${d.city}` : d.city,
        when: `${f.weekdayDay(iso)} · ${d.shift_window}`,
        need,
        fill,
      });
    });
  });

  return {
    week: {
      monday: nav.week,
      label: t.weekLabel(isoWeek(nav.week)),
      range: weekRangeLabel(nav.week, f),
    },
    prevWeek: nav.prev,
    nextWeek: nav.next,
    days,
    depots,
    openShifts,
  };
}
