/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { capFirst, num } from "@/lib/dates";
import { count, plural } from "@/lib/i18n/count";

/** English: Invoicing and partner statements. Dutch is in ../nl/invoicing.ts with the same keys. */
const en = {
  // Built on the server (data.ts)
  notSent: "Not sent",
  paid: "Paid",
  /** "Paid 3 Dec" */
  paidOn: (date: string) => `Paid ${date}`,
  /** "Overdue · FedEx, GLS, up to 12 days late" */
  overdueLabel: (names: string, upTo: boolean, days: number) =>
    `Overdue · ${names}, ${upTo ? "up to " : ""}${count(days, "day", "days")} late`,
  nothingOverdue: "Nothing overdue",
  /** "FedEx: € 12.000 billed in November" */
  barTip: (name: string, amount: string, month: string) => `${name}: ${amount} billed in ${month}`,
  couldNotLoadInvoices: (msg: string) => `Could not load invoices: ${msg}`,
  couldNotLoadStatements: (msg: string) => `Could not load partner statements: ${msg}`,
  couldNotLoadDrivers: (msg: string) => `Could not load drivers: ${msg}`,
  couldNotLoadStatement: (msg: string) => `Could not load the statement: ${msg}`,

  // Server actions (actions.ts)
  actions: {
    invalidUpload: "Invalid upload.",
    fileNotFound: "The uploaded file could not be found. Upload it again.",
    unreadable: "The document could not be read. Try again.",
    notSaved: "The statement was read but could not be saved. Try again.",
    invalidStatement: "Invalid statement.",
    nothingToSave: "Nothing to save.",
    invalidRoute: "Invalid route.",
    invalidDriver: "Invalid driver.",
    payPositive: "A share must be a positive amount.",
    notAllowedPay: 'Setting driver shares needs Invoicing "Edit".',
    negativePay: "A route's driver pay can't come out below zero. Check the shares on lines with a negative quantity.",
    couldNotSavePay: "Could not save driver pay. Try again.",
    couldNotDelete: "Could not delete the statement. Try again.",
    notFound: "Statement not found.",
  },

  // Issued invoices (view.tsx)
  sectionsLabel: "Invoicing sections",
  issuedInvoices: "Issued invoices",
  partnerStatements: "Partner statements",
  overdue: "Overdue",
  outstanding: "Outstanding",
  billedIn: (month: string) => `Billed in ${month}`,
  nothingBilled: "Nothing billed yet",
  statusLabel: "Invoice status",
  searchInvoices: "Search invoices",
  searchInvoicesPlaceholder: "Number, partner, period…",
  partner: "Partner",
  allPartners: "All partners",
  downloadAll: "Download all as PDF",
  colInvoice: "Invoice",
  colPeriod: "Period",
  colAmount: "Amount",
  colDue: "Due",
  colStatus: "Status",
  noInvoicesMatch: (q: string) => `No invoices match "${q}"`,
  noInvoicesYet: "No invoices yet",
  /** "No sent invoices for FedEx": status is the status label, null for all. */
  noInvoicesFiltered: (status: string | null, partner: string | null) =>
    `No ${status ? `${status.toLowerCase()} ` : ""}invoices${partner ? ` for ${partner}` : ""}`,
  clearSearchFilters: "Clear search and filters",
  showAllInvoices: "Show all invoices",
  tryAnotherInvoice: "Try another number or partner, or clear the filters.",
  invoicesShowUp: "Invoices you send to partners show up here.",
  noInvoiceWithStatus: "No invoice has this status right now.",
  invoicesNoun: { one: "invoice", many: "invoices" },
  billedPerPartner: "Billed per partner",
  noInvoicesIssued: "No invoices issued yet",
  /** Bold start of the note under the bars: "Week 49 invoices" */
  weekInvoices: (week: number) => `Week ${week} invoices`,
  /** The rest of that sentence. */
  weekInvoicesRest: (range: string) => `can be created once hours for ${range} are approved on the Hours page.`,

  // Partner statements (statements.tsx)
  statements: {
    /** The default for what a partner groups its lines by. */
    defaultGroup: "Route",
    /** Plural of that group word (a word from the document, lowercase): "route" → "routes". */
    unitPlural: (w: string) => (/[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : /(s|x|ch|sh)$/.test(w) ? `${w}es` : `${w}s`),

    // Upload
    onlyPdf: "Only PDF files can be imported.",
    tooLarge: "The PDF is larger than 20 MB.",
    uploadFailed: "The upload failed. Check your connection and try again.",
    connectionLost: "The connection was lost. Try again.",
    imported: "Statement imported. Add the driver pay per route.",
    importTitle: "Import a partner statement",
    importIntro: "Upload an invoice from DPD, GLS, FedEx or another partner. Every route and service line is read into a table.",
    chooseLabel: "Choose a PDF to import",
    uploading: (name: string) => `Uploading ${name}…`,
    storing: "Storing the PDF securely.",
    reading: (name: string, secs: number) => `Reading ${name}… ${secs}s`,
    readingNote: "Reading every route and line. This usually takes under a minute.",
    dropOr: "Drop a PDF here or",
    chooseFile: "choose a file",
    dropHint: "PDF, up to 20 MB. The file is kept with the statement.",

    // History
    openStatement: "Open statement",
    importedTitle: "Imported statements",
    statementCount: (n: number) => count(n, "statement", "statements"),
    searchStatements: "Search statements",
    searchStatementsPlaceholder: "Invoice, partner, period…",
    colTotalExcl: "Total excl. VAT",
    colDriverPay: "Driver pay",
    colMargin: "Margin",
    colImported: "Imported",
    noneImported: "No statements imported yet",
    noneImportedText: "Upload a partner invoice above. Every route and service line is read into a table you can fill in driver pay on.",
    noStatementsMatch: (q: string) => `No statements match "${q}"`,
    noStatementsForPartner: "No statements for this partner",
    tryAnotherStatement: "Try another invoice number or period, or clear the filters.",
    openLabel: (partner: string, number: string) => `Open ${partner} statement ${number}`,
    /** "4/12 routes" */
    routesAssigned: (assigned: number, total: number) => `${assigned}/${total} ${plural(total, "route", "routes")}`,
    statementsNoun: { one: "statement", many: "statements" },

    // Review
    paySaved: (n: number) => `Saved ${count(n, "change", "changes")}. Driver pay is worked out again.`,
    deleted: "Statement deleted.",
    pdfFailed: "The PDF could not be opened.",
    billedExcl: "Billed excl. VAT",
    linesMatchTitle: "The lines add up to the printed total",
    linesMatch: "✓ Lines match total",
    linesAddUpTo: (amount: string) => `Lines add up to ${amount}`,
    linesDiffer: (amount: string) => `! Lines differ by ${amount}`,
    driverPay: "Driver pay",
    margin: "Margin",
    fillInPay: "Set the shares",
    backLabel: "Back to all statements",
    allStatements: "← All statements",
    noNumber: "No number",
    printedAs: (name: string) => `Printed as "${name}"`,
    unknownPartner: "Unknown partner",
    /** "1 Nov – 30 Nov 2026 · dated 2 Dec 2026 · imported 3 Dec 2026" */
    meta: (period: string, date: string | null, imported: string) => `${period}${date ? ` · dated ${date}` : ""} · imported ${imported}`,
    viewPdf: "View PDF",
    checkBeforePaying: "Check before paying out.",
    /** "Routes R12, R14: the lines don't add up to the printed subtotal." unit/units are lowercase. */
    subtotalIssues: (n: number, unit: string, units: string, codes: string) =>
      `${capFirst(n === 1 ? unit : units)} ${codes}: the lines don't add up to the printed subtotal.`,
    vatMismatch: "The VAT amount and totals on the document don't add up.",
    readerNote: (note: string) => `Note from the reader: ${note}`,
    unitsAndPay: (units: string) => `${capFirst(units)} and driver pay`,
    /** "12 routes · open one to see its service lines" */
    unitsSub: (n: number, unit: string, units: string) => `${num(n)} ${plural(n, unit, units)} · open one to see its service lines`,
    searchUnits: (units: string) => `Search ${units}`,
    unitsPlaceholder: (unit: string) => `${capFirst(unit)}, driver, service…`,
    show: "Show",
    allUnits: (units: string) => `All ${units}`,
    noDriverYet: "No driver yet",
    driverSet: "Driver set",
    notSavedYet: "Not saved yet",
    subtotalDiffers: "Subtotal differs",
    collapseAll: "Collapse all",
    expandAll: "Expand all",
    colDetails: "Details",
    colServices: "Services",
    colBilled: "Billed",
    colDriver: "Driver",
    noUnitsMatch: (units: string, q: string) => `No ${units} match "${q}"`,
    noUnitsWithFilter: (units: string) => `No ${units} with this filter`,
    tryAnotherUnit: (unit: string, units: string) => `Try another ${unit}, driver or service, or show all ${units}.`,
    toggleLines: (open: boolean, unit: string, code: string) => `${open ? "Hide" : "Show"} lines of ${unit} ${code}`,
    lineCount: (n: number) => count(n, "line", "lines"),
    stops: (n: string) => `${n} stops`,
    printedSubtotal: (amount: string) => `Printed subtotal ${amount}`,
    subtotalMismatch: "Subtotal mismatch",
    driverFor: (unit: string, code: string) => `Driver for ${unit} ${code}`,
    chooseDriver: "Choose driver…",
    noDriver: "No driver",
    partnerDrivers: (partner: string) => `${partner} drivers`,
    otherDrivers: "Other drivers",
    drivers: "Drivers",
    payFor: (unit: string, code: string) => `Driver pay for ${unit} ${code}, from the shares`,
    total: "Total",
    assigned: (done: number, total: number) => `${done}/${total} assigned`,
    /** "VAT 21% · total incl. VAT" */
    vatLine: (rate: string | null) => `VAT${rate ? ` ${rate}%` : ""} · total incl. VAT`,
    unsavedLabel: "Unsaved changes",
    unsaved: (n: number) => count(n, "unsaved change", "unsaved changes"),
    fixAmounts: "fix the highlighted amounts",
    discard: "Discard",
    savePay: "Save driver pay",
    confirmDelete: (partner: string, number: string | null) => `Delete ${partner} statement${number ? ` ${number}` : ""}?`,
    deleteStatement: "Delete statement",
    deleteBody: "The PDF, every route and line, and the driver shares set on it are removed. This cannot be undone.",

    // Driver share per kind of line
    sharesTitle: "Driver share per unit",
    sharesSub:
      "The standard share the driver gets for each unit the partner pays for. A route that pays differently gets its own rate: open it in the table below.",
    sharesFromLast: (partner: string) => `Filled in from the last ${partner} statement. Check them, then save.`,
    sharesReadOnly: 'You can see the shares; changing them needs Invoicing "Edit".',
    sharesDone: (done: number, total: number) => `${done}/${total} services`,
    colQtyTotal: "Quantity",
    colDriverGets: "Driver gets",
    perUnit: "per unit",
    perLine: "per line",
    shareFor: (service: string, price: string | null) => `Driver share for ${service}${price ? ` at ${price}` : ""}`,
    noShare: "No share",
    sharesProgress: (done: number, total: number) => `${done} of ${total} set`,
    noShareYet: "No share set yet",
    badShare: "Enter an amount like 1,20, or leave it empty",
    toDriver: "Driver",
    routeRatesTitle: (unit: string) => `Driver rates on this ${unit}`,
    routeRatesSub: (unit: string) =>
      `Empty uses the standard share. Give this ${unit} its own rate when it pays the driver more or less, for example a hard ${unit}.`,
    standardRate: (v: string) => `Standard ${v}`,
    standard: "Standard share",
    ownRate: "Own rate",
    ownRatesTitle: (n: number) => (n === 1 ? "1 service on its own rate" : `${n} services on their own rate`),
    ownRoutes: (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many} on their own rate`,
    ownRateFor: (service: string, unit: string, code: string) => `Own rate for ${service} on ${unit} ${code}`,
    useStandard: "Use standard",
    filterOwnRate: "Own rate set",

    // Lines of one route
    colDate: "Date",
    colService: "Service",
    colQty: "Qty",
    colUnitPrice: "Unit price",
    colAmount: "Amount",
    colRemark: "Remark",
    colDriverShare: "Driver",
    unitTotal: (unit: string) => `${capFirst(unit)} total`,
    printed: (amount: string) => `printed ${amount}`,
    matchesPrinted: "✓ matches printed subtotal",
  },
};

export default en;
