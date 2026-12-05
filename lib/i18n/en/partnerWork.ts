/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: The Partner work page. Dutch is in ../nl/partnerWork.ts with the same keys. */
const en = {
  noAccess: "You have no access to partner work",
  noAccessBody:
    "What FedEx and Transmission paid per route and day is financial data. Someone with full access can give you access in Settings → Team.",
  couldNotLoadMonths: (msg: string) => `Could not load months: ${msg}`,
  emptyTitle: "No partner work yet",
  emptyText: "FedEx settlements and Transmission rides show up here after the spreadsheet import.",
  /** "No partner work in November 2026" */
  noneInMonth: (month: string) => `No partner work in ${month}`,
  pickAnother: "Pick another month.",
  nothingMatches: "Nothing matches",
  tryAnother: "Try another route or name, or clear the filters.",
  clearSearchFilters: "Clear search and filters",
  total: (filtered: boolean): string => (filtered ? "Total for these filters" : "Total"),
  colDate: "Date",
  colPartnerDepot: "Partner · depot",
  colRoute: "Route",
  colDriver: "Driver",
  colWhat: "What",
  colHours: "Hours",
  colStops: "Stops",
  colQtyRate: "Qty × rate",
  colAmount: "Amount",
  colSource: "Source",
  colLines: "Lines",
  stopsTip: (delivered: number, billable: number | null) => `${delivered} delivered, ${billable ?? "?"} billable`,
  notGiven: "Not given",
  /** "Paid by partners in November 2026" */
  paidIn: (month: string) => `Paid by partners in ${month}`,
  routesDriven: "Routes driven (route × day)",
  drivers: "Drivers",
  unlinkedLines: "Lines without a linked driver",
  show: "Show",
  perRoute: "Per route and day",
  everyLine: "Every line",
  search: "Search partner work",
  searchPlaceholder: "Route, driver, activity…",
  partner: "Partner",
  allPartners: "All partners",
  source: "Source",
  driver: "Driver",
  linked: "Linked",
  notLinked: "Not linked",
  routesNoun: { one: "route", many: "routes" },
  linesNoun: { one: "line", many: "lines" },
  notLinkedTitle: "Not linked to a driver in the portal",
  notLinkedNote: "not linked",
};

export default en;
