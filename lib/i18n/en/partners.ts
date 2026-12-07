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
  /** Standard driver rates on a partner's card. */
  rates: {
    title: "Standard rates",
    none: "Not set",
    from: (date: string) => `from ${date}`,
    edit: "Edit",
    view: "View",
    editLabel: (partner: string) => `Standard rates of ${partner}`,
    dialogTitle: (partner: string) => `${partner} standard rates`,
    intro:
      "What a driver gets per unit of each line on this partner's invoices, when they have no rate of their own for it. Leave a line empty when drivers get nothing for it.",
    validFrom: "Applies from",
    validFromNote:
      "A change applies from this month on; earlier months keep their rates. A line's first rate also covers the months before.",
    noLines: "No statements from this partner yet: its invoice lines appear here once one is imported.",
    save: "Save rates",
    close: "Close",
    saved: (partner: string) => `${partner} standard rates saved`,
    invalid: "A rate must be a number between 0 and 1000.",
    noAccess: "You may not change rates.",
    notReady: "Standard rates need the latest database update.",
    couldNotSave: (m: string) => `Could not save the rates: ${m}`,
  },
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
