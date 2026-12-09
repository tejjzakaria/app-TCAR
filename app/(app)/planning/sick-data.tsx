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
  handled_at: string | null;
  handled_by: string | null;
  recovered_at?: string | null;
  recovered_by?: string | null;
  driver: { full_name: string; phone: string | null } | null;
};

/**
 * Sick reports from the driver app. By default the ones nobody handled yet
 * (the last two weeks), for Planning. With `history`, handled ones too, over
 * `days` (Leave, the driver page); with `driverId`, one driver's only.
 * Withdrawn reports (the driver undid them) never show.
 */
export async function loadSickReports(
  opts: { history?: boolean; days?: number; driverId?: string } = {},
): Promise<{ reports: SickReport[]; canHandle: boolean; days: number }> {
  const days = opts.days ?? 14;
  const [{ supabase, allowed }, edit, leave] = await Promise.all([
    requireAccess("planning", 1),
    requireAccess("planning", 2),
    requireAccess("leave", 1),
  ]);
  // Leave people read them too (the history), but only Planning handles them.
  if (!allowed && !(opts.history && leave.allowed)) return { reports: [], canHandle: false, days };
  const query = (cols: string) => {
    let q = supabase
      .from("sick_reports")
      .select(cols)
      .is("withdrawn_at", null)
      .gte("created_at", `${addDays(todayIso(), -days)}T00:00:00Z`)
      .order("created_at", { ascending: false })
      .limit(opts.history ? 200 : 50);
    if (!opts.history) q = q.is("handled_at", null);
    if (opts.driverId) q = q.eq("driver_id", opts.driverId);
    return q;
  };
  const base =
    "id, driver_id, starts_on, back, back_on, note, callback, released, created_at, handled_at, handled_by, driver:drivers(full_name, phone)";
  let { data, error } = await query(`${base}, recovered_at, recovered_by`);
  // Before 20261209210000_sick_recovered there is no recovery yet.
  if (error) ({ data, error } = await query(base));
  // Before the migration the table is not there: show nothing rather than break Planning.
  if (error) return { reports: [], canHandle: false, days };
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
    days,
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
      handledAt: r.handled_at,
      handledBy: r.handled_by,
      recoveredAt: r.recovered_at ?? null,
      recoveredBy: r.recovered_by ?? null,
      released: (r.released ?? [])
        .map((id) => shifts.get(id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s))
        .sort((a, b) => a.day.localeCompare(b.day)),
    })),
  };
}

async function SickReportsLoader() {
  const data = await loadSickReports();
  return data.reports.length ? <SickReports reports={data.reports} canHandle={data.canHandle} /> : null;
}

async function SickHistoryLoader({ driverId, days }: { driverId?: string; days: number }) {
  const data = await loadSickReports({ history: true, days, driverId });
  // On the driver page, nothing when they never reported sick; under Leave, an empty note.
  if (driverId && !data.reports.length) return null;
  return <SickReports reports={data.reports} canHandle={data.canHandle} history={{ days, driverId }} />;
}

/** Every sick report of the last `days` days, handled or not: under Leave and on the driver page. */
export function SickHistorySlot({ driverId, days }: { driverId?: string; days: number }) {
  return (
    <Suspense fallback={null}>
      <SickHistoryLoader driverId={driverId} days={days} />
    </Suspense>
  );
}

/** The sick reports panel on Planning, loading on its own so the board does not wait. */
export function SickReportsSlot() {
  return (
    <Suspense fallback={null}>
      <SickReportsLoader />
    </Suspense>
  );
}
