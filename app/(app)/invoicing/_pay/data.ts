/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { may } from "@/lib/access";
import { todayIso } from "@/lib/dates";
import { getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { NUMBER_FIELDS, type DriverPayData, type PayNumbers, type PayRow, type PayStatus } from "./types";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** The first month with contractor pay in the portal (the Betalingen import starts in 2026). */
const FIRST = "2026-01";

const shift = (ym: string, by: number) => {
  const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
};

/** The months to pick from, newest first: from January 2026 to this month. */
function monthList(today: string) {
  const out: string[] = [];
  for (let m = today.slice(0, 7); m >= FIRST; m = shift(m, -1)) out.push(m);
  return out;
}

/** The month asked for, or last month (pay is worked out after a month ends). */
export function payMonth(asked: string | null) {
  const now = todayIso().slice(0, 7);
  if (asked && MONTH.test(asked) && asked >= FIRST && asked <= now) return asked;
  const last = shift(now, -1);
  return last < FIRST ? FIRST : last;
}

/** A table the migration has not added yet (PostgREST: not in the schema cache). */
const missingTable = (code: string | undefined) => code === "PGRST205" || code === "42P01";

type Embedded<T> = T | T[] | null;
const one = <T>(v: Embedded<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

type DbRow = Record<string, unknown> & {
  id: string;
  driver_id: string;
  partner_id: string | null;
  client: string | null;
  route: string | null;
  cost_entity: string | null;
  status: PayStatus;
  notes: string | null;
  source: string | null;
  driver: Embedded<{ full_name: string; business: Embedded<{ company_name: string; agency: Embedded<{ name: string }> }> }>;
  partner: Embedded<{ name: string }>;
  vehicle: Embedded<{ plate: string }>;
};

/** Every contractor's pay rows for one month, read as the signed-in user. */
export async function loadDriverPay(asked: string | null): Promise<DriverPayData> {
  const { supabase, user } = await requireUser();
  const t = await getT("invoicing");
  const month = payMonth(asked);
  const months = monthList(todayIso());

  const [rowsRes, partnersRes, contractorsRes] = await Promise.all([
    supabase
      .from("driver_months")
      .select(
        "*, driver:drivers(full_name, business:driver_business(company_name, agency:agencies(name))), partner:partners(name), vehicle:vehicles(plate)",
      )
      .eq("month", `${month}-01`)
      .order("created_at"),
    supabase.from("partners").select("id, name").order("sort"),
    supabase
      .from("drivers")
      .select("id, months:driver_months(id)")
      .eq("engagement", "Contractor")
      .eq("status", "Working")
      .eq("months.month", `${month}-01`),
  ]);
  if (missingTable(rowsRes.error?.code) || contractorsRes.error?.code === "42703") return { available: false, month, months };
  if (rowsRes.error) throw new Error(t.pay.couldNotLoad(rowsRes.error.message));
  if (partnersRes.error) throw new Error(t.pay.couldNotLoad(partnersRes.error.message));
  if (contractorsRes.error) throw new Error(t.pay.couldNotLoad(contractorsRes.error.message));

  const rows: PayRow[] = (rowsRes.data as DbRow[]).map((r) => {
    const driver = one(r.driver);
    const business = one(driver?.business ?? null);
    const numbers = Object.fromEntries(
      NUMBER_FIELDS.map((k) => [
        k,
        r[k] === null || r[k] === undefined ? (k.endsWith("_rate") || k === "revenue" ? null : 0) : Number(r[k]),
      ]),
    ) as unknown as PayNumbers;
    return {
      ...numbers,
      id: r.id,
      driverId: r.driver_id,
      driver: driver?.full_name ?? "—",
      company: business?.company_name ?? null,
      agency: one(business?.agency ?? null)?.name ?? null,
      partnerId: r.partner_id,
      partner: one(r.partner)?.name ?? null,
      client: r.client,
      route: r.route,
      plate: one(r.vehicle)?.plate ?? null,
      costEntity: r.cost_entity,
      status: r.status,
      notes: r.notes,
      source: r.source,
    };
  });
  rows.sort((a, b) => a.driver.localeCompare(b.driver, "nl") || (a.partner ?? a.client ?? "").localeCompare(b.partner ?? b.client ?? ""));

  const contractors = (contractorsRes.data ?? []) as { id: string; months: { id: string }[] }[];
  return {
    available: true,
    month,
    months,
    rows,
    partners: partnersRes.data ?? [],
    missing: contractors.filter((c) => c.months.length === 0).length,
    canEdit: may(user, "invoicing", 2),
    canDelete: may(user, "invoicing", 3),
  };
}
