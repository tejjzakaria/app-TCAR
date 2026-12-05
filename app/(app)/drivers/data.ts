/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { addDays, daysBetween, fmtDate, fmtMonthYear, todayIso } from "@/lib/dates";
import { docLabel, docOrder } from "@/lib/documents";
import { may } from "@/lib/access";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import type { DocLevel, Driver, DriverDoc, DriverFlag, DriverPartner, DriversData, Status } from "./view";

const CRITICAL_DAYS = 14;
/** The driver's editable columns (lib/tables/registry.ts), in the Edit dialog's order. */
const DRIVER_FIELDS = [
  "first_name",
  "name_prefix",
  "last_name",
  "phone",
  "email",
  "licences",
  "licence_automatic_only",
  "languages",
  "status",
  "employment",
  "started_on",
  "left_on",
  "leave_reason",
] as const;
const WARN_DAYS = 30;

type FlagRow = DriverFlag & { resolved_at: string | null; created_at: string };
type DocRow = { doc_type: string; expires_on: string | null; uploaded: boolean; partner?: { name: string } | null };
type PlacementRow = {
  starts_on: string;
  ends_on: string | null;
  route: string | null;
  depot: { city: string; partner: { id: string; name: string; sort: number } | null } | null;
};

/** Status and note for one document, relative to today. */
export function docState(d: DocRow, today: string): { level: DocLevel; left: number | null; note: string } {
  if (!d.uploaded) return { level: "missing", left: null, note: "Missing" };
  if (!d.expires_on) return { level: "ok", left: null, note: d.doc_type === "BSN registration" ? "Done" : "Valid" };
  const left = daysBetween(today, d.expires_on);
  if (left < 0) return { level: "expired", left, note: `Expired ${fmtDate(d.expires_on)}` };
  const days = `${left} day${left === 1 ? "" : "s"}`;
  if (left <= CRITICAL_DAYS) return { level: "crit", left, note: `Expires in ${days}` };
  if (left <= WARN_DAYS) return { level: "warn", left, note: `Expires in ${days}` };
  return { level: "ok", left, note: "Valid" };
}

/** Everything the Drivers page shows, read as the signed-in user. */
export async function loadDrivers(): Promise<DriversData> {
  const { supabase, user } = await requireUser();
  const today = todayIso();

  const [driversRes, partnersRes] = await Promise.all([
    supabase
      .from("drivers")
      .select(
        "id, full_name, first_name, name_prefix, last_name, phone, email, licences, licence_automatic_only, status, employment, started_on, left_on, leave_reason, languages, placements(starts_on, ends_on, route, depot:depots(city, partner:partners(id, name, sort))), docs:driver_documents(doc_type, expires_on, uploaded, partner:partners(name)), flags:driver_flags(id, kind, source, message, resolved_at, created_at)",
      )
      .order("full_name"),
    supabase.from("partners").select("name").order("sort"),
  ]);
  const { data, error } = driversRes;
  if (error) throw new Error(`Could not load drivers: ${error.message}`);
  if (partnersRes.error) throw new Error(`Could not load partners: ${partnersRes.error.message}`);

  const rows = (data ?? []).map((r): { driver: Driver; urgency: number } => {
    const partners = currentPartners((r.placements ?? []) as unknown as PlacementRow[], today);
    const docRows = ((r.docs ?? []) as unknown as DocRow[]).slice().sort((a, b) => docOrder(a.doc_type) - docOrder(b.doc_type));
    const states = docRows.map((d) => ({ d, ...docState(d, today) }));
    const docs: DriverDoc[] = states.map((x) => ({ type: docLabel(x.d.doc_type, x.d.partner), note: x.note, level: x.level }));
    // The most urgent document: expired or missing first, then the soonest to expire within 30 days.
    const problem = states.find((x) => x.level === "expired") ?? states.find((x) => x.level === "missing");
    const soonest = states.filter((x) => x.level === "crit" || x.level === "warn").sort((a, b) => (a.left ?? 0) - (b.left ?? 0))[0];
    const urgency = problem ? -1 : soonest ? (soonest.left ?? 0) : Infinity;
    const driver: Driver = {
      id: r.id,
      name: r.full_name,
      phone: r.phone ?? "—",
      partners,
      lic: r.licences,
      status: r.status as Status,
      since: r.started_on ? fmtMonthYear(r.started_on) : "—",
      lang: r.languages ?? "—",
      exp: problem
        ? { doc: docLabel(problem.d.doc_type, problem.d.partner), left: problem.level === "expired" ? "expired" : "missing", level: "crit" }
        : soonest
          ? {
              doc: docLabel(soonest.d.doc_type, soonest.d.partner),
              left: `${soonest.left} day${soonest.left === 1 ? "" : "s"}`,
              level: soonest.level as "crit" | "warn",
            }
          : null,
      docs,
      flags: ((r.flags ?? []) as unknown as FlagRow[])
        .filter((f) => !f.resolved_at)
        .sort((a, b) => a.kind.localeCompare(b.kind) || a.created_at.localeCompare(b.created_at))
        .map(({ id, kind, source, message }) => ({ id, kind, source, message })),
      raw: pickRaw(r, DRIVER_FIELDS),
    };
    return { driver, urgency };
  });

  // Drivers with a document problem first (most urgent on top), then by name.
  rows.sort((a, b) => a.urgency - b.urgency || a.driver.name.localeCompare(b.driver.name));
  const drivers = rows.map((x) => x.driver);

  const counts = { all: drivers.length, Working: 0, Starting: 0, Available: 0, "On leave": 0 } as DriversData["counts"];
  for (const d of drivers) counts[d.status] += 1;
  const tomorrow = addDays(today, 1);
  const startingTomorrow = (data ?? []).filter((r) => r.status === "Starting" && r.started_on === tomorrow).length;

  const partnerNames = ((partnersRes.data ?? []) as { name: string }[]).map((p) => p.name);
  const canResolveFlags = may(user, "drivers", 3);
  return { drivers, counts, startingTomorrow, partnerNames, canResolveFlags };
}

/**
 * The partners a driver works for: one entry per placement that has not ended,
 * including ones that start later. A driver can be placed with several partners.
 */
function currentPartners(rows: PlacementRow[], today: string): DriverPartner[] {
  return rows
    .filter((p) => p.depot?.partner && (!p.ends_on || p.ends_on >= today))
    .sort((a, b) => (a.depot!.partner!.sort ?? 0) - (b.depot!.partner!.sort ?? 0) || a.starts_on.localeCompare(b.starts_on))
    .map((p) => ({
      partnerId: p.depot!.partner!.id,
      partner: p.depot!.partner!.name,
      depot: p.depot!.city,
      route: p.route,
      startsOn: p.starts_on > today ? fmtDate(p.starts_on) : null,
    }));
}
