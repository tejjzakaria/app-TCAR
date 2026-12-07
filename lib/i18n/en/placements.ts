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
  /** Row menu actions. */
  actions: {
    change: "Change placement",
    add: "Add placement",
    showHistory: "Show history",
    hideHistory: "Hide history",
  },
  /** A driver's placements, newest first, under their row. */
  history: {
    title: (name: string) => `Where ${name} has been placed`,
    /** The toggle under the driver's name: "3 placements". */
    count: (n: number) => (n === 1 ? "1 placement" : `${n} placements`),
    current: "Current",
    starting: "Starting",
    ended: "Ended",
    /** "3 Mar 2026 – Ongoing" */
    range: (from: string, to: string) => `${from} – ${to}`,
    route: (route: string) => `Route ${route}`,
  },
  dialog: {
    changeTitle: (name: string) => `Change placement · ${name}`,
    addTitle: (name: string) => `Add placement · ${name}`,
    changeIntro: "The current placement ends the day before the new one starts. Both stay in the driver's history.",
    addIntro: "The driver keeps their other placements. Use this when they also start at another partner or depot.",
    current: "Current placement",
    since: (date: string) => `since ${date}`,
    until: (date: string) => `until ${date}`,
    newDepot: "New partner · depot",
    depot: "Partner · depot",
    chooseDepot: "Choose a depot",
    loading: "Loading depots…",
    couldNotLoad: "Could not load the depots. Close this and try again.",
    startsOn: "Starts on",
    endsOn: "Ends on (optional)",
    contract: "Contract",
    route: "Route",
    partnerRef: "Partner reference",
    note: "Note (optional)",
    notePlaceholderChange: "e.g. Moved at the partner's request",
    notePlaceholderAdd: "e.g. Also drives Saturdays here",
    /** "FedEx · Utrecht ends on 9 Dec 2026. PostNL · Amersfoort starts on 10 Dec 2026." */
    summary: (from: string, endDay: string, to: string, startDay: string) => `${from} ends on ${endDay}. ${to} starts on ${startDay}.`,
    sameAsNow: "That is the current placement. Pick another depot or contract.",
    cancel: "Cancel",
    saving: "Saving…",
    saveChange: "Change placement",
    saveAdd: "Add placement",
    changed: (name: string, place: string) => `${name} moves to ${place}`,
    added: (name: string, place: string) => `${name} placed at ${place}`,
    errors: {
      noAccess: "You can't change placements.",
      invalid: "Some details are missing or not valid.",
      notFound: "This placement no longer exists. Refresh the page.",
      overlap: "The driver already has a placement at this depot in that period.",
      startsTooEarly: "The new placement must start after the current one's first day.",
      alreadyEnded: "This placement already ended. Use Add placement instead.",
      endsBeforeStart: "The end date is before the start date.",
      unknownDepot: "That depot no longer exists.",
      needsUpdate: "The database needs an update before this works. Ask an admin to run the latest migration.",
      couldNotSave: (m: string) => `Could not save the placement: ${m}`,
      couldNotReach: "Could not reach the server. Check your connection and try again.",
    },
  },
  exportList: "Export list",
  /** For the table footer: "Showing 1–25 of 40 placements". */
  noun: { one: "placement", many: "placements" },
  errors: {
    load: (m: string) => `Could not load placements: ${m}`,
  },
};

export default en;
