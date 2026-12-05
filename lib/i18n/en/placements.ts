/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * English: The Placements page. Dutch is in ../nl/placements.ts with the same keys.
 * Contract types ("Agency", "Fixed-term") are stored values and stay as they are.
 */
const en = {
  /** End date of a placement without one. */
  ongoing: "Ongoing",
  /** Bar tooltip: "Daan de Vries: 3 Mar 2026 to Ongoing" */
  tip: (name: string, from: string, to: string) => `${name}: ${from} to ${to}`,
  /** Under the table: "Timeline runs Jan 2026 to Jun 2027" */
  timelineRuns: (from: string, to: string) => `Timeline runs ${from} to ${to}`,
  status: {
    active: "Active",
    starting: "Starting",
    ending: "Ending soon",
    ended: "Ended",
  },
  tabs: {
    active: "Active",
    starting: "Starting soon",
    ending: "Ending soon",
    ended: (year: string) => `Ended in ${year}`,
  },
  tiles: {
    active: "Active placements",
    starting: "Starting soon",
    ending: "Ending soon",
    ended: (year: string) => `Ended in ${year}`,
  },
  tabsLabel: "Placement status",
  searchLabel: "Search placements",
  searchPlaceholder: "Driver or partner…",
  partner: "Partner",
  allPartners: "All partners",
  contract: "Contract",
  legend: {
    fixed: "Fixed end date",
    ongoing: "Ongoing",
    today: "Today",
  },
  cols: {
    driver: "Driver",
    partnerDepot: "Partner · depot",
    type: "Type",
    start: "Start",
    end: "End",
    status: "Status",
    actions: "Actions",
  },
  empty: {
    match: (q: string) => `No placements match "${q}"`,
    filtered: "No placements with these filters",
    active: "No active placements",
    starting: "No placements starting soon",
    ending: "No placements ending soon",
    ended: (year: string) => `No placements ended in ${year}`,
    clear: "Clear search and filters",
    showActive: "Show active placements",
    narrowedBody: "Try another name or partner, or clear the filters.",
    activeBody: "When a driver starts at a partner depot, the placement shows up here.",
    endedBody: "Placements that finished this year show up here.",
    soonBody: "Placements that start or end in the coming weeks show up here.",
  },
  exportList: "Export list",
  /** For the table footer: "Showing 1–25 of 40 placements". */
  noun: { one: "placement", many: "placements" },
  errors: {
    load: (m: string) => `Could not load placements: ${m}`,
  },
};

export default en;
