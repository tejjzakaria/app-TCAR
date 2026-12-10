/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * The Team side of the driver app, for a voorman (team leader): their depots,
 * the Board's shifts and the Team list, as the voorman_* database functions
 * (supabase/migrations/20261209070000_voorman_role.sql) return them.
 * Shared by the server loaders and the client screens.
 */

/**
 * Set for 30 minutes when a team leader taps My work, so reloading the app
 * then keeps them there instead of opening on Team (see proxy.ts).
 */
export const DRIVER_WORK_COOKIE = "drv-work";
export const DRIVER_WORK_MAX_AGE = 30 * 60;

export type TeamDepot = { id: string; partner: string; city: string; district: string };

export type TeamRole = { role: "voorman"; depots: TeamDepot[] };

export type TeamShift = {
  id: string;
  day: string;
  depotId: string;
  driverId: string;
  driver: string;
  phone: string | null;
  /** The voorman's own shift (they cannot change it). */
  mine: boolean;
  route: string | null;
  vehicleId: string | null;
  vehicle: string | null;
  startsAt: string | null;
  endsAt: string | null;
  note: string | null;
  status: "planned" | "confirmed" | "no_show" | "cancelled";
  /** Why a cancelled shift was cancelled: calling in sick or approved leave. */
  off: "sick" | "leave" | null;
  check: {
    /** Null before migration 20261209080000. */
    id: string | null;
    plate: string;
    matched: boolean;
    damage: boolean | null;
    damageNote: string | null;
    doneAt: string | null;
    /** The photos taken (front, back, left, right, interior, dashboard). */
    photos: string[];
  } | null;
  clock: { in: string; out: string | null } | null;
};

export type TeamWeek = {
  today: string;
  /** "HH:MM" in Dutch time when it was read. */
  now: string;
  weekStart: string;
  published: boolean;
  shifts: TeamShift[];
};

export type TeamMember = {
  id: string;
  name: string;
  phone: string | null;
  licences: string;
  /** The voorman themself. */
  me: boolean;
  /** The selfie's file name (keys the picture in the cache), or null. */
  photo: string | null;
  /** The voorman's depots the driver is placed at today. */
  depots: string[];
  today: { depotId: string; startsAt: string | null; route: string | null } | null;
  off: "sick" | "leave" | null;
};

export type TeamVan = {
  id: string;
  plate: string;
  label: string | null;
  /** The shift the van is planned for on that day; mine = at one of the voorman's depots (can be swapped). */
  planned: { shiftId: string; driver: string; route: string | null; depotId: string; mine: boolean } | null;
};

/** How late (minutes after the planned start, with no clock-in) a driver counts as late. */
export const LATE_AFTER_MINUTES = 15;

/** Where a shift stands, for its badge on the Board. */
export type ShiftState =
  | "planned"
  | "notStarted"
  | "late"
  | "checking"
  | "checked"
  | "working"
  | "done"
  | "missed"
  | "noShow"
  | "sick"
  | "leave"
  | "cancelled";

const minutes = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);

export function shiftState(s: TeamShift, today: string, now: string): ShiftState {
  if (s.status === "cancelled") return s.off ?? "cancelled";
  if (s.status === "no_show") return "noShow";
  if (s.status === "confirmed" || s.clock?.out) return "done";
  if (s.clock) return "working";
  if (s.day > today) return "planned";
  if (s.day < today) return "missed";
  if (s.check?.doneAt) return "checked";
  if (s.check) return "checking";
  if (s.startsAt && minutes(now) >= minutes(s.startsAt) + LATE_AFTER_MINUTES) return "late";
  return "notStarted";
}

/**
 * Why the voorman cannot change this shift's van, or null when they can. A
 * van can still change after the driver clocked in. The database checks the
 * same (voorman_set_van).
 */
export function vanLock(s: TeamShift, today: string): "settled" | "past" | null {
  if (s.status !== "planned") return "settled";
  if (s.day < today) return "past";
  return null;
}

/**
 * Why the voorman cannot change this shift's driver or times, or remove it,
 * or null when they can: once the driver clocked in, the clock is their
 * hours (voorman_shift_save, voorman_shift_cancel).
 */
export function editLock(s: TeamShift, today: string): "settled" | "past" | "clocked" | null {
  return vanLock(s, today) ?? (s.clock ? "clocked" : null);
}

/** Whether a no-show can be marked (on) or undone (off) for this shift today. */
export function noShowAction(s: TeamShift, today: string): "mark" | "undo" | null {
  if (s.day > today) return null;
  if (s.status === "no_show") return "undo";
  if (s.status === "planned" && !s.clock) return "mark";
  return null;
}

/** "Amazon Amsterdam", without saying the partner twice when the depot already starts with it. */
export function depotName(d: TeamDepot): string {
  return d.city.toLowerCase().startsWith(d.partner.toLowerCase()) ? d.city : `${d.partner} ${d.city}`;
}

// ── Reading the database's answers ───────────────────────────────────────

type RawShift = {
  id: string;
  day: string;
  depot_id: string;
  driver_id: string;
  driver: string;
  phone: string | null;
  mine: boolean;
  route: string | null;
  vehicle_id: string | null;
  vehicle: string | null;
  starts_at: string | null;
  ends_at: string | null;
  note?: string | null;
  status: TeamShift["status"];
  off: TeamShift["off"];
  check: {
    id?: string;
    plate: string;
    matched: boolean;
    damage: boolean | null;
    damage_note?: string | null;
    done_at: string | null;
    photos?: string[] | null;
  } | null;
  clock: { in: string; out: string | null } | null;
};

export type RawTeamWeek = { today: string; now: string; week_start: string; published: boolean; shifts: RawShift[] | null };

export function parseTeamWeek(r: RawTeamWeek): TeamWeek {
  return {
    today: r.today,
    now: r.now,
    weekStart: r.week_start,
    published: r.published,
    shifts: (r.shifts ?? []).map((s) => ({
      id: s.id,
      day: s.day,
      depotId: s.depot_id,
      driverId: s.driver_id,
      driver: s.driver,
      phone: s.phone,
      mine: s.mine,
      route: s.route,
      vehicleId: s.vehicle_id,
      vehicle: s.vehicle,
      startsAt: s.starts_at,
      endsAt: s.ends_at,
      note: s.note ?? null,
      status: s.status,
      off: s.off,
      check: s.check && {
        id: s.check.id ?? null,
        plate: s.check.plate,
        matched: s.check.matched,
        damage: s.check.damage,
        damageNote: s.check.damage_note ?? null,
        doneAt: s.check.done_at,
        photos: s.check.photos ?? [],
      },
      clock: s.clock,
    })),
  };
}

type RawMember = {
  id: string;
  name: string;
  phone: string | null;
  licences: string;
  me: boolean;
  photo: string | null;
  depots: string[] | null;
  today: { depot_id: string; starts_at: string | null; route: string | null } | null;
  off: TeamMember["off"];
};

export type RawTeam = { today: string; drivers: RawMember[] | null };

export function parseTeam(r: RawTeam): { today: string; drivers: TeamMember[] } {
  return {
    today: r.today,
    drivers: (r.drivers ?? []).map((m) => ({
      id: m.id,
      name: m.name,
      phone: m.phone,
      licences: m.licences,
      me: m.me,
      photo: m.photo,
      depots: m.depots ?? [],
      today: m.today && { depotId: m.today.depot_id, startsAt: m.today.starts_at, route: m.today.route },
      off: m.off,
    })),
  };
}

type RawVan = {
  id: string;
  plate: string;
  label: string | null;
  planned: { shift_id: string; driver: string; route: string | null; depot_id: string; mine: boolean } | null;
};

export function parseVans(rows: RawVan[] | null): TeamVan[] {
  return (rows ?? []).map((v) => ({
    id: v.id,
    plate: v.plate,
    label: v.label,
    planned: v.planned && {
      shiftId: v.planned.shift_id,
      driver: v.planned.driver,
      route: v.planned.route,
      depotId: v.planned.depot_id,
      mine: v.planned.mine,
    },
  }));
}

/** The URL of a team driver's photo: the file name keeps it in the phone's cache until a new selfie is accepted. */
export const teamPhotoUrl = (driverId: string, file: string) => `/driver/team/photo/${driverId}?v=${encodeURIComponent(file)}`;

// ── Phase 2: shifts, requests, incidents and vans ────────────────────────

/** Why a driver cannot take a shift on a day. */
export type BusyReason = "planned" | "sick" | "leave" | "unavailable";

/** A shift a team driver already has that day (a driver may drive more than one route a day). */
export type TeamPlannedShift = { id: string; depot: string; startsAt: string | null; endsAt: string | null; route: string | null };

/**
 * A driver of the team, for the shift form's picker. `busy` is "planned" only
 * before migration 20261209180000; since then `planned` lists their shifts
 * that day and the database refuses only overlapping times.
 */
export type TeamDriverOption = {
  id: string;
  name: string;
  licences: string;
  busy: BusyReason | null;
  plannedAt: string | null;
  planned: TeamPlannedShift[];
};

type RawDriverOption = {
  id: string;
  name: string;
  licences: string;
  busy: BusyReason | null;
  planned_at: string | null;
  planned?: { id: string; depot: string; starts_at: string | null; ends_at: string | null; route: string | null }[];
};

export function parseDriverOptions(rows: RawDriverOption[] | null): TeamDriverOption[] {
  return (rows ?? []).map((d) => ({
    id: d.id,
    name: d.name,
    licences: d.licences,
    busy: d.busy,
    plannedAt: d.planned_at,
    planned: (d.planned ?? []).map((p) => ({ id: p.id, depot: p.depot, startsAt: p.starts_at, endsAt: p.ends_at, route: p.route })),
  }));
}

export type TeamLeave = {
  id: string;
  driver: string;
  kind: "Holiday" | "ATV" | "Unpaid";
  startsOn: string;
  endsOn: string;
  note: string | null;
  createdAt: string;
  /** The planned shifts approving would cancel (at any depot). */
  shifts: { day: string; depot: string; route: string | null }[];
};

export type TeamSwap = {
  id: string;
  from: string;
  to: string;
  shift: { day: string; startsAt: string | null; endsAt: string | null; route: string | null; depot: string | null };
  depotId: string;
  note: string | null;
  answeredAt: string | null;
};

export type TeamRequests = { leave: TeamLeave[]; swaps: TeamSwap[] };

type RawRequests = {
  leave: { id: string; driver: string; kind: TeamLeave["kind"]; starts_on: string; ends_on: string; note: string | null; created_at: string; shifts: TeamLeave["shifts"] | null }[] | null;
  swaps: {
    id: string;
    from: string;
    to: string;
    shift: { day: string; starts_at: string | null; ends_at: string | null; route: string | null; depot: string | null };
    depot_id: string;
    note: string | null;
    answered_at: string | null;
  }[] | null;
};

export function parseRequests(r: RawRequests): TeamRequests {
  return {
    leave: (r.leave ?? []).map((l) => ({
      id: l.id,
      driver: l.driver,
      kind: l.kind,
      startsOn: l.starts_on,
      endsOn: l.ends_on,
      note: l.note,
      createdAt: l.created_at,
      shifts: l.shifts ?? [],
    })),
    swaps: (r.swaps ?? []).map((w) => ({
      id: w.id,
      from: w.from,
      to: w.to,
      shift: { day: w.shift.day, startsAt: w.shift.starts_at, endsAt: w.shift.ends_at, route: w.shift.route, depot: w.shift.depot },
      depotId: w.depot_id,
      note: w.note,
      answeredAt: w.answered_at,
    })),
  };
}

export const INCIDENT_KINDS = ["damage", "accident", "complaint", "no_show", "other"] as const;
export type IncidentKind = (typeof INCIDENT_KINDS)[number];

export type TeamIncident = {
  id: string;
  depotId: string;
  kind: IncidentKind;
  vehicle: string | null;
  vehicleId: string | null;
  driver: string | null;
  note: string;
  photos: number;
  reportedBy: string | null;
  reportedAt: string;
  status: "open" | "handled";
};

type RawIncident = {
  id: string;
  depot_id: string;
  kind: IncidentKind;
  vehicle: string | null;
  vehicle_id: string | null;
  driver: string | null;
  note: string;
  photos: number;
  reported_by: string | null;
  reported_at: string;
  status: TeamIncident["status"];
};

export function parseIncidents(rows: RawIncident[] | null): TeamIncident[] {
  return (rows ?? []).map((i) => ({
    id: i.id,
    depotId: i.depot_id,
    kind: i.kind,
    vehicle: i.vehicle,
    vehicleId: i.vehicle_id,
    driver: i.driver,
    note: i.note,
    photos: i.photos,
    reportedBy: i.reported_by,
    reportedAt: i.reported_at,
    status: i.status,
  }));
}

export type DepotVan = {
  id: string;
  plate: string;
  label: string | null;
  status: string;
  shift: {
    id: string;
    driver: string;
    depotId: string;
    route: string | null;
    startsAt: string | null;
    /** At one of the voorman's depots. */
    mine: boolean;
    checked: boolean;
    clocked: boolean;
  } | null;
  lastCheck: { id: string; day: string; driver: string; damage: boolean | null; doneAt: string; photos: string[] } | null;
  /** Damage from van checks not handled yet, plus open incidents. */
  openDamage: number;
};

type RawDepotVan = {
  id: string;
  plate: string;
  label: string | null;
  status: string;
  shift: { id: string; driver: string; depot_id: string; route: string | null; starts_at: string | null; mine: boolean; checked: boolean; clocked: boolean } | null;
  last_check: { id: string; day: string; driver: string; damage: boolean | null; done_at: string; photos: string[] | null } | null;
  open_damage: number;
};

export function parseDepotVans(rows: RawDepotVan[] | null): DepotVan[] {
  return (rows ?? []).map((v) => ({
    id: v.id,
    plate: v.plate,
    label: v.label,
    status: v.status,
    shift: v.shift && {
      id: v.shift.id,
      driver: v.shift.driver,
      depotId: v.shift.depot_id,
      route: v.shift.route,
      startsAt: v.shift.starts_at,
      mine: v.shift.mine,
      checked: v.shift.checked,
      clocked: v.shift.clocked,
    },
    lastCheck: v.last_check && {
      id: v.last_check.id,
      day: v.last_check.day,
      driver: v.last_check.driver,
      damage: v.last_check.damage,
      doneAt: v.last_check.done_at,
      photos: v.last_check.photos ?? [],
    },
    openDamage: Number(v.open_damage ?? 0),
  }));
}

/** A van check photo, for a team leader (the database checks the depot). */
export const checkPhotoUrl = (checkId: string, kind: string) => `/driver/team/check/${checkId}/${kind}`;

/** The database's refusal of a shift change, as a key of the texts' shift errors. */
export function shiftErrorKey(message: string, detail?: string | null):
  | "mine"
  | "gone"
  | "past"
  | "notPublished"
  | "clocked"
  | "notYet"
  | "notTeam"
  | "busyPlanned"
  | "busyOverlap"
  | "busySick"
  | "busyLeave"
  | "busyUnavailable"
  | "generic" {
  if (/own shift/i.test(message)) return "mine";
  if (/Shift not found|no longer be changed|Not one of your depots/i.test(message)) return "gone";
  if (/day has passed/i.test(message)) return "past";
  if (/not come yet/i.test(message)) return "notYet";
  if (/not published/i.test(message)) return "notPublished";
  if (/clocked in/i.test(message)) return "clocked";
  if (/Not a driver of your depots/i.test(message)) return "notTeam";
  if (detail === "overlap" || /another shift at that time/i.test(message)) return "busyOverlap";
  if (/not free/i.test(message)) {
    if (detail === "sick") return "busySick";
    if (detail === "leave") return "busyLeave";
    if (detail === "unavailable") return "busyUnavailable";
    return "busyPlanned";
  }
  return "generic";
}

// ── Phase 3: alerts ──────────────────────────────────────────────────────

/** The alerts a team leader can turn off (migration 20261209090000). */
export const TEAM_ALERTS = ["sick", "late", "damage", "requests", "weekly", "vans"] as const;
export type TeamAlert = (typeof TEAM_ALERTS)[number];

// ── Phase 4: KPIs ────────────────────────────────────────────────────────

/** The counts behind the KPIs: for one driver, depot and week, or a total. */
export type KpiCounts = { shifts: number; timed: number; onTime: number; noShow: number; sick: number; damage: number; fines: number };

/** One driver at one depot in one week (voorman_kpis, migration 20261209100000). */
export type KpiRow = KpiCounts & { driverId: string; name: string; me: boolean; depotId: string; week: string };

export type TeamKpis = { from: string; to: string; weeks: number; rows: KpiRow[] };

type RawKpiRow = {
  driver_id: string;
  name: string;
  me: boolean;
  depot_id: string;
  week: string;
  shifts: number;
  timed: number;
  on_time: number;
  no_show: number;
  sick: number;
  damage: number;
  fines: number;
};

export function parseKpis(r: { from: string; to: string; weeks: number; rows: RawKpiRow[] | null }): TeamKpis {
  return {
    from: r.from,
    to: r.to,
    weeks: r.weeks,
    rows: (r.rows ?? []).map((x) => ({
      driverId: x.driver_id,
      name: x.name,
      me: x.me,
      depotId: x.depot_id,
      week: x.week,
      shifts: Number(x.shifts),
      timed: Number(x.timed),
      onTime: Number(x.on_time),
      noShow: Number(x.no_show),
      sick: Number(x.sick),
      damage: Number(x.damage),
      fines: Number(x.fines),
    })),
  };
}

export const ZERO_KPIS: KpiCounts = { shifts: 0, timed: 0, onTime: 0, noShow: 0, sick: 0, damage: 0, fines: 0 };

export function sumKpis(rows: KpiCounts[]): KpiCounts {
  const t = { ...ZERO_KPIS };
  for (const r of rows) {
    t.shifts += r.shifts;
    t.timed += r.timed;
    t.onTime += r.onTime;
    t.noShow += r.noShow;
    t.sick += r.sick;
    t.damage += r.damage;
    t.fines += r.fines;
  }
  return t;
}

/** Share of clocked-in shifts started at most 15 minutes late (0–1), or null without any. */
export const onTimeShare = (t: KpiCounts) => (t.timed ? t.onTime / t.timed : null);

/** Share of shifts missed through sickness or a no-show (0–1), or null without shifts. */
export const absenceShare = (t: KpiCounts) => (t.shifts + t.sick ? (t.sick + t.noShow) / (t.shifts + t.sick) : null);

/** How an on-time share looks: fine from 90 %, a warning from 75 %, bad below. */
export const onTimeTone = (share: number | null): "ok" | "warn" | "crit" | "none" =>
  share === null ? "none" : share >= 0.9 ? "ok" : share >= 0.75 ? "warn" : "crit";

// ── Hours ───────────────────────────────────────────────────────────────

/** One shift on the Hours page: planned, clocked and (once approved) worked times, all "HH:MM". */
export type HoursShift = {
  id: string;
  depotId: string;
  driver: string;
  mine: boolean;
  route: string | null;
  vehicle: string | null;
  startsAt: string | null;
  endsAt: string | null;
  status: "planned" | "confirmed" | "no_show";
  clock: { in: string; out: string | null; breakMinutes: number | null; auto: boolean } | null;
  worked: { startsAt: string; endsAt: string; breakMinutes: number; hours: number; approved: boolean; approvedBy: string | null } | null;
};

export type TeamHours = { day: string; today: string; shifts: HoursShift[] };

type RawHoursShift = {
  id: string;
  depot_id: string;
  driver: string;
  mine: boolean;
  route: string | null;
  vehicle: string | null;
  starts_at: string | null;
  ends_at: string | null;
  status: HoursShift["status"];
  clock: { in: string; out: string | null; break: number | null; auto: boolean | null } | null;
  worked: { starts_at: string; ends_at: string; break: number; hours: number | string; approved: boolean; approved_by: string | null } | null;
};

export function parseHours(r: { day: string; today: string; shifts: RawHoursShift[] | null }): TeamHours {
  return {
    day: r.day,
    today: r.today,
    shifts: (r.shifts ?? []).map((s) => ({
      id: s.id,
      depotId: s.depot_id,
      driver: s.driver,
      mine: s.mine,
      route: s.route,
      vehicle: s.vehicle,
      startsAt: s.starts_at,
      endsAt: s.ends_at,
      status: s.status,
      clock: s.clock ? { in: s.clock.in, out: s.clock.out, breakMinutes: s.clock.break, auto: !!s.clock.auto } : null,
      worked: s.worked
        ? {
            startsAt: s.worked.starts_at,
            endsAt: s.worked.ends_at,
            breakMinutes: s.worked.break,
            hours: Number(s.worked.hours) || 0,
            approved: s.worked.approved,
            approvedBy: s.worked.approved_by,
          }
        : null,
    })),
  };
}

/** Where a shift stands on the Hours page. */
export function hoursState(s: HoursShift): "approved" | "noShow" | "working" | "open" {
  if (s.worked?.approved) return "approved";
  if (s.status === "no_show") return "noShow";
  if (s.clock && !s.clock.out) return "working";
  return "open";
}

/** The error key for a failed voorman_hours_save. */
export function hoursErrorKey(message: string): "approved" | "working" | "clocked" | "times" | "old" | "future" | "gone" | "generic" {
  if (/already approved/i.test(message)) return "approved";
  if (/still clocked in/i.test(message)) return "working";
  if (/already clocked in/i.test(message)) return "clocked";
  if (/times and the break/i.test(message)) return "times";
  if (/too long ago/i.test(message)) return "old";
  if (/not come yet/i.test(message)) return "future";
  if (/not found/i.test(message)) return "gone";
  return "generic";
}
