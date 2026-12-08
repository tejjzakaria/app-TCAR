/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { selfieFile } from "@/components/DriverPhoto";
import "server-only";
import { addDays, daysBetween, todayIso } from "@/lib/dates";
import { docLabel, docOrder } from "@/lib/documents";
import { may, planningLimit } from "@/lib/access";
import type { Formatters } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { getFormat, getT } from "@/lib/i18n/server";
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
type DocRow = { doc_type: string; expires_on: string | null; uploaded: boolean; file_path?: string | null; partner?: { name: string } | null };
type PlacementRow = {
  starts_on: string;
  ends_on: string | null;
  route: string | null;
  depot: { city: string; partner: { id: string; name: string; sort: number } | null } | null;
};

/** Status of one document and the days it has left, relative to today. */
export function docState(d: DocRow, today: string): { level: DocLevel; left: number | null } {
  if (!d.uploaded) return { level: "missing", left: null };
  if (!d.expires_on) return { level: "ok", left: null };
  const left = daysBetween(today, d.expires_on);
  if (left < 0) return { level: "expired", left };
  if (left <= CRITICAL_DAYS) return { level: "crit", left };
  if (left <= WARN_DAYS) return { level: "warn", left };
  return { level: "ok", left };
}

/** The note shown next to a document ("Expires in 3 days"), from its docState(). */
export function docNote(
  d: DocRow,
  s: { level: DocLevel; left: number | null },
  t: Messages<"drivers">,
  f: Formatters,
): string {
  if (s.level === "missing") return t.doc.missing;
  if (!d.expires_on) return d.doc_type === "BSN registration" || d.doc_type === "Selfie" ? t.doc.done : t.doc.valid;
  if (s.level === "expired") return t.doc.expired(f.date(d.expires_on));
  if (s.level === "crit" || s.level === "warn") return t.doc.expiresIn(s.left ?? 0);
  return t.doc.valid;
}

/** Everything the Drivers page shows, read as the signed-in user. */
export async function loadDrivers(): Promise<DriversData> {
  const { supabase, user } = await requireUser();
  const today = todayIso();
  const [t, f, tn] = await Promise.all([getT("drivers"), getFormat(), getT("notify")]);

  const DRIVER_SELECT =
    "id, full_name, first_name, name_prefix, last_name, phone, email, licences, licence_automatic_only, status, employment, started_on, left_on, leave_reason, languages, placements(starts_on, ends_on, route, depot:depots(city, partner:partners(id, name, sort))), docs:driver_documents(doc_type, expires_on, uploaded, file_path, partner:partners(name)), flags:driver_flags(id, kind, source, message, resolved_at, created_at)";
  const readDrivers = (select: string) => supabase.from("drivers").select(select).order("full_name");
  const [firstRes, partnersRes] = await Promise.all([
    readDrivers(`${DRIVER_SELECT}, archived_at, archived_reason`),
    supabase.from("partners").select("name").order("sort"),
  ]);
  // Without the archive columns while the database has none yet (migration 20261208190000 not applied).
  const driversRes = firstRes.error && /archived/.test(firstRes.error.message) ? await readDrivers(DRIVER_SELECT) : firstRes;
  // Who has the driver app; nothing when the person may not see it.
  const [appRes, depotsRes] = await Promise.all([
    supabase.rpc("driver_app_overview"),
    supabase.from("depots").select("id, city, sort, partner:partners(name, sort)"),
  ]);
  const apps = new Map(
    ((appRes.data ?? []) as { driver_id: string; last_seen_at: string | null; phones: number }[]).map((a) => [a.driver_id, { lastSeen: a.last_seen_at, phones: a.phones }]),
  );
  const { data, error } = driversRes;
  if (error) throw new Error(t.loadFailed(error.message));
  if (partnersRes.error) throw new Error(t.loadPartnersFailed(partnersRes.error.message));

  type Row = Record<string, unknown> & { id: string; full_name: string; phone: string | null; licences: string; status: string; started_on: string | null; languages: string | null; placements: unknown; docs: unknown; flags: unknown; archived_at?: string | null; archived_reason?: string | null };
  const rows = ((data ?? []) as unknown as Row[]).map((r): { driver: Driver; urgency: number } => {
    const partners = currentPartners((r.placements ?? []) as unknown as PlacementRow[], today, f);
    const docRows = ((r.docs ?? []) as unknown as DocRow[]).slice().sort((a, b) => docOrder(a.doc_type) - docOrder(b.doc_type));
    const states = docRows.map((d) => ({ d, ...docState(d, today) }));
    const docs: DriverDoc[] = states.map((x) => ({ type: docLabel(x.d.doc_type, x.d.partner, tn.badge), note: docNote(x.d, x, t, f), level: x.level }));
    // The most urgent document: expired or missing first, then the soonest to expire within 30 days.
    const problem = states.find((x) => x.level === "expired") ?? states.find((x) => x.level === "missing");
    const soonest = states.filter((x) => x.level === "crit" || x.level === "warn").sort((a, b) => (a.left ?? 0) - (b.left ?? 0))[0];
    const urgency = problem ? -1 : soonest ? (soonest.left ?? 0) : Infinity;
    const driver: Driver = {
      id: r.id,
      name: r.full_name,
      photo: selfieFile(docRows),
      phone: r.phone ?? "—",
      partners,
      lic: r.licences,
      status: r.status as Status,
      since: r.started_on ? f.monthYear(r.started_on) : "—",
      lang: r.languages ?? "—",
      exp: problem
        ? {
            doc: docLabel(problem.d.doc_type, problem.d.partner, tn.badge),
            left: problem.level === "expired" ? t.left.expired : t.left.missing,
            level: "crit",
            problem: true,
          }
        : soonest
          ? {
              doc: docLabel(soonest.d.doc_type, soonest.d.partner, tn.badge),
              left: t.left.days(soonest.left ?? 0),
              level: soonest.level as "crit" | "warn",
              problem: false,
            }
          : null,
      docs,
      flags: ((r.flags ?? []) as unknown as FlagRow[])
        .filter((f) => !f.resolved_at)
        .sort((a, b) => a.kind.localeCompare(b.kind) || a.created_at.localeCompare(b.created_at))
        .map(({ id, kind, source, message }) => ({ id, kind, source, message })),
      raw: pickRaw(r, DRIVER_FIELDS),
      archivedAt: r.archived_at ?? null,
      archivedReason: r.archived_reason ?? null,
      app: apps.get(r.id) ?? null,
    };
    return { driver, urgency };
  });

  // Drivers with a document problem first (most urgent on top), then by name.
  rows.sort((a, b) => a.urgency - b.urgency || a.driver.name.localeCompare(b.driver.name));
  const drivers = rows.map((x) => x.driver);

  const counts = { all: drivers.length, Working: 0, Starting: 0, Available: 0, "On leave": 0 } as DriversData["counts"];
  // Archived drivers are listed (behind the Archived toggle) but not counted.
  counts.all = 0;
  for (const d of drivers) {
    if (d.archivedAt) continue;
    counts.all += 1;
    counts[d.status] += 1;
  }
  const tomorrow = addDays(today, 1);
  const startingTomorrow = ((data ?? []) as unknown as Row[]).filter((r) => !r.archived_at && r.status === "Starting" && r.started_on === tomorrow).length;

  const partnerNames = ((partnersRes.data ?? []) as { name: string }[]).map((p) => p.name);
  const canResolveFlags = may(user, "drivers", 3);
  const canMessage = may(user, "drivers", 2) || (may(user, "planning", 2) && planningLimit(user) === null);
  const depots = ((depotsRes.data ?? []) as unknown as { id: string; city: string; sort: number | null; partner: { name: string; sort: number | null } | null }[])
    .sort((a, b) => (a.partner?.sort ?? 0) - (b.partner?.sort ?? 0) || (a.sort ?? 0) - (b.sort ?? 0))
    .map((x) => ({ id: x.id, label: x.partner ? `${x.partner.name} ${x.city}` : x.city }));
  return { drivers, counts, startingTomorrow, partnerNames, canResolveFlags, canMessage, depots };
}

/**
 * The partners a driver works for: one entry per placement that has not ended,
 * including ones that start later. A driver can be placed with several partners.
 */
function currentPartners(rows: PlacementRow[], today: string, f: Formatters): DriverPartner[] {
  return rows
    .filter((p) => p.depot?.partner && (!p.ends_on || p.ends_on >= today))
    .sort((a, b) => (a.depot!.partner!.sort ?? 0) - (b.depot!.partner!.sort ?? 0) || a.starts_on.localeCompare(b.starts_on))
    .map((p) => ({
      partnerId: p.depot!.partner!.id,
      partner: p.depot!.partner!.name,
      depot: p.depot!.city,
      route: p.route,
      startsOn: p.starts_on > today ? f.date(p.starts_on) : null,
    }));
}
