/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { addDays, todayIso } from "@/lib/dates";
import type { Messages } from "@/lib/i18n/messages";
import { getFormat, getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { isoWeek, resolveWeekFrom, weekRangeLabel } from "../planning/week";
import type { HoursData, Timesheet } from "./view";

type DepotRow = { id: string; city: string; partner: { name: string } | null } | null;
type TimesheetRow = {
  id: string;
  driver_id: string;
  hours: (number | string)[];
  approved: boolean;
  driver: { full_name: string } | null;
  /** The partner depot the hours were worked for: a driver with two partners has two timesheets a week. */
  depot: DepotRow;
};
type ShiftRow = {
  id: string;
  driver_id: string;
  work_date: string;
  hours: number | string | null;
  approved: boolean;
  source: string;
  driver: { full_name: string } | null;
  depot: DepotRow;
};

/** Supabase returns at most 1,000 rows a request; a busy week can have more shifts. */
const PAGE = 1000;

/** Everything the Hours page shows for one timesheet week, read as the signed-in user. */
export async function loadHours(requestedWeek: string | null): Promise<HoursData> {
  const { supabase } = await requireUser();
  const today = todayIso();
  const [t, tc, f] = await Promise.all([getT("hours"), getT("common"), getFormat()]);

  const [nav, partnersRes] = await Promise.all([
    resolveWeekFrom(
      supabase,
      [
        { table: "timesheets", column: "week_start" },
        { table: "shifts", column: "work_date" },
      ],
      today,
      requestedWeek,
      "latest",
    ),
    supabase.from("partners").select("name").order("sort"),
  ]);
  if (partnersRes.error) throw new Error(t.errors.loadPartners(partnersRes.error.message));
  const partners = ((partnersRes.data ?? []) as { name: string }[]).map((p) => p.name);

  if (!nav) {
    return {
      week: null,
      prevWeek: null,
      nextWeek: null,
      // "MON" … "SUN" / "MA" … "ZO"
      dayHead: Array.from({ length: 7 }, (_, i) => f.dayShort((i + 1) % 7).toUpperCase()),
      partners,
      timesheets: [],
    };
  }

  const sunday = addDays(nav.week, 6);
  const [sheetsRes, shiftRows] = await Promise.all([
    supabase
      .from("timesheets")
      .select("id, driver_id, hours, approved, driver:drivers(full_name), depot:depots(id, city, partner:partners(name))")
      .eq("week_start", nav.week),
    loadShifts(supabase, nav.week, sunday, t),
  ]);
  if (sheetsRes.error) throw new Error(t.errors.loadTimesheets(sheetsRes.error.message));

  const sheets = (sheetsRes.data ?? []) as unknown as TimesheetRow[];
  const timesheets: Timesheet[] = sheets.map((r) => ({
    id: r.id,
    driverId: r.driver_id,
    name: r.driver?.full_name ?? tc.unknownDriver,
    partner: r.depot?.partner?.name ?? "—",
    days: Array.from({ length: 7 }, (_, i) => Number(r.hours?.[i] ?? 0) || 0),
    approved: r.approved,
    source: t.timesheet,
    shiftIds: null,
  }));

  await fillMissingDepots(supabase, shiftRows, t);

  // Imported shifts, added up per driver, partner depot and day. A driver and
  // depot that already has a timesheet this week keeps the timesheet only.
  const covered = new Set(sheets.map((r) => `${r.driver_id}|${r.depot?.id ?? ""}`));
  const fromShifts = new Map<string, Timesheet & { allApproved: boolean; sources: Set<string> }>();
  for (const sh of shiftRows) {
    const key = `${sh.driver_id}|${sh.depot?.id ?? ""}`;
    if (covered.has(key)) continue;
    let row = fromShifts.get(key);
    if (!row) {
      row = {
        id: `shifts:${key}`,
        driverId: sh.driver_id,
        name: sh.driver?.full_name ?? tc.unknownDriver,
        partner: sh.depot?.partner?.name ?? "—",
        days: [0, 0, 0, 0, 0, 0, 0],
        approved: false,
        source: "",
        shiftIds: [],
        allApproved: true,
        sources: new Set(),
      };
      fromShifts.set(key, row);
    }
    const day = (new Date(`${sh.work_date}T00:00:00Z`).getUTCDay() + 6) % 7;
    row.days[day] = Math.round((row.days[day] + (Number(sh.hours) || 0)) * 100) / 100;
    row.shiftIds!.push(sh.id);
    row.allApproved &&= sh.approved;
    row.sources.add(sh.source);
  }
  for (const { allApproved, sources, ...row } of fromShifts.values()) {
    timesheets.push({ ...row, approved: allApproved, source: [...sources].sort().join(", ") });
  }
  timesheets.sort((a, b) => a.name.localeCompare(b.name) || a.partner.localeCompare(b.partner));

  const dayHead = Array.from({ length: 7 }, (_, i) => {
    const iso = addDays(nav.week, i);
    return `${f.weekday(iso).toUpperCase()} ${+iso.slice(8, 10)}`;
  });

  return {
    week: {
      monday: nav.week,
      label: t.weekLabel(isoWeek(nav.week)),
      range: weekRangeLabel(nav.week, f),
    },
    prevWeek: nav.prev,
    nextWeek: nav.next,
    dayHead,
    partners,
    timesheets,
  };
}

/** Every shift between two dates (inclusive), a page at a time. */
async function loadShifts(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  from: string,
  to: string,
  t: Messages<"hours">,
): Promise<ShiftRow[]> {
  const out: ShiftRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from("shifts")
      .select(
        "id, driver_id, work_date, hours, approved, source, driver:drivers(full_name), depot:depots(id, city, partner:partners(name))",
      )
      .gte("work_date", from)
      .lte("work_date", to)
      .order("id")
      .range(offset, offset + PAGE - 1);
    if (error) throw new Error(t.errors.loadShifts(error.message));
    out.push(...((data ?? []) as unknown as ShiftRow[]));
    if (!data || data.length < PAGE) return out;
  }
}

/**
 * Shiftbase does not always say where a shift was worked. For those, use the
 * driver's placement on that day, when there is exactly one.
 */
async function fillMissingDepots(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  shifts: ShiftRow[],
  t: Messages<"hours">,
): Promise<void> {
  const open = shifts.filter((s) => !s.depot);
  if (open.length === 0) return;
  const drivers = [...new Set(open.map((s) => s.driver_id))];
  type PlacementRow = { driver_id: string; starts_on: string; ends_on: string | null; depot: DepotRow };
  const placements: PlacementRow[] = [];
  for (let i = 0; i < drivers.length; i += 200) {
    const { data, error } = await supabase
      .from("placements")
      .select("driver_id, starts_on, ends_on, depot:depots(id, city, partner:partners(name))")
      .in("driver_id", drivers.slice(i, i + 200));
    if (error) throw new Error(t.errors.loadPlacements(error.message));
    placements.push(...((data ?? []) as unknown as PlacementRow[]));
  }
  for (const s of open) {
    const depots = new Map(
      placements
        .filter((p) => p.driver_id === s.driver_id && p.depot && p.starts_on <= s.work_date && (!p.ends_on || p.ends_on >= s.work_date))
        .map((p) => [p.depot!.id, p.depot]),
    );
    if (depots.size === 1) s.depot = [...depots.values()][0];
  }
}
