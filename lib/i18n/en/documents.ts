/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";

/** English: The Documents page. Dutch is in ../nl/documents.ts with the same keys. */
const en = {
  /** A partner badge named after its partner: "FedEx badge". */
  badge: (partner: string) => `${partner} badge`,
  requestedToday: "Requested today",
  requestedOn: (day: string) => `Requested · ${day}`,
  /** Expiry of a document that expires soon: "10 Dec 2026 · 5 days". */
  expiresIn: (date: string, days: number) => `${date} · ${count(days, "day", "days")}`,
  status: {
    crit: "Expires soon",
    warn: "Expiring",
    expired: "Expired",
    missing: "Missing",
    valid: "Valid",
  },
  action: {
    renew: "Request renewal",
    newCopy: "Request new copy",
    upload: "Request upload",
    view: "View",
  },
  stats: {
    valid: "Valid documents",
    expiring: "Expire within 30 days",
    expired: "Expired",
    missing: "Missing",
  },
  titles: {
    attention: "Needs action",
    expiring: "Expiring within 30 days",
    expired: "Expired",
    missing: "Missing",
    valid: "Valid documents (latest uploads)",
  },
  filterTiles: "Filter documents",
  allTypes: "All types",
  search: "Search documents",
  searchPlaceholder: "Driver, document, number…",
  reminder: "Reminder",
  reminderAll: "All",
  reminderNo: "Not sent yet",
  reminderYes: "Already sent",
  type: "Type",
  sendThese: (n: number) => `Send reminders to these ${n}`,
  sendAll: "Send all reminders",
  /** In the bulk bar, for the ticked documents that need one. */
  sendReminders: "Send reminders",
  columns: {
    driver: "Driver",
    document: "Document",
    number: "Number",
    expires: "Expires",
    status: "Status",
    action: "Action",
    actions: "Actions",
  },
  noMatch: (q: string) => `No documents match “${q}”`,
  nothingNeedsAction: "Nothing needs action",
  noneHere: "No documents here",
  clearAll: "Clear search and filters",
  showAttention: "Show what needs action",
  noMatchText: "Try another driver name, document or number, or clear the filters.",
  allValidText: "Every driver’s documents are valid. Expiring and missing documents show up here.",
  noFilterMatch: "No documents match this filter.",
  /** Pagination: "Showing 1–25 of 80 documents". */
  pager: { one: "document", many: "documents" },
  footer: "Drivers get an automatic reminder 30, 14 and 3 days before a document expires.",
  sent: {
    /** "2 sent by drivers" */
    title: (n: number) => `${n} sent by ${n === 1 ? "a driver" : "drivers"}`,
    hint: "Photographed in the driver app. Check them and put them on file.",
    /** "sent 2 hours ago" */
    when: (ago: string) => `sent ${ago}`,
    photos: (n: number): string => (n === 1 ? "1 photo" : `${n} photos`),
    onFileUntil: (date: string) => `on file until ${date}`,
    review: "Review",
    dialogTitle: (doc: string, driver: string) => `${doc} from ${driver}`,
    photosFailed: "The photos could not be opened.",
    photoAlt: (n: number, doc: string) => `${doc}, photo ${n}`,
    issuedOn: "Issued on",
    expiresOn: "Valid until",
    expiresOnOptional: "Valid until (if it says)",
    reason: "Reason if you send it back",
    reasonHint: "The driver sees this in the app.",
    reasonPh: "e.g. the photo is blurry",
    replaces: "Accepting replaces the document on file. Check the last 4 digits on the driver's page afterwards.",
    needExpiry: "Fill in the date it is valid until.",
    beforeIssue: "Valid until is before the issue date.",
    needReason: "Say why you send it back: the driver sees it.",
    alreadyReviewed: "Someone has already reviewed this one.",
    failed: "Could not save. Try again.",
    cancel: "Cancel",
    reject: "Send back",
    accept: "Accept and put on file",
    accepted: (doc: string, driver: string) => `${doc} of ${driver} is on file`,
    rejected: (doc: string, driver: string) => `${doc} sent back to ${driver}`,
    /** The tabs of the panel: waiting for review, and reviewed in the last 60 days. */
    tabWaiting: (n: number) => `Waiting · ${n}`,
    tabReviewed: (n: number) => `Reviewed · ${n}`,
    reviewedHint: "Reviewed in the last 60 days",
    noneWaiting: "Nothing waiting for review.",
    noneReviewed: "Nothing reviewed in the last 60 days.",
    statusAccepted: "Accepted",
    statusRejected: "Sent back",
    /** "by anna@teamcargo.nl, 2 hours ago" */
    reviewedBy: (who: string, ago: string) => `by ${who}, ${ago}`,
    view: "View photos",
    close: "Close",
  },
  errors: {
    invalid: "Invalid documents.",
    sendFailed: "Could not send the request. Try again.",
    notFound: "Document not found.",
    loadFailed: (msg: string) => `Could not load documents: ${msg}`,
  },
};

export default en;
