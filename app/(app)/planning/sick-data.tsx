/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { Suspense } from "react";
import { addDays, todayIso } from "@/lib/dates";
import { requireAccess } from "@/lib/supabase/server";
import { SickReports, type SickReport } from "./SickReports";

type Row = {
  id: string;
  driver_id: string;
  starts_on: string;
  back: SickReport["back"];
  back_on: string | null;
  note: string | null;
  callback: boolean;
  released: string[] | null;
  created_at: string;
  driver: { full_name: string; phone: string | null } | null;
};

/** Sick reports from the driver app that nobody handled yet (the last two weeks). */
export async function loadSickReports(): Promise<{ reports: SickReport[]; canHandle: boolean }> {
  const [{ supabase, allowed }, edit] = await Promise.all([requireAccess("planning", 1), requireAccess("planning", 2)]);
  if (!allowed) return { reports: [], canHandle: false };
  const { data, error } = await supabase
    .from("sick_reports")
    .select("id, driver_id, starts_on, back, back_on, note, callback, released, created_at, driver:drivers(full_name, phone)")
    .is("withdrawn_at", null)
    .is("handled_at", null)
    .gte("created_at", `${addDays(todayIso(), -14)}T00:00:00Z`)
    .order("created_at", { ascending: false })
    .limit(50);
  // Before the migration the table is not there: show nothing rather than break Planning.
  if (error) return { reports: [], canHandle: false };
  const rows = (data ?? []) as unknown as Row[];

  const ids = rows.flatMap((r) => r.released ?? []);
  const shifts = new Map<string, { day: string; route: string | null; where: string }>();
  if (ids.length) {
    const { data: ps } = await supabase
      .from("plan_shifts")
      .select("id, day, route, depot:depots(city, partner:partners(name))")
      .in("id", ids);
    for (const s of (ps ?? []) as unknown as {
      id: string;
      day: string;
      route: string | null;
      depot: { city: string; partner: { name: string } | null } | null;
    }[]) {
      shifts.set(s.id, { day: s.day, route: s.route, where: s.depot ? `${s.depot.partner?.name ?? ""} ${s.depot.city}`.trim() : "" });
    }
  }

  return {
    canHandle: edit.allowed,
    reports: rows.map((r) => ({
      id: r.id,
      driverId: r.driver_id,
      driver: r.driver?.full_name ?? "—",
      phone: r.driver?.phone ?? null,
      startsOn: r.starts_on,
      back: r.back,
      backOn: r.back_on,
      note: r.note,
      callback: r.callback,
      createdAt: r.created_at,
      released: (r.released ?? [])
        .map((id) => shifts.get(id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s))
        .sort((a, b) => a.day.localeCompare(b.day)),
    })),
  };
}

async function SickReportsLoader() {
  const data = await loadSickReports();
  return data.reports.length ? <SickReports {...data} /> : null;
}

/** The sick reports panel on Planning, loading on its own so the board does not wait. */
export function SickReportsSlot() {
  return (
    <Suspense fallback={null}>
      <SickReportsLoader />
    </Suspense>
  );
}
