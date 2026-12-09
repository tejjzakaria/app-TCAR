/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { num } from "@/lib/dates";
import { count, plural } from "@/lib/i18n/count";

/** A stored document type inside a sentence: "driving licence", but "VOG certificate" keeps its capitals. */
const noun = (type: string) => (/^[A-Z]{2,}/.test(type) ? type : type.charAt(0).toLowerCase() + type.slice(1));

/** English: The Upload documents dialog. Dutch is in ../nl/upload.ts with the same keys. */
const en = {
  /** Uploading scans; also used by the New driver dialog and its server action. */
  files: {
    notPhotoOrPdf: (name: string) => `${name} is not a photo or PDF. Use JPG, PNG or PDF.`,
    tooBig: (name: string) => `${name} is larger than 10 MB.`,
    cannotOpen: (name: string) => `${name} could not be opened in this browser. Save it as JPG or PDF and try again.`,
    notAllowed: "You are not allowed to upload driver documents.",
    failed: "The upload failed. Try again.",
    offline: "Could not reach the server. Try again.",
    invalid: "Invalid upload.",
    notFound: "An uploaded file could not be found. Upload it again.",
    unreadable: "The documents could not be read. Try again.",
    chooseFiles: "Choose files",
  },

  title: "Upload documents",
  intro:
    "Scans of one or several drivers, or a traffic fine. Each document is matched to its driver, each fine to whoever had the van; you confirm before anything is saved.",
  summary: (found: number, matched: number, saved: number) =>
    `${count(found, "document", "documents")} found · ${num(matched)} matched to a driver · ${num(saved)} saved`,
  firstOnly: (max: number) => `Only the first ${max} files are read. Upload the rest afterwards.`,
  uploadingOf: (i: number, n: number) => `Uploading ${i} of ${n}…`,
  reading: (n: number) => `Reading ${count(n, "file", "files")} and looking up the drivers…`,
  takesAMinute: "Many files can take a minute.",
  drop: "Drop the scans here",
  accepted: (max: number) =>
    `Driving licences, ID cards, passports, residence permits, BSN letters, VOG, KIWA, NIWO and ADR certificates, partner badges, and traffic or parking fines (CJIB, municipality). Photos or PDFs, of one or several drivers; front and back may be separate files. Up to ${max} files, 10 MB each.`,
  notSavedSuffix: "Files that are not a driver document are not saved.",
  unused: (n: number, names: string) =>
    `${count(n, "file was", "files were")} not recognised as a driver document (${names}). ${plural(n, "It is", "They are")} not saved.`,
  confirmClose: (n: number) => `${count(n, "document is", "documents are")} not confirmed. Close anyway? Their uploads are thrown away.`,
  keepChecking: "Keep checking",
  allHandled: "All documents are handled.",
  toCheck: (open: number, ready: number) => `${num(open)} to check · ${num(ready)} ready to confirm`,
  uploadMore: "Upload more",
  confirmAll: (n: number) => `Confirm all ready (${num(n)})`,

  /** One document card. */
  card: {
    unknownDoc: "Unknown document",
    /** A partner badge is named after its partner: "FedEx badge". */
    badge: (partner: string) => `${partner} badge`,
    savedTo: (name: string) => `Saved to ${name}`,
    addedWithNew: (name: string) => `Added with the new driver ${name}`,
    skipped: "Skipped: not saved",
    markedMissing: "marked missing",
    expiredOn: (date: string) => `expired ${date}`,
    validUntil: (date: string) => `valid until ${date}`,
    onFile: "on file",
    aria: (n: number, title: string) => `Document ${n}: ${title}`,
    nameOn: (name: string) => `Name on it: ${name}`,
    noName: "No name read",
    born: (date: string) => `born ${date}`,
    files: (n: number) => count(n, "file", "files"),
    document: "DOCUMENT",
    driver: "DRIVER",
    type: "Type",
    docType: "Document type",
    chooseType: "Choose the type…",
    partner: "Partner",
    choose: "Choose…",
    number: "Number",
    numberHint: "Only the last 4 characters are saved.",
    issuedOn: "Issued on",
    validUntilLabel: "Valid until",
    beforeIssue: "Before the issue date.",
    loadingFile: "Looking at what this driver has on file…",
    nameMismatch: (onDoc: string, driver: string) =>
      `The name on the document (${onDoc}) does not match ${driver}. Check it is the right driver.`,
    hasBadge: (driver: string) => `${driver} already has this badge`,
    hasId: (driver: string) => `${driver} already has an ID document`,
    hasDoc: (driver: string, type: string) => `${driver} already has a ${noun(type)}`,
    whatToDo: "What to do with the document on file",
    replace: "Replace it",
    keepOld: "Keep the old one",
    alsoUpdate: "Also update on the profile",
    becomes: " becomes ",
    skip: "Skip",
    doneKeepOld: "Done, keep the old one",
    confirm: "Confirm",
  },

  /** Why Confirm is not available yet. */
  missing: {
    type: "Choose the document type.",
    partner: "Choose the partner.",
    driver: "Choose the driver.",
    loading: "Loading the driver…",
    replace: "Choose whether to replace the document on file.",
    dates: "Check the dates.",
  },

  /** Updates to the profile a document can make. */
  changes: {
    licences: "Licence categories",
    automaticOnly: "Automatic only (code 78)",
    idDocument: "ID document on file",
    until: (date: string) => `until ${date}`,
    workPermit: "Work permit",
    nationality: "Nationality",
    dateOfBirth: "Date of birth",
    dobMismatch: (onDoc: string, onFile: string) =>
      `The date of birth on the document (${onDoc}) is not the one on file (${onFile}). Check this is the right driver.`,
    bsnDiffers: "The BSN on the document is not the one on file. It is only replaced when you tick it.",
  },

  /** A traffic or parking fine found in the upload. */
  fine: {
    title: "Traffic fine",
    savedTo: (name: string) => `Recorded as a fine on ${name}`,
    skipped: "Skipped: not recorded",
    aria: (n: number) => `Document ${n}: traffic fine`,
    number: (ref: string) => `no. ${ref}`,
    fine: "FINE",
    plate: "Plate",
    date: "Date",
    time: "Time",
    timeFormat: "Use HH:MM.",
    amount: "Amount (€)",
    amountFormat: "Not an amount.",
    /** Under the fine's fields, e.g. "€120.00 fine + €35.00 admin fee (excl. VAT) = €155.00 for the driver". */
    withFee: (fine: string, fee: string, total: string) => `${fine} fine + ${fee} admin fee (excl. VAT) = ${total} for the driver`,
    dueOn: "Pay by",
    reference: "Fine number",
    description: "Offence",
    location: "Location",
    vanAndDriver: "VAN AND DRIVER",
    inFleetAs: (label: string) => `In Fleet · ${label}`,
    inFleet: "In Fleet",
    noVehicle: (plate: string) => `No van with plate ${plate} in Fleet. Check the plate, or pick the driver by hand.`,
    noPlate: "No plate read from the fine. Type it in, or pick the driver by hand.",
    looking: "Looking up who had the van…",
    nobodyOnDay: (plate: string, day: string) =>
      `Nobody is recorded with ${plate} on ${day}: no van check, plan, van assignment or fill-up. Pick the driver by hand.`,
    noDate: "No date read from the fine. Fill it in to find who had the van.",
    several: (n: number) => `${num(n)} drivers had this van that day. Check who drove it at the time of the fine.`,
    pickByHand: "No driver matched. Search the driver by name.",
    notAllowed: "You are not allowed to record fines (Deductions). Someone from Finance can.",
    confirm: "Record fine",
  },

  /** Why Record fine is not available yet. */
  fineMissing: {
    notAllowed: "You are not allowed to record fines.",
    driver: "Choose the driver.",
    date: "Fill in the date.",
    time: "Use HH:MM for the time.",
    amount: "Fill in the amount.",
    looking: "Looking up the driver…",
  },

  picker: {
    matched: "Matched",
    check: "Check",
    byHand: "Chosen by hand",
    change: "Change",
    search: "Search the driver",
    searchPlaceholder: "Search the driver by name…",
    possible: "POSSIBLE MATCHES",
    drivers: "Drivers",
    noneByName: "No driver with that name.",
    noMatch: "No driver in the portal matches the name on the document.",
    addNew: "Add as new driver",
  },

  /** Messages from the server actions. */
  server: {
    notAllowed: "You are not allowed to upload documents.",
    reasons: {
      sameName: "same name",
      sameLastOneFirst: "same last name, one first name",
      sameLast: "same last name",
      namePartly: "name partly the same",
      sameDob: "same date of birth",
      differentDob: "different date of birth",
      sameNumber: (type: string, end: string) => `same ${noun(type)} number (ends in ${end})`,
    },
    chooseDriver: "Choose the driver.",
    chooseType: "Choose the document type.",
    bsn: "The BSN does not pass the check.",
    checkDocument: "Check the document.",
    expiresBeforeIssued: "The document expires before it was issued.",
    choosePartner: "Choose the partner of the badge.",
    couldNotCheck: (msg: string) => `Could not check the driver's documents: ${msg}`,
    alreadyHasReplace: (type: string) => `This driver already has a ${noun(type)}. Choose to replace it or skip this document.`,
    alreadyHas: (type: string) => `This driver already has a ${noun(type)}.`,
    couldNotSave: (msg: string) => `Could not save the document: ${msg}`,
    licenceNotUpdated: (msg: string) => `The licence categories were not updated: ${msg}`,
    privateNotAllowed: "Private details were not updated: you are not allowed to edit them.",
    privateNotUpdated: (msg: string) => `The private details were not updated: ${msg}`,
    encryptFailed: "The ID number or BSN could not be encrypted, so the private details were not updated. Check PII_ENCRYPTION_KEY.",
    /** Why a driver is suggested for a fine. */
    fineReasons: {
      vanCheck: "checked this van in the driver app that day",
      planned: "planned on this van that day",
      plannedRoute: (route: string) => `planned on this van that day (route ${route})`,
      assigned: "had this van then (van history)",
      filledUp: "filled up this van that day",
      thatMonth: "had this van that month (monthly statement)",
      onShiftAt: (time: string) => `on shift at ${time}`,
    },
    fineDate: "Fill in the date of the fine.",
    fineTime: "Use HH:MM for the time of the fine.",
    fineAmount: "Fill in the amount of the fine.",
    finesNotAllowed: "You are not allowed to record fines.",
    checkFine: "Check the fine.",
    fineExists: (ref: string, who: string) => `Fine ${ref} is already recorded${who ? ` on ${who}` : ""}.`,
    fineFileNotKept: (msg: string) => `The fine is recorded, but its PDF could not be kept: ${msg}`,
    fineFileNotLinked: "The fine is recorded without its PDF and time: the database is not updated for that yet.",
    couldNotSaveFine: (msg: string) => `Could not record the fine: ${msg}`,
  },
};

export default en;
