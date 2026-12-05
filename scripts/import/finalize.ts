/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { addDays, stableId } from "./clean.ts";
import type { Import, Person } from "./context.ts";
import { DEPOTS, depotFor, PARTNER_NAMES } from "./partners.ts";

/**
 * After every sheet is read: decide each person's employment from the evidence,
 * build the driver, placement and depot rows, and leave out the people outside
 * the chosen scope (with everything linked to them).
 */

export type Employment = "Active" | "Onboarding" | "Offboarded" | "Never started";

export type Scope = {
  /** "all" or only people working now or starting ("current"). */
  people: "all" | "current";
  /** Leave out people who left before this day. */
  leftAfter: string | null;
  /** Leave out people who never started. */
  skipNeverStarted: boolean;
};

/** Work in the last 45 days counts as working now. */
const RECENT_DAYS = 45;

export function employmentOf(ctx: Import, p: Person): Employment {
  const recent = addDays(ctx.today, -RECENT_DAYS);
  const workedRecently = !!p.lastWork && p.lastWork >= recent;
  const active = p.onPayroll || p.onRoster || workedRecently;
  if (active) return "Active";
  if (p.leftOn || p.lastWork || p.statusRaw === "OFFBOARD" || p.statusRaw === "UITDIENST") return "Offboarded";
  if (p.statusRaw === "NEVER STARTED") return "Never started";
  if (p.statusRaw === "ONBOARDING" || (p.modifiedOn && p.modifiedOn >= addDays(ctx.today, -120))) return "Onboarding";
  // No work on record, no leave date, not touched in months: never got going.
  return p.startedOn ? "Offboarded" : "Never started";
}

/** What the Employee list's Status says, when it says something about employment. */
function statusEmployment(raw: string | null): Employment | null {
  if (!raw) return null;
  if (raw === "ACTIVE") return "Active";
  if (raw === "ONBOARDING") return "Onboarding";
  if (raw === "OFFBOARD" || raw === "UITDIENST") return "Offboarded";
  if (raw === "NEVER STARTED") return "Never started";
  return null; // "DPD", "HR", "DISPATCHER": a team, not an employment state
}

/**
 * Employment comes from evidence (payroll, roster, work), not the Status column,
 * which is often out of date. Flags the cases where the two disagree, and those
 * where there was little evidence to go on.
 */
function flagEmployment(ctx: Import, p: Person, e: Employment): void {
  const said = statusEmployment(p.statusRaw);
  const why =
    e === "Active"
      ? p.onPayroll
        ? "they are on the current payroll"
        : p.onRoster
          ? "they are on the roster"
          : `they worked on ${p.lastWork}`
      : e === "Offboarded"
        ? p.leftOn
          ? `the Employee list has a leave date (${p.leftOn})`
          : p.lastWork
            ? `their last work on record is ${p.lastWork}`
            : "they have a start date but no work on record and no change in months"
        : e === "Onboarding"
          ? p.statusRaw === "ONBOARDING"
            ? "the Status says so"
            : `their Employee list row was changed recently (${p.modifiedOn}) and they have no work on record yet`
          : "there is no start date and no work on record";
  if (said && said !== e)
    ctx.flag(
      p,
      "Worked out",
      "Employee list",
      "employment",
      () => `The Employee list Status says "${p.statusRaw}", but this driver was set to ${e} because ${why}.`,
    );
  else if (!said && ((e === "Offboarded" && !p.leftOn && !p.lastWork) || (e === "Onboarding" && p.statusRaw !== "ONBOARDING")))
    ctx.flag(
      p,
      "Worked out",
      "Employee list",
      "employment",
      () => `The Employee list has no Status, and this driver was set to ${e} because ${why}.`,
    );
}

export function finalize(ctx: Import, scope: Scope): { employment: Map<Employment, number>; dropped: number } {
  const employment = new Map<Employment, number>();
  const keep = new Set<string>();
  const dropped = new Set<string>();
  let approximate = 0;

  for (const p of ctx.people) {
    const e = employmentOf(ctx, p);
    employment.set(e, (employment.get(e) ?? 0) + 1);
    const leftOn = e === "Offboarded" ? (p.leftOn ?? p.lastWork) : null;
    const out =
      (scope.people === "current" && (e === "Offboarded" || e === "Never started")) ||
      (scope.skipNeverStarted && e === "Never started") ||
      (scope.leftAfter !== null && e === "Offboarded" && (leftOn ?? "0000") < scope.leftAfter);
    if (out) {
      dropped.add(p.id);
      continue;
    }
    keep.add(p.id);
    flagEmployment(ctx, p, e);
    if (e === "Offboarded" && !p.leftOn && p.lastWork)
      ctx.flag(
        p,
        "Approximate date",
        "Employee list",
        "left-on",
        () => `No leave date in the Employee list: the leave date is the last day with work on record (${p.lastWork}).`,
      );

    let startedOn = p.startedOn;
    if (startedOn && leftOn && startedOn > leftOn) startedOn = null;
    ctx.add("drivers", {
      id: p.id,
      full_name: p.fullName,
      first_name: (p.details.first_name as string | null) ?? null,
      name_prefix: (p.details.name_prefix as string | null) ?? null,
      last_name: (p.details.last_name as string | null) ?? null,
      phone: (p.details.phone as string | null) ?? null,
      email: [...p.emails].find((m) => m.endsWith("@teamcargo.nl")) ?? null,
      licences: (p.details.licences as string) ?? "B",
      status: e === "Active" ? "Working" : e === "Onboarding" ? "Starting" : "Available",
      started_on: startedOn,
      languages: null,
      employment: e,
      left_on: leftOn,
      leave_reason: e === "Offboarded" ? p.leaveReason : null,
      available_days: (p.details.available_days as number[]) ?? [],
      licence_automatic_only: !!p.details.licence_automatic_only,
    });

    // One placement per partner they worked for.
    for (const partner of p.partners) {
      const w = p.work.get(partner);
      const contractStart = ctx
        .rows("driver_contracts")
        .filter((c) => c.driver_id === p.id)
        .map((c) => c.starts_on as string)
        .sort()[0];
      // Last resort for people working now: the day their Employee list row was last changed.
      const guessedStart = !w && !startedOn && !contractStart && (e === "Active" || e === "Onboarding") ? p.modifiedOn : null;
      if (guessedStart) {
        approximate++;
        ctx.flag(
          p,
          "Approximate date",
          "Placements",
          `start|${partner}`,
          () =>
            `No sheet says when this driver started at ${PARTNER_NAMES[partner] ?? partner}: the placement starts on ${guessedStart}, the day their Employee list row was last changed.`,
        );
      }
      const startsOn = w?.first ?? startedOn ?? contractStart ?? guessedStart ?? null;
      if (!startsOn) {
        ctx.issue("Placements", p.nr, "skipped", p.fullName, `worked for ${partner}, but no start date is known, so no placement`);
        continue;
      }
      const current = e === "Active" && (p.routes.has(partner) || (w && w.last >= addDays(ctx.today, -RECENT_DAYS)) || (!w && p.onRoster));
      let endsOn = current ? null : (w?.last ?? leftOn ?? null);
      if (!current && e === "Active" && !endsOn) endsOn = null;
      if (endsOn && endsOn < startsOn) endsOn = startsOn;
      ctx.add("placements", {
        id: stableId("placement", p.id, partner),
        driver_id: p.id,
        depot_id: depotFor(partner, p.routes.get(partner) ?? null)!,
        contract_type: "Agency",
        starts_on: startsOn,
        ends_on: endsOn,
        route: p.routes.get(partner) ?? null,
        partner_ref: null,
      });
    }
  }

  for (const f of ctx.flagRows()) ctx.add("driver_flags", f);

  if (approximate)
    ctx.notes.push(
      `${approximate} placements of people working now start on the day their Employee list row was last changed: the real start date is in no sheet.`,
    );
  for (const d of DEPOTS) ctx.add("depots", { ...d, contact: null });

  // Leave out everything linked to people outside the scope.
  for (const [name, rows] of ctx.tables) {
    for (const [id, row] of rows) {
      const driver = row.driver_id as string | null | undefined;
      if (!driver || keep.has(driver)) continue;
      if (name === "partner_work" || name === "fuel_cards") {
        row.driver_id = null;
        if (name === "partner_work") row.driver_name = null;
      } else rows.delete(id);
    }
  }
  // Payments of charges that were left out.
  const charges = ctx.tables.get("driver_charges");
  for (const [id, row] of ctx.tables.get("driver_charge_payments") ?? [])
    if (!charges?.has(row.charge_id as string)) ctx.tables.get("driver_charge_payments")!.delete(id);
  // Assignments of vehicles that do not exist (cannot happen, but keep the database happy).
  const vehicles = ctx.tables.get("vehicles");
  for (const [id, row] of ctx.tables.get("vehicle_assignments") ?? [])
    if (!vehicles?.has(row.vehicle_id as string)) ctx.tables.get("vehicle_assignments")!.delete(id);
  // A vehicle has one driver at a time: when two sheets name different drivers, the newer start wins
  // and the older assignment ends the day before (or on its own start day).
  const perVehicle = new Map<string, Record<string, unknown>[]>();
  for (const row of ctx.rows("vehicle_assignments"))
    perVehicle.set(row.vehicle_id as string, [...(perVehicle.get(row.vehicle_id as string) ?? []), row]);
  for (const list of perVehicle.values()) {
    list.sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on)));
    for (let i = 0; i < list.length - 1; i++) {
      const next = addDays(String(list[i + 1].starts_on), -1);
      list[i].ends_on = next >= String(list[i].starts_on) ? next : list[i].starts_on;
    }
  }

  return { employment, dropped: dropped.size };
}

/** Tables in the order they must be written (parents before children). */
export const WRITE_ORDER: { table: string; key: string; keepExisting?: boolean }[] = [
  { table: "depots", key: "id", keepExisting: true },
  { table: "drivers", key: "id" },
  { table: "driver_flags", key: "id" },
  { table: "driver_private", key: "driver_id" },
  { table: "driver_external_ids", key: "id" },
  { table: "driver_contracts", key: "id" },
  { table: "driver_documents", key: "id" },
  { table: "placements", key: "id" },
  { table: "vehicles", key: "id" },
  { table: "vehicle_assignments", key: "id" },
  { table: "fuel_cards", key: "id" },
  { table: "driver_items", key: "id" },
  { table: "driver_housing", key: "id" },
  { table: "driver_charges", key: "id" },
  { table: "driver_charge_payments", key: "id" },
  { table: "shifts", key: "id" },
  { table: "partner_work", key: "id" },
  { table: "bank_transactions", key: "id" },
  { table: "leave_balances", key: "id" },
  { table: "leave_taken", key: "id" },
];
