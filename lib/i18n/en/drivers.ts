/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";

/** English: The Drivers list. Dutch is in ../nl/drivers.ts with the same keys. */
const en = {
  /** A document's state, worked out in data.ts (also shown on the profile). */
  doc: {
    missing: "Missing",
    /** BSN registration with no expiry date. */
    done: "Done",
    valid: "Valid",
    expired: (date: string) => `Expired ${date}`,
    expiresIn: (days: number) => `Expires in ${count(days, "day", "days")}`,
  },
  /** The most urgent document in the table: "Driving licence · 12 days". */
  left: {
    days: (n: number) => count(n, "day", "days"),
    expired: "expired",
    missing: "missing",
  },
  loadFailed: (msg: string) => `Could not load drivers: ${msg}`,
  loadPartnersFailed: (msg: string) => `Could not load partners: ${msg}`,

  /** Labels for the kinds of review flag from the spreadsheet import. */
  flagKinds: {
    "Guessed match": "Guessed match",
    "Worked out": "Worked out",
    "Approximate date": "Approximate date",
    Merged: "Merged",
    "Left out": "Left out",
  },
  flagsIntro: "From the spreadsheet import: links and facts it was not sure about.",
  markChecked: "Mark as checked",
  toCheck: (n: number) => `${n} to check`,
  toCheckHeading: "TO CHECK",

  allPartners: "All partners",
  docFilters: {
    problem: "Expired or missing",
    expiring: "Expiring within 30 days",
    complete: "Complete",
  },
  openProfile: "Open profile",
  call: "Call",
  tiles: {
    total: "Drivers in total",
    tomorrow: (n: number) => `${n} tomorrow`,
  },
  statusTabs: "Driver status",
  searchLabel: "Search drivers",
  searchPlaceholder: "Name, phone, partner, route…",
  documents: "Documents",
  needsReview: "Needs review",
  needsReviewTitle: "Drivers with something from the spreadsheet import to check",
  partner: "Partner",
  export: "Export",
  /** The driver app filter and the icon next to a name. */
  app: {
    filter: "Driver app",
    all: "Everyone",
    has: "Has the app",
    none: "No app",
    noPush: "Notifications off",
    /** "Driver app · last opened 2 hours ago · notifications on" */
    title: (opened: string, push: boolean) => `Driver app · ${opened} · ${push ? "notifications on" : "notifications off"}`,
    opened: (ago: string) => `last opened ${ago}`,
    neverOpened: "not opened yet",
  },
  /** The "Message drivers" dialog. */
  message: {
    button: "Message drivers",
    title: "Message drivers",
    intro: "Drivers with the app see it under Messages. Phones with notifications on get it straight away.",
    to: "Send to",
    toAll: "Everyone with the app",
    toDepot: "Everyone at a depot",
    toDay: "Everyone planned on a day",
    depot: "Depot",
    anyDepot: "Every depot",
    day: "Day",
    body: "Message",
    placeholder: "E.g. The Utrecht depot opens 30 minutes later on Friday.",
    count: (n: number) => `${n} / 1000`,
    send: "Send",
    sending: "Sending…",
    sent: (n: number) => (n === 1 ? "Sent to 1 driver" : `Sent to ${n} drivers`),
    noneSent: "No driver with the app matches. Nothing was sent.",
    failed: "Could not send the message. Try again.",
    denied: "You may not send messages to drivers.",
    needDepot: "Pick a depot.",
    needDay: "Pick a day.",
    everyone: "Everyone",
    /** "Planned Fri 11 Dec · Amazon Utrecht" */
    dayLabel: (day: string, depot: string | null) => `Planned ${day}${depot ? ` · ${depot}` : ""}`,
  },
  cols: {
    driver: "Driver",
    partners: "Partners",
    licence: "Licence",
    documents: "Documents",
    status: "Status",
  },
  empty: {
    noMatch: (q: string) => `No drivers match "${q}"`,
    noDocGroup: "No drivers in this document group",
    allChecked: "All checked",
    noPartner: (partner: string) => `No drivers working for ${partner}`,
    noneYet: "No drivers yet",
    /** The status is a stored value ("Working", "On leave"). */
    noStatus: (status: string) => (status === "On leave" ? "No drivers on leave" : `No drivers ${status.toLowerCase()}`),
    clear: "Clear search and filters",
    noMatchBody: "Try another name, phone number, partner or route, or clear the filters.",
    allCheckedBody: "Nothing left to check for these drivers.",
    noPartnerBody: "No driver with this status has an open placement with this partner.",
    noneYetBody: "Drivers you add or hire from applications show up here.",
    noStatusBody: "No driver has this status right now.",
  },
  docsComplete: "Complete",
  /** Used in "Showing 1–25 of 335 drivers". */
  noun: { one: "driver", many: "drivers" },
  preview: "Driver preview",
  noneSelected: "No driver selected",
  noneSelectedBody: "Pick a driver from the list to see their details.",
  facts: {
    licence: "Licence",
    since: "With us since",
    phone: "Phone",
    languages: "Languages",
  },
  partnersHeading: "PARTNERS",
  notPlacedWithPartner: "Not placed with a partner",
  notPlaced: "Not placed",
  from: (date: string) => `From ${date}`,
  fromLower: (date: string) => `from ${date}`,
  more: (n: number) => `+${n} more`,
  documentsHeading: "DOCUMENTS",
  route: "Route",

  /** Errors from actions.ts. */
  actions: {
    notAllowedPrivate: "You are not allowed to see private details.",
    unknownDriver: "Unknown driver.",
    unknownField: "Unknown field.",
    loadDetailFailed: (msg: string) => `Could not load the detail: ${msg}`,
    notOnFile: "Not on file.",
    logFailed: "Could not record the view, so the detail stays hidden.",
    decryptFailed: "This detail could not be decrypted. Check PII_ENCRYPTION_KEY.",
    notAllowedFlags: "You are not allowed to mark flags as checked.",
    unknownFlag: "Unknown flag.",
    saveFailed: "Could not save. Try again.",
    alreadyChecked: "Already checked, or not found.",
  },
};

export default en;
