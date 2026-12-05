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
  errors: {
    invalid: "Invalid documents.",
    sendFailed: "Could not send the request. Try again.",
    notFound: "Document not found.",
    loadFailed: (msg: string) => `Could not load documents: ${msg}`,
  },
};

export default en;
