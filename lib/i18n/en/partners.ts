/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";

/** English: The Partners page. Dutch is in ../nl/partners.ts with the same keys. */
const en = {
  /** A depot's request badge. */
  req: {
    allFilled: "All filled",
    /** "3 open from 10 Dec" */
    openFrom: (n: number, when: string) => `${n} open from ${when}`,
    /** "2 to fill by 7 Dec" */
    toFillBy: (n: number, when: string) => `${n} to fill by ${when}`,
  },
  /** "3 depots" */
  depotCount: (n: number) => count(n, "depot", "depots"),
  /** "Account: Sanne Jansen" */
  manager: (name: string) => `Account: ${name}`,
  notAssigned: "Not assigned",
  contractRenews: (date: string) => `Contract renews ${date}`,
  noRenewal: "No renewal date",
  tiles: {
    partners: "Partner companies",
    depots: "Depots",
    placed: "Drivers placed",
    avgFill: "Average fill rate",
  },
  card: {
    activeDrivers: "Active drivers",
    stillToFill: "Still to fill",
    fillRate: "Fill rate",
    view: "View partner",
  },
  addPartner: "Add a partner company",
  depotsHeading: "Depots",
  /** For the table footer: "Showing 1–25 of 40 depots". */
  depotNoun: { one: "depot", many: "depots" },
  /** "12 depots in the Amsterdam region" */
  depotsInRegion: (n: number) => `${count(n, "depot", "depots")} in the Amsterdam region`,
  searchLabel: "Search depots",
  searchPlaceholder: "Depot, area, contact…",
  requests: "Requests",
  reqFilter: {
    all: "All",
    urgent: "Urgent",
    open: "Open",
    ok: "Covered",
  },
  cols: {
    depot: "Depot",
    area: "Area",
    drivers: "Drivers",
    shiftStart: "Shift start",
    contact: "Depot contact",
    requests: "Requests",
    actions: "Actions",
  },
  empty: {
    match: (q: string) => `No depots match "${q}"`,
    filtered: "No depots with these requests",
    filteredBody: "Try another depot, area or contact, or clear the filters.",
    noneTitle: "No depots yet",
    noneBody: "Once this partner has depots, their driver requests and fill rate show up here.",
  },
  errors: {
    loadPartners: (m: string) => `Could not load partners: ${m}`,
    loadDepots: (m: string) => `Could not load depots: ${m}`,
    loadPlacements: (m: string) => `Could not load placements: ${m}`,
    loadRequests: (m: string) => `Could not load partner requests: ${m}`,
    loadRoster: (m: string) => `Could not load the roster: ${m}`,
  },
};

export default en;
