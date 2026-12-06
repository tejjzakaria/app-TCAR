/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * English: The Payroll page. Dutch is in ../nl/payroll.ts with the same keys.
 * Period statuses (Open, Exported, Closed) are stored values and stay as they are.
 */
const en = {
  noAccess: "You have no access to payroll",
  noAccessBody: "Pay periods are pay data. Someone with full access can give you access in Settings → Team.",
  /** "2026 · period 13" */
  periodName: (year: number, period: number) => `${year} · period ${period}`,
  /** "Period 13 · 2026", for the tile (it counts up the first number). */
  periodTile: (year: number, period: number) => `Period ${period} · ${year}`,
  colPeriod: "Period",
  colEmployer: "Employer",
  colDates: "Dates",
  colStatus: "Status",
  colExported: "Exported",
  colLines: "Pay lines",
  /** "1 Dec – 28 Dec 2026" */
  dates: (from: string, to: string) => `${from} – ${to}`,
  tileOpen: "Open periods",
  tileCurrent: "Current period",
  tileLastExported: "Last exported",
  tilePaidUntil: "Drivers see paid until",
  none: "—",
  explainer:
    "When a period is Exported or Closed, drivers see the weeks that end in it as “Paid” in the driver app. Set it back to Open to undo.",
  newPeriod: "New period",
  newPeriodTitle: "New payroll period",
  year: "Year",
  period: "Period number",
  markExported: "Mark exported",
  close: "Close period",
  reopen: "Open again",
  saved: (name: string) => `${name} saved`,
  added: (name: string) => `${name} added`,
  emptyTitle: "No payroll periods yet",
  emptyText: "Add the first period. Drivers see weeks as paid once their period is exported.",
  nothingMatches: "Nothing matches",
  tryAnother: "Try another status or year.",
  clearFilters: "Clear filters",
  status: "Status",
  yearFilter: "Year",
  periodsNoun: { one: "period", many: "periods" },
  errDuplicate: "That employer already has this period for this year.",
  errOrder: "The end date cannot be before the start date.",
  errNoAccess: "Only people allowed to edit Payroll can add periods.",
  errFailed: (message: string) => `Could not add the period: ${message}`,
};

export default en;
