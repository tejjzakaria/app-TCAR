/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */


/** English: The Documents page. Dutch is in ../nl/documents.ts with the same keys. */
const en = {
  /** A partner badge named after its partner: "FedEx badge". */
  badge: (partner: string) => `${partner} badge`,
  /** Document types as shown (stored values stay English). */
  typeNames: {
    "ID card": "ID card",
    Passport: "Passport",
    "Driving licence": "Driving licence",
    "Residence permit": "Residence permit",
    "VOG certificate": "VOG certificate",
    "BSN registration": "BSN registration",
    "KIWA statement": "KIWA statement",
    "NIWO certificate": "NIWO certificate",
    "Dangerous goods training": "Dangerous goods training",
    "Partner badge": "Partner badge",
    Selfie: "Selfie",
  } as Record<string, string>,
  allTypes: "All types",
  type: "Type",
  sent: {
    heading: "Sent by drivers",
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
    noneWaitingText: "Documents drivers photograph in the app show up here.",
    statusWaiting: "Waiting",
    search: "Search by driver",
    searchPlaceholder: "Driver name…",
    /** The Reviewed tab's filter: accepted or sent back. */
    outcome: "Outcome",
    outcomeAll: "All outcomes",
    noMatch: "No documents match",
    noMatchText: "Try another driver name, or clear the search and filters.",
    clear: "Clear search and filters",
    noAccess: "Reviewing needs edit access",
    noAccessText: "Documents sent by drivers can be reviewed by team members who may edit Documents.",
    /** Pagination: "Showing 1–25 of 80 documents". */
    pager: { one: "document", many: "documents" },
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
};

export default en;
