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
import type { Balance, LeaveData } from "./view";

type SummaryRow = {
  driver_id: string;
  year: number;
  kind: "Holiday" | "ATV";
  entitled_hours: number | string;
  carried_over_hours: number | string;
  adjustment_hours: number | string;
  taken_hours: number | string;
  balance_hours: number | string;
};
type BalanceRow = {
  id: string;
  driver_id: string;
  year: number;
  kind: "Holiday" | "ATV";
  entitled_hours: number | string;
  carried_over_hours: number | string;
  adjustment_hours: number | string;
  note: string | null;
};
type TakenRow = { driver_id: string; kind: "Holiday" | "ATV"; month: string; hours: number | string };

function editable(b: BalanceRow | undefined) {
  if (!b) return { id: null, raw: {} };
  const raw = pickRaw(b, ["entitled_hours", "carried_over_hours", "adjustment_hours", "note"]);
  for (const k of ["entitled_hours", "carried_over_hours", "adjustment_hours"]) raw[k] = Number(raw[k]);
  return { id: b.id, raw };
}

/** Holiday and ATV balances per driver and year. Leave area only. */
export async function loadLeave(): Promise<LeaveData> {
  const { supabase, allowed } = await requireAccess("leave");
  const thisYear = +todayIso().slice(0, 4);
  if (!allowed) return { allowed: false, balances: [], thisYear };
  const tc = await getT("common");

  const [summary, taken, drivers, stored, archived] = await Promise.all([
    fetchAll<SummaryRow>(
      (from, to) =>
        supabase
          .from("leave_summary")
          .select("driver_id, year, kind, entitled_hours, carried_over_hours, adjustment_hours, taken_hours, balance_hours")
          .order("driver_id")
          .order("year")
          .order("kind")
          .range(from, to),
      "leave balances",
    ),
    fetchAll<TakenRow>(
      (from, to) => supabase.from("leave_taken").select("driver_id, kind, month, hours").order("id").range(from, to),
      "leave taken",
    ),
    fetchAll<{ id: string; full_name: string; status: string }>(
      (from, to) => supabase.from("drivers").select("id, full_name, status").order("id").range(from, to),
      "drivers",
    ),
    fetchAll<BalanceRow>(
      (from, to) =>
        supabase
          .from("leave_balances")
          .select("id, driver_id, year, kind, entitled_hours, carried_over_hours, adjustment_hours, note")
          .order("id")
          .range(from, to),
      "leave balance rows",
    ),
    loadArchived(supabase),
  ]);

  // The stored balance row behind each summary line, for editing.
  const storedOf = new Map(stored.map((b) => [`${b.driver_id}|${b.year}|${b.kind}`, b]));

  const driverOf = new Map(drivers.map((d) => [d.id, d]));
  // Hours taken per driver, year and kind, by month (1–12).
  const byMonth = new Map<string, number[]>();
  for (const t of taken) {
    const key = `${t.driver_id}|${t.month.slice(0, 4)}|${t.kind}`;
    const months = byMonth.get(key) ?? Array<number>(12).fill(0);
    months[+t.month.slice(5, 7) - 1] += Number(t.hours);
    byMonth.set(key, months);
  }

  // One row per driver and year, with Holiday and ATV side by side.
  const rows = new Map<string, Balance>();
  for (const s of summary) {
    // Archived drivers are left out.
    if (archived.drivers.has(s.driver_id)) continue;
    const key = `${s.driver_id}|${s.year}`;
    let b = rows.get(key);
    if (!b) {
      const d = driverOf.get(s.driver_id);
      b = {
        key,
        driverId: s.driver_id,
        driver: d?.full_name ?? tc.unknownDriver,
        status: d?.status ?? "",
        year: s.year,
        holiday: null,
        atv: null,
      };
      rows.set(key, b);
    }
    const part = {
      entitled: Number(s.entitled_hours),
      carried: Number(s.carried_over_hours),
      adjustment: Number(s.adjustment_hours),
      taken: Number(s.taken_hours),
      balance: Number(s.balance_hours),
      months: byMonth.get(`${s.driver_id}|${s.year}|${s.kind}`) ?? null,
      ...editable(storedOf.get(`${s.driver_id}|${s.year}|${s.kind}`)),
    };
    if (s.kind === "Holiday") b.holiday = part;
    else b.atv = part;
  }

  const balances = [...rows.values()].sort((a, b) => b.year - a.year || a.driver.localeCompare(b.driver));
  return { allowed: true, balances, thisYear };
}
