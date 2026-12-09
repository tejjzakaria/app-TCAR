/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { loadArchived } from "@/lib/archive/server";
import { todayIso } from "@/lib/dates";
import { fetchAll } from "@/lib/fetch-all";
import { getT } from "@/lib/i18n/server";
import { requireAccess } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import type { ChargeLine, DeductionsData } from "./view";

type One<T> = T | null;
type Row = {
  id: string;
  kind: string;
  occurred_on: string | null;
  amount: number | string;
  /** Before migration 20261209140000 there is no fee. */
  admin_fee?: number | string;
  description: string | null;
  location: string | null;
  reference: string | null;
  plate: string | null;
  status: string;
  recorded_on: string | null;
  settled_on: string | null;
  driver: One<{ id: string; full_name: string }>;
  vehicle: One<{ id: string; plate: string }>;
  payments: { pay_month: string; amount: number | string; deducted_on: string | null }[];
};

const cents = (v: number) => Math.round(v * 100) / 100;

/** Fines, damage and other charges passed on to drivers. Deductions area only. */
export async function loadDeductions(): Promise<DeductionsData> {
  const { supabase, allowed } = await requireAccess("deductions");
  const year = +todayIso().slice(0, 4);
  if (!allowed) return { allowed: false, charges: [], year };
  const tc = await getT("common");

  const read = (fee: boolean) =>
    fetchAll<Row>(
      (from, to) =>
        supabase
          .from("driver_charges")
          .select(
            `id, kind, occurred_on, amount, ${fee ? "admin_fee, " : ""}description, location, reference, plate, status, recorded_on, settled_on, ` +
              "driver:drivers(id, full_name), vehicle:vehicles(id, plate), payments:driver_charge_payments(pay_month, amount, deducted_on)",
          )
          .order("occurred_on", { ascending: false, nullsFirst: false })
          .order("id")
          .range(from, to),
      "fines and damage",
    );
  const [all, archived] = await Promise.all([
    // Without the fee while the database has none yet (migration 20261209140000).
    read(true).catch((e: Error) => (/admin_fee/.test(e.message) ? read(false) : Promise.reject(e))),
    loadArchived(supabase),
  ]);
  // Charges of archived drivers (or of an archived vehicle with no driver) are left out.
  const rows = all.filter((r) => (r.driver ? !archived.drivers.has(r.driver.id) : !(r.vehicle?.id && archived.vehicles.has(r.vehicle.id))));

  const charges: ChargeLine[] = rows.map((r) => {
    const amount = Number(r.amount);
    const adminFee = Number(r.admin_fee ?? 0);
    const total = cents(amount + adminFee);
    const payments = (r.payments ?? []).map((p) => ({
      month: p.pay_month.slice(0, 7),
      amount: Number(p.amount),
      deductedOn: p.deducted_on,
    }));
    const deducted = cents(payments.reduce((t, p) => t + p.amount, 0));
    const closed = r.status === "Settled" || r.status === "Waived";
    return {
      id: r.id,
      driverId: r.driver?.id ?? null,
      driver: r.driver?.full_name ?? tc.unknownDriver,
      kind: r.kind,
      date: r.occurred_on ?? r.recorded_on,
      amount,
      adminFee,
      total,
      deducted,
      open: closed ? 0 : Math.max(0, cents(total - deducted)),
      status: r.status,
      description: r.description,
      location: r.location,
      reference: r.reference,
      plate: r.vehicle?.plate ?? r.plate,
      settledOn: r.settled_on,
      payments: payments.sort((a, b) => a.month.localeCompare(b.month)),
      raw: {
        ...pickRaw(r, ["kind", "occurred_on"]),
        amount,
        ...(r.admin_fee === undefined ? {} : { admin_fee: adminFee }),
        ...pickRaw(r, ["description", "location", "reference", "plate", "status", "recorded_on", "settled_on"]),
      },
    };
  });

  return { allowed: true, charges, year };
}
