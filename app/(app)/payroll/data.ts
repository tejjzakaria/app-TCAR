/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { addDays, daysBetween, todayIso } from "@/lib/dates";
import { requireAccess } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import type { NewPeriodDefaults, PayrollData, PeriodLine } from "./view";

type Row = {
  id: string;
  employer: string;
  adp_client_number: string | null;
  year: number;
  period: number;
  starts_on: string;
  ends_on: string;
  status: string;
  exported_at: string | null;
  lines: { count: number }[] | null;
};

const DEFAULT_EMPLOYER = "Team Cargo";

/** Payroll periods, newest first, with how many pay lines each has. Payroll area only. */
export async function loadPayroll(): Promise<PayrollData> {
  const { supabase, allowed } = await requireAccess("payroll");
  const today = todayIso();
  if (!allowed) return { allowed: false, periods: [], today, defaults: null };

  const { data, error } = await supabase
    .from("payroll_periods")
    .select("id, employer, adp_client_number, year, period, starts_on, ends_on, status, exported_at, lines:payroll_lines(count)")
    .order("starts_on", { ascending: false })
    .order("employer");
  if (error) throw new Error(`Could not load the payroll periods: ${error.message}`);

  const periods: PeriodLine[] = ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id,
    employer: r.employer,
    adpClientNumber: r.adp_client_number,
    year: r.year,
    period: r.period,
    startsOn: r.starts_on,
    endsOn: r.ends_on,
    status: r.status,
    exportedAt: r.exported_at,
    lines: r.lines?.[0]?.count ?? 0,
    raw: pickRaw(r, ["employer", "adp_client_number", "starts_on", "ends_on", "status"]),
  }));

  return { allowed: true, periods, today, defaults: nextPeriod(periods, today) };
}

/**
 * The period after the latest one of the main employer: the next number,
 * starting the day after it ends. Monthly periods (the 1st to the end of the
 * month) are followed by the next month, up to 12 a year; others keep their
 * length, up to 13 a year (four-weekly).
 */
function nextPeriod(periods: PeriodLine[], today: string): NewPeriodDefaults {
  const own = periods.filter((p) => p.employer === DEFAULT_EMPLOYER);
  const last = (own.length ? own : periods).reduce<PeriodLine | null>(
    (a, p) => (!a || p.year > a.year || (p.year === a.year && p.period > a.period) ? p : a),
    null,
  );
  if (!last) return { employer: DEFAULT_EMPLOYER, adpClientNumber: null, year: +today.slice(0, 4), period: 1, startsOn: null, endsOn: null };
  const startsOn = addDays(last.endsOn, 1);
  const monthly = last.startsOn.endsWith("-01") && startsOn.endsWith("-01");
  const wraps = last.period >= (monthly ? 12 : 13);
  return {
    employer: last.employer,
    adpClientNumber: last.adpClientNumber,
    year: wraps ? last.year + 1 : last.year,
    period: wraps ? 1 : last.period + 1,
    startsOn,
    endsOn: monthly ? monthEnd(startsOn) : addDays(startsOn, daysBetween(last.startsOn, last.endsOn)),
  };
}

/** "2027-02-01" → "2027-02-28". */
function monthEnd(firstOfMonth: string): string {
  const [y, m] = firstOfMonth.split("-").map(Number);
  return addDays(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01`, -1);
}
