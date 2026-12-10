/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { parseDepotVans, parseHours, parseIncidents, parseKpis, parseRequests, parseTeam, parseTeamWeek, TEAM_ALERTS, type RawTeam, type RawTeamWeek, type TeamAlert, type TeamRole } from "@/lib/driver-team";
import { getDriver, requireDriver } from "./driver";

/**
 * The signed-in driver's role beyond driving (a voorman and their depots), or
 * null. Cached per request, so the layout's switch and tab bar and the page
 * share it. Before migration 20261209070000 the function is missing: no role.
 */
export const getTeamRole = cache(async (): Promise<TeamRole | null> => {
  const d = await getDriver();
  if (d.state !== "ok") return null;
  const { data, error } = await d.supabase.rpc("driver_team_role");
  if (error || !data) return null;
  const r = data as { role: string; depots: { id: string; partner: string; city: string; district: string }[] | null };
  if (r.role !== "voorman" || !r.depots?.length) return null;
  return { role: "voorman", depots: r.depots };
});

/** The signed-in voorman; anyone else goes back to their own Today page. */
export const requireVoorman = cache(async () => {
  const [d, role] = await Promise.all([requireDriver(), getTeamRole()]);
  if (!role) redirect("/driver");
  return { ...d, role };
});

/** The Board: every shift at the voorman's depots in the week starting on `monday`. */
export async function loadTeamWeek(monday: string) {
  const { supabase } = await requireVoorman();
  const { data, error } = await supabase.rpc("voorman_week", { week_start: monday });
  if (error) throw new Error(error.message);
  if (!data) redirect("/driver");
  return parseTeamWeek(data as RawTeamWeek);
}

/** The Team list: the drivers of the voorman's depots. */
export async function loadTeam() {
  const { supabase } = await requireVoorman();
  const { data, error } = await supabase.rpc("voorman_team");
  if (error) throw new Error(error.message);
  if (!data) redirect("/driver");
  return parseTeam(data as RawTeam);
}

/** What waits on the voorman: their team's leave and swaps at their depots. Empty before migration 20261209080000. */
export const loadTeamRequests = cache(async () => {
  const { supabase } = await requireVoorman();
  const { data, error } = await supabase.rpc("voorman_requests");
  if (error || !data) return { leave: [], swaps: [] };
  return parseRequests(data as Parameters<typeof parseRequests>[0]);
});

/** How many requests wait on the signed-in voorman, for the tab's badge (0 for anyone else). */
export async function countTeamRequests(): Promise<number> {
  const d = await getDriver();
  if (d.state !== "ok") return 0;
  const { data, error } = await d.supabase.rpc("voorman_requests");
  if (error || !data) return 0;
  const r = data as { leave: unknown[] | null; swaps: unknown[] | null };
  return (r.leave?.length ?? 0) + (r.swaps?.length ?? 0);
}

/** The vans of the voorman's depots on a day, and the incidents of the last 60 days. */
export async function loadTeamVans(day: string) {
  const { supabase } = await requireVoorman();
  const [vans, incidents] = await Promise.all([supabase.rpc("voorman_depot_vans", { day }), supabase.rpc("voorman_incidents")]);
  if (vans.error) throw new Error(vans.error.message);
  return {
    vans: parseDepotVans(vans.data as Parameters<typeof parseDepotVans>[0]),
    incidents: incidents.error ? [] : parseIncidents(incidents.data as Parameters<typeof parseIncidents>[0]),
  };
}

/** The alerts the voorman turned off. `ready` is false before migration 20261209090000. */
export async function loadTeamAlerts(): Promise<{ ready: boolean; off: TeamAlert[] }> {
  const { supabase } = await requireVoorman();
  const { data, error } = await supabase.rpc("voorman_alerts");
  if (error || !data) return { ready: false, off: [] };
  const off = ((data as { off: string[] | null }).off ?? []).filter((k): k is TeamAlert => (TEAM_ALERTS as readonly string[]).includes(k));
  return { ready: true, off };
}

/** The voorman's KPIs over the last `weeks` full weeks; null before migration 20261209100000. */
export async function loadTeamKpis(weeks: number) {
  const { supabase } = await requireVoorman();
  const { data, error } = await supabase.rpc("voorman_kpis", { weeks });
  if (error || !data) return null;
  return parseKpis(data as Parameters<typeof parseKpis>[0]);
}

/** A past day's shifts at the voorman's depots with their clock and hours; null before migration 20261209220000. */
export async function loadTeamHours(day: string) {
  const { supabase } = await requireVoorman();
  const { data, error } = await supabase.rpc("voorman_hours", { day });
  if (error || !data) return null;
  return parseHours(data as Parameters<typeof parseHours>[0]);
}
