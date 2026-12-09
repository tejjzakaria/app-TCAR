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
    /** Reading the photos with AI when the review opens. */
    reading: "Reading the document with AI…",
    readDone: "Filled in from the photos by AI (OpenAI). Check each field against the photos before you accept.",
    readFailed: (msg: string) => `Could not read it automatically: ${msg} Fill in the fields yourself.`,
    readAgain: "Read again",
    number: "Document number",
    numberHintId: "Only the last 4 characters are kept.",
    numberHint: "Kept as the reference.",
    otherKind: (shown: string, sent: string) => `The photos look like a ${shown}, not a ${sent}.`,
    nameDifferent: (onDoc: string, driver: string) => `The name on the document (${onDoc}) does not match ${driver}.`,
    namePartly: (onDoc: string, driver: string) => `Only part of the name matches: ${onDoc} on the document, ${driver} on file.`,
    expired: (date: string) => `This document expired on ${date}.`,
    otherPartner: (printed: string, chosen: string) => `The badge says ${printed}, not ${chosen}.`,
    photoProblem: (what: string) => `Photo: ${what}`,
    /** Reasons prefilled from the checks; only sent when the document is sent back. */
    reasonWrongKind: (sent: string) => `This is not your ${sent}. Please send a photo of your ${sent}.`,
    reasonName: "The name on this document is not yours.",
    reasonExpired: "This document has expired. Please send the new one.",
    reasonPhoto: "The photo is not clear enough. Please take a new photo.",
    reasonSuggested: "Suggested from the checks above. It is only sent if you send the document back.",
    savedWarning: (msg: string) => `On file, but: ${msg}`,
  },
  /** Read with AI: a document already on file, read again from its files. */
  onFile: {
    action: "Read with AI",
    title: (doc: string, driver: string) => `${doc} of ${driver}`,
    intro: "The file on record is read with AI (OpenAI) to fill in the fields. Nothing changes until you save.",
    filesFailed: "The files could not be opened.",
    openPdf: (n: number) => `Open PDF ${n}`,
    /** Under a field the read changed: "On file: 2 May 2029". */
    onFileWas: (value: string) => `On file: ${value}`,
    empty: "empty",
    save: "Save",
    saved: (doc: string, driver: string) => `${doc} of ${driver} updated`,
  },
  errors: {
    invalid: "Invalid documents.",
    sendFailed: "Could not send the request. Try again.",
    notFound: "Document not found.",
    loadFailed: (msg: string) => `Could not load documents: ${msg}`,
  },
};

export default en;
