/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";

/** English: The Hours page. Dutch is in ../nl/hours.ts with the same keys. */
const en = {
  /** "Week 49" */
  weekLabel: (n: number) => `Week ${n}`,
  /** Where a row's hours came from, for a weekly timesheet (imported shifts show their source). */
  timesheet: "Timesheet",
  allPartners: "All partners",
  /** For the table footer: "Showing 1–25 of 40 timesheets". */
  noun: { one: "timesheet", many: "timesheets" },
  tiles: {
    /** `week` is the week label in lower case: "week 49". */
    loggedIn: (week: string) => `Hours logged in ${week}`,
    loggedThisWeek: "Hours logged this week",
    awaiting: "Awaiting approval",
    approved: "Approved",
    overtime: "Overtime",
  },
  /** "12,5 h" */
  hoursValue: (v: string) => `${v} h`,
  prevWeek: "Previous week",
  nextWeek: "Next week",
  noTimesheets: "No timesheets",
  noWeeks: "No weeks logged yet",
  searchLabel: "Search timesheets",
  searchPlaceholder: "Driver or partner…",
  status: "Status",
  partner: "Partner",
  filter: {
    all: "All",
    waiting: "Waiting for approval",
    approved: "Approved",
    overtime: "Over 40 hours",
  },
  approveAll: "Approve all shown",
  exportPayroll: "Export to payroll",
  /** A column of the CSV export of ticked rows: "Timesheet" or the system the shifts came from. */
  csvSource: "Source",
  cols: {
    driver: "Driver",
    partner: "Partner",
    total: "Total",
    status: "Status",
    action: "Action",
    actions: "Actions",
  },
  empty: {
    noneTitle: "No timesheets this week",
    matchTitle: (q: string) => `No timesheets match "${q}"`,
    statusTitle: "No timesheets with this status",
    partnerTitle: "No timesheets for this partner",
    clear: "Clear search and filters",
    showAll: "Show all partners",
    noneBody: "Hours show up here once drivers log them for this week.",
    narrowedBody: "Try another name, or clear the filters.",
    partnerBody: "None of this partner's drivers logged hours this week.",
  },
  /** "3 shifts · Shiftbase" */
  shiftsFrom: (n: number, source: string) => `${count(n, "shift", "shifts")} · ${source}`,
  approvedChip: "Approved",
  awaitingChip: "Awaiting",
  approve: "Approve",
  undoApproval: "Undo approval",
  overtimeNote: "Hours over 40 in a week are shown in amber and paid as overtime.",
  unreachable: "Could not reach the server. Try again.",
  errors: {
    invalidState: "Invalid approval state.",
    invalidSelection: "Invalid selection.",
    save: (m: string) => `Could not save the approval: ${m}`,
    notFound: "Some timesheets could not be found.",
    notAllowedShifts: "You are not allowed to approve imported shifts.",
    loadPartners: (m: string) => `Could not load partners: ${m}`,
    loadTimesheets: (m: string) => `Could not load timesheets: ${m}`,
    loadShifts: (m: string) => `Could not load shifts: ${m}`,
    loadPlacements: (m: string) => `Could not load placements: ${m}`,
  },
};

export default en;
