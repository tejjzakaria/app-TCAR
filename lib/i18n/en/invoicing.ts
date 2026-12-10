/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { capFirst, num } from "@/lib/dates";
import { count, plural } from "@/lib/i18n/count";
import type { ReaderKey } from "@/lib/statements/readers";

/** English: Invoicing and partner statements. Dutch is in ../nl/invoicing.ts with the same keys. */
const en = {
  // Built on the server (data.ts)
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
    notAllowedDrivers: 'Setting drivers needs Invoicing "Edit".',
    couldNotSaveDrivers: "Could not save the drivers. Try again.",
    couldNotDelete: "Could not delete the statement. Try again.",
    notFound: "Statement not found.",
    unknownPartner: "Choose the partner this statement is from.",
    unknownDaily: (partner: string) => `The daily report could not be read. Upload the Excel export ${partner} sends with the invoice.`,
    unknownExport:
      "This spreadsheet is not an export we can read. For now that is FedEx's package export or its Stop Activity Report (Excel).",
    /** FedEx: one of several files dropped together. */
    unknownFile: (name: string) =>
      `"${name}" is not a FedEx package export, Stop Activity Report or FedEx workbook with a Pivot Merge sheet.`,
    noPivotDrivers: (name: string) => `The Pivot Merge sheet in "${name}" has no Stop Date, Route and Naam columns to read drivers from.`,
    twoWorkbooks: "Add only one FedEx workbook with a Pivot Merge sheet.",
    workbookOnly: "The workbook only says who drove. Add the package export and the Stop Activity Reports with it.",
    noStopsInPeriod: "These files have no stops on any day.",
  },

  partner: "Partner",
  allPartners: "All partners",
  colInvoice: "Invoice",
  colPeriod: "Period",

  // Partner statements (statements.tsx)
  statements: {
    /** The default for what a partner groups its lines by. */
    defaultGroup: "Route",
    /** Plural of that group word (a word from the document, lowercase): "route" → "routes". */
    unitPlural: (w: string) => (/[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : /(s|x|ch|sh)$/.test(w) ? `${w}es` : `${w}s`),

    // Upload
    onlyPdf: "Only PDF files and Excel exports (.xlsx) can be imported.",
    tooLarge: "The file is larger than 20 MB.",
    uploadFailed: "The upload failed. Check your connection and try again.",
    connectionLost: "The connection was lost. Try again.",
    imported: "Statement imported. Set who drove each route.",
    importTitle: "Import a partner statement",
    importIntro:
      "Upload an invoice from DPD, GLS, FedEx or another partner, or FedEx's package export and Stop Activity Reports (Excel). Every route and service line is read into a table.",
    chooseLabel: "Choose a PDF or Excel file to import",
    uploading: (name: string) => `Uploading ${name}…`,
    storing: "Storing the PDF securely.",
    reading: (name: string, secs: number) => `Reading ${name}… ${secs}s`,
    readingNote: "Reading every route and line. This usually takes under a minute.",
    readingExport: "Counting stops per route and day.",
    dropOr: "Drop a PDF or Excel file here or",
    dropFilesOr: "Drop the Excel files here or",
    chooseFiles: "choose files",
    chooseFile: "choose a file",
    dropHint: "PDF or .xlsx, up to 20 MB. The file is kept with the statement.",

    // Upload: choose the partner first
    choosePartner: "Which partner is this statement from?",
    choosePartnerHint: "Choose the partner first: each partner's invoice is read its own way.",
    ownReader: "Own reader",
    generalReader: "General reader",
    otherPartner: "Other partner",
    otherPartnerHint: "Any other invoice or FedEx's package export",
    changePartner: "Change partner",
    readerHelp: {
      dpd: "Add the invoice PDF and the daily Excel report DPD sends with it. Drivers are matched from the report's Tour and Driver columns, and shared routes are split by the work each driver did. You can change everything afterwards.",
      fedex:
        "Drop the files for one calendar month together: FedEx's package export(s) and the Stop Activity Reports (one per day). The statement covers the month most days fall in, so each driver's total is the whole month; days outside it are left out. Routes in the Stop Activity Reports are counted by FedEx's own stops, pickups included; the other routes by the package export. FedEx's export covers 4 weeks, so add the previous one too to complete the month. Add your FedEx workbook (the one with the Pivot Merge sheet) and every day gets the driver named there.",
    } as Record<ReaderKey, string>,
    invoiceFile: "Invoice",
    invoiceHint: "The PDF invoice",
    dailyFile: "Daily report",
    dailyHint: "The Excel with every day per tour",
    optional: "optional",
    onlyPdfHere: "Only a PDF file can go here.",
    onlyXlsxHere: "Only an Excel file (.xlsx) can go here.",
    readStatement: "Read statement",
    noDailyNote: "Without the daily report, drivers come from Planning or last month's statement.",
    readHint: "Reading takes about a minute. You can check every match afterwards.",
    readingMatching: "Reading every route and line, then matching drivers from the daily report.",
    removeFile: (name: string) => `Remove ${name}`,
    // FedEx: several Excel files at once
    fedexFiles: "FedEx files",
    fedexFilesHint: "Package export, Stop Activity Reports and the workbook with Pivot Merge (.xlsx), several at once",
    filesChosen: (n: number) => count(n, "file", "files"),
    addFiles: "Add more",
    clearFiles: "Remove all",
    readFiles: (n: number) => `Read ${count(n, "file", "files")}`,

    // History
    openStatement: "Open statement",
    importedTitle: "Imported statements",
    statementCount: (n: number) => count(n, "statement", "statements"),
    searchStatements: "Search statements",
    searchStatementsPlaceholder: "Invoice, partner, period…",
    colTotalExcl: "Total excl. VAT",
    colImported: "Imported",
    noneImported: "No statements imported yet",
    noneImportedText: "Upload a partner invoice above. Every route and service line is read into a table.",
    noStatementsMatch: (q: string) => `No statements match "${q}"`,
    noStatementsForPartner: "No statements for this partner",
    tryAnotherStatement: "Try another invoice number or period, or clear the filters.",
    openLabel: (partner: string, number: string) => `Open ${partner} statement ${number}`,
    /** "4/12 routes" */
    routesAssigned: (assigned: number, total: number) => `${assigned}/${total} ${plural(total, "route", "routes")}`,
    colDrivers: "Drivers",
    driversSaved: (n: number) => `Saved ${count(n, "driver", "drivers")}.`,
    totalIncl: "Total incl. VAT",
    vatAddsUp: "✓ VAT adds up",
    vatDiffers: "! VAT doesn't add up",
    unitsWithDriver: (units: string) => `${capFirst(units)} with a driver`,
    allSet: "✓ All set",
    toSet: (n: number) => `${n} to set`,
    checkThis: "Check this.",
    payFromRates:
      "Set who drove each route: their pay is a cut of each line on the route: quantity × the driver's rate for that line, or the partner's standard rate when the driver has none. Deductions (van rent, fuel, fines…) come off once per driver, on their first route. Open View details to check a driver's work and pay.",
    unitsAndDrivers: (units: string) => `${capFirst(units)} and drivers`,
    saveDrivers: "Save drivers",
    colDriverPay: "To pay excl. VAT",
    colActions: "Actions",
    driverPayTile: "To pay drivers, after deductions",
    colMargin: "Margin",
    marginTile: "Margin, before deductions",
    marginOfBilled: (pct: string) => `${pct} of billed`,
    marginTitle:
      "What the partner pays minus what the drivers earn, before deductions (van rent, fuel, fines…). Only routes with a driver and rates count.",
    payByTitle: "Each driver's part of this route, before deductions, and their share of its driver pay.",
    payLessOff: (pay: string, off: string) => `${pay} − ${off}`,
    offTitle:
      "Driver pay minus deductions (van rent, fuel, fines…). They come off once per driver, on their first route on this statement.",
    checkedOf: (n: number, of: number) => `${n}/${of} checked`,
    noRates: "No rates",
    noRatesTitle: "No line on this route has a rate for this driver. Add them in View details, or set standard rates on the Partners page.",
    checkedShort: "✓ Checked",
    viewDetails: "View details",
    viewDetailsFor: (name: string, code: string) => `View details of ${name} on ${code}`,
    viewDetailsOf: (unit: string, code: string) => `View details of a driver on ${unit} ${code}`,
    downloadExcel: "Download Excel",
    // Excel exports: stops instead of amounts
    payableStops: "Payable stops",
    nonPayableStops: "Non-payable stops",
    ofStops: (n: string) => `of ${n} stops`,
    notDelivered: "Nothing delivered",
    nonPayableRule: "Not paid: stops where every package was scanned DEX08, DEX03 or DEX01.",
    /** A route counted from FedEx's Stop Activity Report. */
    nonPayableRuleStops:
      "Counted from FedEx's Stop Activity Report: a stop is one FedEx Stop ID, pickups included. Not paid: stops FedEx marks as not payable.",
    pickups: (n: string) => `${n} pickups`,
    exportSummary: (days: number, stops: string, nonPayable: string) =>
      `${count(days, "day", "days")} · ${stops} stops · ${nonPayable} not payable`,
    scanCodes: "Scan codes:",
    // Drivers per day
    daysByOthers: (n: number, of: number) => `${n} of ${of} days by someone else`,
    daysIntro: "Who drove each day. A day follows the route's driver unless you pick someone else.",
    allDaysRouteDriver: "All days: route's driver",
    sameAsRoute: (name: string) => `Route's driver (${name})`,
    sameAsRouteNone: "Route's driver (not set yet)",
    payableTotal: (n: string) => `${n} payable stops`,
    dayDriverFor: (code: string, day: string) => `Driver of ${code} on ${day}`,
    colDay: "Day",
    colPackages: "Packages",
    colStops: "Stops",
    colPayable: "Payable",
    colNonPayable: "Not payable",
    colLines: "Lines",
    statementsNoun: { one: "statement", many: "statements" },

    // Review
    deleted: "Statement deleted.",
    pdfFailed: "The PDF could not be opened.",
    billedExcl: "Billed excl. VAT",
    linesMatchTitle: "The lines add up to the printed total",
    linesMatch: "✓ Lines match total",
    linesAddUpTo: (amount: string) => `Lines add up to ${amount}`,
    linesDiffer: (amount: string) => `! Lines differ by ${amount}`,
    backLabel: "Back to all statements",
    allStatements: "← All statements",
    noNumber: "No number",
    printedAs: (name: string) => `Printed as "${name}"`,
    unknownPartner: "Unknown partner",
    /** "1 Nov – 30 Nov 2026 · dated 2 Dec 2026 · imported 3 Dec 2026" */
    meta: (period: string, date: string | null, imported: string) => `${period}${date ? ` · dated ${date}` : ""} · imported ${imported}`,
    viewPdf: "View PDF",
    /** "Routes R12, R14: the lines don't add up to the printed subtotal." unit/units are lowercase. */
    subtotalIssues: (n: number, unit: string, units: string, codes: string) =>
      `${capFirst(n === 1 ? unit : units)} ${codes}: the lines don't add up to the printed subtotal.`,
    vatMismatch: "The VAT amount and totals on the document don't add up.",
    readerNote: (note: string) => `Note from the reader: ${note}`,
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
    total: "Total",
    assigned: (done: number, total: number) => `${done}/${total} assigned`,
    /** "VAT 21% · total incl. VAT" */
    vatLine: (rate: string | null) => `VAT${rate ? ` ${rate}%` : ""} · total incl. VAT`,
    unsavedLabel: "Unsaved changes",
    unsaved: (n: number) => count(n, "unsaved change", "unsaved changes"),
    discard: "Discard",
    confirmDelete: (partner: string, number: string | null) => `Delete ${partner} statement${number ? ` ${number}` : ""}?`,
    deleteStatement: "Delete statement",
    deleteBody: "The PDF and every route and line are removed. This cannot be undone.",

    // Drivers from the daily report
    inReport: (name: string) => `In report: ${name}`,
    personDays: (days: number, saturdays: number) =>
      `${count(days, "day", "days")}${saturdays ? ` (${count(saturdays, "Saturday", "Saturdays")})` : ""}`,
    notInDrivers: "Not in Drivers",
    notInDriversTitle: "No driver in the app has this name or phone number. Pick one, or add the driver first.",
    checkName: "Check name",
    similarTitle: "Matched on a similar name. Check that it's the right driver.",
    driverForName: (name: string, unit: string, code: string) =>
      unit ? `Driver for "${name}" on ${unit} ${code}` : `Driver for "${name}" (${code})`,
    fromPlanning: "From Planning",
    fromPrevious: "From last month",
    dailyReport: "Daily report",
    payFromReport:
      "Drivers come from the daily report: a shared route is split by the work each driver did (stops lines by stops, parcels by parcels, pickups by pickups; the Saturday surcharge goes to whoever drove the Saturdays). Each share is paid at the driver's own rate, or the partner's standard rate. Deductions (van rent, fuel, fines…) come off once per driver, on their first route. Change any driver in the table, and open View details to check their work and pay.",

    // Suggestions after reading
    checkMatches: "Check the driver matches",
    toCheck: (n: number) => `${n} to check`,
    checkMatchesSub: (period: string) =>
      `Names from the daily report for ${period} that need a look. A choice is remembered for the next statements.`,
    checkMatchesSubNoPeriod: "Names from the daily report that need a look. A choice is remembered for the next statements.",
    // FedEx: drivers per day from the workbook's Pivot Merge
    fedexCheckSub: (file: string, period: string | null) =>
      `Drivers per day from Pivot Merge in ${file}${period ? ` (${period})` : ""}. Set the open days in the route's day table below.`,
    fedexNotFound: (name: string, days: number, routes: string) =>
      `"${name}" is not a driver in the portal: ${count(days, "day", "days")} on ${routes} stay open.`,
    fedexSimilar: (name: string, driver: string, days: number, routes: string) =>
      `"${name}" was taken as ${driver} (${count(days, "day", "days")} on ${routes}). Check it's right.`,
    fedexUnnamed: (list: string) => `No name in Pivot Merge, still open: ${list}.`,
    fedexMissing: (list: string) => `Not in the workbook, still open: ${list}.`,
    /** "Routes 300, 301 come from the package export, which covers 9 Nov – 30 Nov 2026: missing 1 Nov – 8 Nov 2026. …" */
    fedexExportGap: (routes: string, covers: string, gapList: string[]) =>
      `Routes ${routes} are counted from the package export, which covers ${covers}. Their days ${gapList.join(" and ")} are missing: import this month again with the package export for those days.`,
    fedexNoData: (days: string) => `No FedEx data at all on ${days}. If routes ran then, that day's Stop Activity Report is missing.`,
    saveFirst: "Save or discard your changes in the table first.",
    notFoundLine: (days: number, routes: string) =>
      `drove ${count(days, "day", "days")} on ${routes}, but isn't in Drivers. Those days have no driver yet.`,
    similarLine: (driver: string, routes: string) => `on ${routes} looks like ${driver}.`,
    thatsRight: "That's right",
    otherDriver: "Other driver…",
    addDriver: "Add driver",
    noDriverRoutes: (codes: string) => `No driver yet on ${codes}. Pick one in the table below.`,
    fromPlanningLine: (code: string, driver: string) => `${code} isn't in the daily report: ${driver} comes from Planning.`,
    fromPreviousLine: (code: string, driver: string) =>
      `${code} isn't in the daily report or Planning: ${driver} comes from last month's statement.`,
    notBilledLine: (code: string, days: number, names: string) =>
      `Tour ${code} is in the daily report (${count(days, "day", "days")}${names ? `, ${names}` : ""}) but not on the invoice.`,
    nameSaved: (name: string, driver: string) => `"${name}" is now ${driver}.`,
    nameCleared: (name: string) => `"${name}" has no driver now.`,
    noOne: "No one",
    closeNames: "Close names",

    // Who drove a route
    whoDrove: "Who drove it, from the daily report",
    colInReport: "In report",
    colDays: "Days",
    colSaturdays: "Saturdays",
    colParcels: "Parcels",
    colPickups: "Pickups",
    colShare: "Share of stops",
    splitNote: "Each line is split by the work it pays for. The Saturday surcharge goes to whoever drove the Saturdays.",
    reportNote: "One driver drove every day of this route.",

    // Driver share per kind of line

    // Lines of one route
    colDate: "Date",
    colService: "Service",
    colQty: "Qty",
    colUnitPrice: "Unit price",
    colAmount: "Amount",
    colRemark: "Remark",
    unitTotal: (unit: string) => `${capFirst(unit)} total`,
    printed: (amount: string) => `printed ${amount}`,
    matchesPrinted: "✓ matches printed subtotal",
  },

  // A driver's check on a statement (_check/DriverCheck.tsx)
  check: {
    backLabel: "Back to the statement",
    /** "Igor Elfimov · November 2026" */
    title: (name: string, month: string) => `${name} · ${month}`,
    place: (n: number, of: number) => `driver ${n} of ${of}`,
    checkedOn: (when: string) => `✓ Checked ${when}`,
    notChecked: "Not checked",
    employee: "Employee",
    partner: "Partner",
    clientName: "Client name on invoice",
    route: "Route",
    allRoutes: (n: number) => `All routes (${n})`,
    /** A route this driver drove some days of. */
    daysOf: (n: number, of: number) => `${n} of ${of} days`,
    allRoutesShort: (n: number) => `${n} routes`,
    toCheck: (n: number) => (n === 1 ? "1 item to check" : `${n} items to check`),
    showAll: "Show all",
    showLess: "Show less",
    nothingToCheck: "Nothing to check",
    nothingToCheckText: "The work matches the route import and every line counted has a rate.",
    /** "12 Bezorging stop: difference with the route import" */
    diff: (n: string, what: string) => `${what}: ${n} difference with the route import`,
    noRate: (what: string) => `No rate for ${what}`,
    noRates: (name: string, partner: string) =>
      `${name} has no rates for these lines and ${partner} has no standard rates: add them under Rates and deductions, or set standard rates on the Partners page.`,
    isEmployee: "Employee: paid through payroll, not by self-billing.",
    nothingCounted: "This driver's routes have no lines on the statement.",
    notReady: "Saving needs the latest database update.",
    checkWork: "Check work",
    colPart: "Component",
    colEntered: "Entered",
    colImport: "Route import",
    colDiff: "Difference",
    pickRoute: "Pick one route above to change its counts.",
    // Paid per payable stop or per hour (statements from a partner's export)
    paid: "Paid",
    perStop: "Per payable stop",
    perHour: "Per hour",
    hoursLabel: "Hours",
    perStopNote: (month: string) => `Paid per payable stop. A change here applies from ${month} on.`,
    hoursFromPage: (hours: string, withHours: number, days: number) =>
      `Hours page: ${hours} hours on ${withHours} of ${days} days driven. Type other hours to use those instead.`,
    hoursOnRoute: (hours: string, code: string) => `${hours} of them on ${code}.`,
    hoursMissing: (n: number, of: number) => `No hours on the Hours page for ${n} of the ${of} days driven.`,
    ratesTitle: "Rates and deductions",
    rates: "Rates",
    ratesNote: (partner: string, month: string) =>
      `What the driver gets per unit of each line on the ${partner} invoice. A rate changed here is the driver's own from ${month} on.`,
    rateSource: {
      own: "Driver's own rate",
      general: "From the driver's rates",
      standard: (partner: string) => `${partner} standard rate`,
      none: "No rate yet",
      changed: (month: string) => `Driver's own from ${month} once saved`,
    },
    /** "DPD pays € 0,80" */
    partnerPrice: (partner: string, price: string) => `${partner} pays ${price}`,
    deductions: "Deductions",
    emptyIsAuto: "Leave a box empty to use the amount worked out.",
    fromVan: (plate: string) => `Van ${plate}`,
    noVan: "No van this period",
    fillUps: (n: number) => (n === 1 ? "1 fill-up on their card" : `${n} fill-ups on their card`),
    chargesDue: (n: number) => (n === 1 ? "1 fine or damage due" : `${n} fines or damage due`),
    byHand: "By hand",
    worked: "worked out",
    payTitle: "Payment overview",
    noWork: "No work counted yet.",
    noRateShort: "no rate",
    driverPay: "Driver pay",
    toPay: "To pay excl. VAT",
    /** With one of the driver's routes picked: "Pay for route 049". */
    routePay: (code: string) => `Pay for route ${code}`,
    routeShort: (code: string) => `Route ${code}`,
    /** Below a route's pay: the whole statement, where the deductions come off once. */
    allRoutesTogether: (n: number) => `All ${n} routes together`,
    viewCalc: "View calculation",
    hideCalc: "Hide calculation",
    prev: "Previous driver",
    next: "Next driver",
    save: "Save",
    saving: "Saving…",
    saved: "Saved.",
    markChecked: "Mark as checked",
    markedChecked: "Marked as checked.",
    undoCheck: "Undo check",
    uncheckedDone: "No longer marked as checked.",
    invalid: "Some values are not valid.",
    leaveTitle: "Leave without saving?",
    leaveText: "The changes to this driver are lost.",
    leave: "Leave",
    fields: {
      delivery_stops: "Delivery stops",
      delivery_normal: "Delivery packages",
      delivery_small: "Small delivery packages",
      collection_stops: "Collection stops",
      collection_normal: "Collection packages",
      collection_small: "Small collection packages",
      pickup_stops: "Pick-up stops",
      pickup_normal: "Pick-up packages",
      pickup_small: "Small pick-up packages",
      hours: "Hours",
      stop_rate: "Per stop",
      hourly_rate: "Per hour",
      delivery_normal_rate: "Delivery package",
      delivery_small_rate: "Small delivery package",
      collection_normal_rate: "Collection package",
      collection_small_rate: "Small collection package",
      pickup_normal_rate: "Pick-up package",
      pickup_small_rate: "Small pick-up package",
      van_rent: "Van rent",
      fuel: "Fuel",
      fines: "Fines and damage",
      advance: "Advance",
      other_costs: "Other costs",
    },
    actions: {
      notAllowed: 'Checking drivers needs Invoicing "Edit".',
      invalid: "That driver or statement is not valid.",
      invalidValues: "Some values are not valid.",
      notFound: "Statement not found.",
      notOnStatement: "This driver drives none of these routes on the statement.",
      noPartner: "Link this statement to a partner before setting the driver's rates.",
      couldNotSave: (msg: string) => `Could not save: ${msg}`,
    },
  },
};

export default en;
