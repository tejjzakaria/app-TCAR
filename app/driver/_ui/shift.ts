/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { DriverShift } from "@/lib/supabase/driver";

/** "07:00 – 15:30", "07:00", or null when the office has not set a time. */
export function timeRange(s: Pick<DriverShift, "startsAt" | "endsAt">): string | null {
  if (!s.startsAt) return null;
  return s.endsAt ? `${s.startsAt} – ${s.endsAt}` : s.startsAt;
}

const minutes = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);

/** Planned hours of the shifts that go ahead and have both times (a shift past midnight counts on). */
export function plannedHours(shifts: DriverShift[]): number {
  return shifts.reduce((total, s) => {
    if (s.cancelled || !s.startsAt || !s.endsAt) return total;
    let m = minutes(s.endsAt) - minutes(s.startsAt);
    if (m <= 0) m += 24 * 60;
    return total + m / 60;
  }, 0);
}

/** "Amazon Amsterdam", without saying the partner twice when the depot already starts with it. */
export function place(s: Pick<DriverShift, "partner" | "depot">): string {
  return s.depot.toLowerCase().startsWith(s.partner.toLowerCase()) ? s.depot : `${s.partner} ${s.depot}`;
}

/** The hour now in the Netherlands (0–23), for "Morning" / "Afternoon". Request-time only. */
export function nlHour(now = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", hour: "numeric", hourCycle: "h23" }).format(now));
}
