/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** Data for the Planning board (loaded in ./data.ts, shown in ./view.tsx). */

export type PlanDepot = {
  id: string;
  partnerId: string;
  partner: string;
  city: string;
  /** Standard week: index 0 = Monday … 6 = Sunday. */
  standard: { needed: number; startsAt: string | null; endsAt: string | null }[];
};

/** One depot on one day of the week. */
export type PlanDay = {
  depotId: string;
  day: string;
  needed: number;
  startsAt: string | null;
  endsAt: string | null;
  note: string | null;
  /** True when the day was changed from the standard week. */
  changed: boolean;
};

export type PlanShift = {
  id: string;
  day: string;
  depotId: string;
  driverId: string;
  route: string | null;
  vehicleId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  note: string | null;
  status: "planned" | "confirmed" | "no_show";
  /** Changed after the week was published. */
  changedSincePublish: boolean;
  /** The hours confirmed as worked (Dutch local times), once confirmed. */
  worked: { startsAt: string; endsAt: string; breakMinutes: number; hours: number; approved: boolean } | null;
  /**
   * What the driver clocked in the driver app (Dutch local times); end and break
   * once clocked out. `auto`: the database clocked them out at the planned end.
   * `timecard`: a FedEx shift asks the driver for a photo of their timecard
   * (null when not), and when it was sent (null while missing).
   */
  clock: {
    startsAt: string;
    endsAt: string | null;
    breakMinutes: number | null;
    auto: boolean;
    timecard: { at: string | null } | null;
    /** The breaks started and ended in the driver app (Dutch local times, end null while on break); null before migration 20261209170000. */
    breaks: { start: string; end: string | null; minutes: number }[] | null;
  } | null;
  /** The van check in the driver app: done or still going, new damage, and whether it was the planned van. */
  vanCheck: { done: boolean; damage: boolean | null; matched: boolean } | null;
};

export type PlanDriver = {
  id: string;
  name: string;
  phone: string | null;
  status: string;
  /** Depots the driver is placed at this week, with the usual route there. */
  placements: { depotId: string; route: string | null }[];
  /** Their latest van this week (from the Fleet page). */
  usualVehicleId: string | null;
  /** Vans given to them that overlap this week, with the days they had each one. */
  vans: { vehicleId: string; from: string; to: string | null }[];
  /** Expired or expiring documents that matter for driving: type and expiry date. */
  documents: { type: string; expiresOn: string }[];
  /** Availability per day of the week: true, false, or missing (no answer). */
  availability: Record<string, boolean>;
  /** Who gave the answer per day. */
  availabilitySource: Record<string, "Driver" | "Office">;
  link: { token: string; answeredAt: string | null; sentAt: string | null; note: string | null } | null;
};

export type PlanVehicle = {
  id: string;
  plate: string;
  label: string;
  vehicleClass: string | null;
  apkExpiresOn: string | null;
};

export type PlanWeek = {
  monday: string;
  label: string;
  range: string;
  days: { iso: string; short: string; n: number }[];
  /** Today in the Netherlands; days before it are read-only. */
  today: string;
  publishedAt: string | null;
  publishedBy: string | null;
  /** Shifts changed, added or cancelled since publishing. */
  changesSincePublish: number;
};

export type PlanningData = {
  /** The depot shown on the board, or "all". */
  depot: string;
  week: PlanWeek;
  depots: PlanDepot[];
  days: PlanDay[];
  shifts: PlanShift[];
  drivers: PlanDriver[];
  vehicles: PlanVehicle[];
  canEdit: boolean;
  /** May confirm worked hours: Planning "edit" and Hours "edit". */
  canConfirm: boolean;
  /** Drivers planned that day at a depot this person may not see. */
  elsewhere: { driverId: string; day: string }[];
  /** Plans some depots only (depots holds just those). */
  limited: boolean;
  /** May publish the week: Planning "edit" for every depot. */
  canPublish: boolean;
};
