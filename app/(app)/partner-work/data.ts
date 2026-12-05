/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { fetchAll } from "@/lib/fetch-all";
import { resolveMonth } from "@/lib/month-nav";
import { monthBounds } from "@/lib/months";
import { requireAccess } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import type { PartnerWorkData, WorkLine } from "./view";

type One<T> = T | null;
type Row = {
  id: string;
  partner_id: string;
  work_date: string;
  period_end: string | null;
  route: string | null;
  driver_id: string | null;
  driver_name: string | null;
  activity: string | null;
  vehicle_class: string | null;
  break_minutes: number | null;
  hours: number | null;
  stops: number | null;
  stops_delivered: number | null;
  stops_billable: number | null;
  quantity: number | null;
  rate: number | null;
  amount: number | null;
  source: string;
  note: string | null;
  partner: One<{ name: string }>;
  depot: One<{ city: string }>;
  driver: One<{ full_name: string }>;
};

const n = (v: number | string | null) => (v === null ? null : Number(v));

/** One month of what partners paid for, per route and day. Partner work area only. */
export async function loadPartnerWork(requested: string | null): Promise<PartnerWorkData> {
  const { supabase, allowed } = await requireAccess("partner_work");
  if (!allowed) return { allowed: false, month: null, months: [], lines: [] };

  const nav = await resolveMonth(supabase, "partner_work", "work_date", requested, "amount");
  if (!nav) return { allowed: true, month: null, months: [], lines: [] };

  const { first, last } = monthBounds(nav.month);
  const rows = await fetchAll<Row>(
    (from, to) =>
      supabase
        .from("partner_work")
        .select(
          "id, partner_id, work_date, period_end, route, driver_id, driver_name, activity, vehicle_class, break_minutes, hours, stops, stops_delivered, stops_billable, quantity, rate, amount, source, note, " +
            "partner:partners(name), depot:depots(city), driver:drivers(full_name)",
        )
        .gte("work_date", first)
        .lte("work_date", last)
        .order("work_date", { ascending: false })
        .order("route", { nullsFirst: false })
        .order("id")
        .range(from, to),
    "partner work",
  );

  const lines: WorkLine[] = rows.map((r) => ({
    id: r.id,
    partnerId: r.partner_id,
    partner: r.partner?.name ?? r.partner_id,
    depot: r.depot?.city ?? null,
    date: r.work_date,
    periodEnd: r.period_end,
    route: r.route,
    driverId: r.driver_id,
    driver: r.driver?.full_name ?? null,
    driverAsWritten: r.driver_name,
    activity: r.activity,
    vehicleClass: r.vehicle_class,
    hours: n(r.hours),
    stops: r.stops,
    delivered: r.stops_delivered,
    billable: r.stops_billable,
    quantity: n(r.quantity),
    rate: n(r.rate),
    amount: n(r.amount),
    source: r.source,
    note: r.note,
    raw: {
      ...pickRaw(r, [
        "work_date",
        "route",
        "driver_name",
        "activity",
        "vehicle_class",
        "break_minutes",
        "hours",
        "stops",
        "stops_delivered",
        "stops_billable",
        "quantity",
        "rate",
        "amount",
        "note",
      ]),
      hours: n(r.hours),
      quantity: n(r.quantity),
      rate: n(r.rate),
      amount: n(r.amount),
    },
  }));

  return { allowed: true, month: nav.month, months: nav.months, lines };
}
