/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count, plural } from "@/lib/i18n/count";

/** English: The Planning page. Dutch is in ../nl/planning.ts with the same keys. */
const en = {
  /** "Week 49" */
  weekLabel: (n: number) => `Week ${n}`,
  tiles: {
    needed: "Shifts this week",
    open: "Shifts still open",
    covered: "Covered",
  },
  prevWeek: "Previous week",
  nextWeek: "Next week",
  noRoster: "No roster",
  noWeeks: "No weeks planned yet",
  depot: "Depot",
  cell: {
    noShifts: "No shifts",
    /** "2 open" */
    open: (gap: number) => `${gap} open`,
    covered: "Covered",
    /** Tooltips: "PostNL, Mon: no shifts" */
    tipNone: (depot: string, day: string) => `${depot}, ${day}: no shifts`,
    tipOpen: (depot: string, day: string, filled: number, needed: number) =>
      `${depot}, ${day}: ${filled} of ${needed} ${plural(needed, "shift", "shifts")} filled`,
    tipFull: (depot: string, day: string, needed: number) =>
      needed === 1 ? `${depot}, ${day}: the one shift is filled` : `${depot}, ${day}: all ${needed} shifts filled`,
  },
  empty: {
    noDepotsTitle: "No depots yet",
    noDepotsBody: "Add depots to a partner to plan shifts for them here.",
    noRosterTitle: "No roster planned yet",
    noRosterBody: "Once a week is planned, each depot's shifts show up here.",
  },
  legend: {
    full: "Fully covered",
    open: "Shifts open",
    none: "No shifts",
  },
  openShifts: "Open shifts",
  openIntro: "Assign drivers from the available pool. The roster updates straight away.",
  noOpenTitle: "No open shifts",
  noOpenBody: "Every shift this week has a driver.",
  /** "2 filled" */
  filledCount: (n: number) => `${n} filled`,
  /** "1 shift open" / "3 shifts open" */
  openCount: (n: number) => `${count(n, "shift", "shifts")} open`,
  assigned: "Assigned",
  assign: "Assign from pool",
  unreachable: "Could not reach the server. Try again.",
  errors: {
    unknownDepot: "Unknown depot.",
    invalidDay: "Invalid day.",
    readRoster: (m: string) => `Could not read the roster: ${m}`,
    gone: "That shift is no longer on the roster.",
    invalidFilled: "Invalid number of filled shifts.",
    saveRoster: (m: string) => `Could not save the roster: ${m}`,
    loadDepots: (m: string) => `Could not load depots: ${m}`,
    loadRoster: (m: string) => `Could not load the roster: ${m}`,
    loadWeeks: (m: string) => `Could not load weeks: ${m}`,
  },
};

export default en;
