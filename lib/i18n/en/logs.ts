/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { num } from "@/lib/dates";

/** The subject (what an entry is about, shown in bold) after a space, when there is one. */
const sp = (s?: string) => (s ? ` ${s}` : "");

/** English: The activity log. Dutch is in ../nl/logs.ts with the same keys. */
const en = {
  /** What each table is called in a sentence: [singular, plural]. */
  areas: {
    drivers: ["driver", "drivers"],
    driver_private: ["private details", "private details"],
    driver_documents: ["document", "documents"],
    driver_contracts: ["contract", "contracts"],
    driver_external_ids: ["system number", "system numbers"],
    driver_charges: ["charge", "charges"],
    driver_charge_payments: ["instalment", "instalments"],
    driver_items: ["item on loan", "items on loan"],
    driver_housing: ["housing", "housing records"],
    driver_logins: ["driver app access", "driver app access"],
    document_submissions: ["document sent in the app", "documents sent in the app"],
    sick_reports: ["sick report", "sick reports"],
    shift_clocks: ["clock-in", "clock-ins"],
    van_checks: ["van check", "van checks"],
    payslips: ["payslip", "payslips"],
    applications: ["application", "applications"],
    placements: ["placement", "placements"],
    partners: ["partner", "partners"],
    depots: ["depot", "depots"],
    partner_requests: ["partner request", "partner requests"],
    roster_days: ["roster day", "roster days"],
    depot_week: ["standard week", "standard weeks"],
    plan_shifts: ["planned shift", "planned shifts"],
    plan_weeks: ["published week", "published weeks"],
    timesheets: ["timesheet", "timesheets"],
    shifts: ["shift", "shifts"],
    vehicles: ["vehicle", "vehicles"],
    vehicle_assignments: ["vehicle assignment", "vehicle assignments"],
    fuel_cards: ["fuel card", "fuel cards"],
    fuel_card_assignments: ["fuel card period", "fuel card periods"],
    invoices: ["invoice", "invoices"],
    partner_statements: ["statement", "statements"],
    partner_statement_routes: ["statement route", "statement routes"],
    partner_statement_lines: ["statement line", "statement lines"],
    partner_statement_driver_costs: ["driver's van rent, fuel, fines and advance", "drivers' van rent, fuel, fines and advance"],
    partner_work: ["partner work line", "partner work lines"],
    agencies: ["agency", "agencies"],
    driver_business: ["contractor company", "contractor companies"],
    partner_statement_drivers: ["driver's check on a statement", "drivers' checks on statements"],
    driver_rates: ["driver rate", "driver rates"],
    partner_rates: ["partner standard rate", "partner standard rates"],
    driver_months: ["driver month", "driver months"],
    fuel_transactions: ["fuel transaction", "fuel transactions"],
    pay_codes: ["pay code", "pay codes"],
    payroll_periods: ["payroll period", "payroll periods"],
    payroll_lines: ["payroll line", "payroll lines"],
    leave_balances: ["leave balance", "leave balances"],
    leave_taken: ["leave entry", "leave entries"],
    bank_transactions: ["bank transaction", "bank transactions"],
    team_members: ["team member", "team members"],
    company_settings: ["company details", "company details"],
    profiles: ["profile", "profiles"],
    notification_prefs: ["notification setting", "notification settings"],
    report_months: ["report month", "report months"],
    partner_retention: ["retention figure", "retention figures"],
  } as Record<string, [string, string]>,

  /** Filter options. */
  groups: {
    people: "Drivers and applicants",
    work: "Partners and planning",
    hours: "Hours and shifts",
    fleet: "Vehicles and fuel cards",
    money: "Invoicing and bank",
    payroll: "Payroll, leave and charges",
    settings: "Team and settings",
    session: "Sign-ins",
  },
  types: {
    all: "Everything",
    added: "Added",
    changed: "Changed",
    deleted: "Deleted",
    viewed: "Private details viewed",
    signin: "Sign-ins and security",
    files: "Files opened",
  },
  periods: { all: "All time", today: "Today", "7d": "Last 7 days", "30d": "Last 30 days" },

  // What happened, as one sentence. `s` is what it is about ("Jan de Vries"), shown in bold.
  added: (one: string, s?: string) => `Added ${one}${sp(s)}`,
  addedMany: (n: number, many: string, s?: string) => `Added ${num(n)} ${many}${sp(s)}`,
  changed: (one: string, s?: string) => `Changed ${one}${sp(s)}`,
  deleted: (one: string, s?: string) => `Deleted ${one}${sp(s)}`,
  deletedMany: (n: number, many: string, s?: string) => `Deleted ${num(n)} ${many}${sp(s)}`,
  /** "Viewed the BSN of Jan de Vries". */
  viewed: (field: string, s?: string) => `Viewed the ${field} of${sp(s)}`,
  privateFields: { bsn: "BSN", iban: "IBAN", id_number: "ID number", other: "private details" } as Record<string, string>,
  /** Sign-ins and other events: the event name, then the subject. */
  events: {
    signed_in: "Signed in",
    signed_out: "Signed out",
    mfa_enrolled: "Set up two-step sign-in",
    mfa_failed: "Entered a wrong authenticator code",
    password_changed: "Changed their password",
    mfa_reset_requested: "Asked for a two-step sign-in reset",
    mfa_reset: "Reset two-step sign-in of",
    opened_file: "Opened a file",
  } as Record<string, string>,
  otherEvent: "Did something",
  event: (name: string, s?: string) => `${name}${sp(s)}`,
  openedStatement: (s?: string) => `Opened the PDF of statement${sp(s)}`,

  // Notes under an entry.
  filledIn: (fields: string) => `Fields filled in: ${fields}. Values are never logged.`,
  changedFields: (fields: string) => `Fields changed: ${fields}. Values are never logged.`,
  neverLogged: "Values are never logged.",
  importedAtOnce: "Imported in one go.",
  deletedAtOnce: "Deleted in one go.",
  /** Where a wrong code was entered: "setup" or "sign-in" (stored). */
  during: (what: string) => (what === "setup" ? "During setup." : what === "sign-in" ? "During sign-in." : `During ${what}.`),

  /** Column labels the editable tables don't name. */
  fields: {
    bsn: "BSN",
    iban: "IBAN",
    id_number: "ID number",
    address: "Address",
    file: "File",
  } as Record<string, string>,
  /** A column that keeps only the last 4 characters: "IBAN (last 4)". */
  last4: (field: string) => `${field} (last 4)`,
  yes: "Yes",
  no: "No",
  system: "System",
  systemPerson: "System (imports, database)",
  errors: {
    load: (msg: string) => `Could not load the activity log: ${msg}`,
    people: (msg: string) => `Could not load the people in the log: ${msg}`,
  },

  // The page.
  noAccessTitle: "You have no access to the activity log",
  noAccessBody: "The activity log shows what everyone on the team did. Someone with full access can give you access in Settings → Team.",
  tiles: {
    label: "Today",
    actions: "Actions today",
    signIns: "Sign-ins today",
    views: "Private details viewed today",
    deletions: "Deletions today",
  },
  activity: "Activity",
  search: "Search the log by name or subject",
  searchPlaceholder: "Name, driver, plate…",
  person: "Person",
  everyone: "Everyone",
  area: "Area",
  allAreas: "All areas",
  type: "Type",
  when: "When",
  noMatchTitle: "Nothing matches these filters",
  noMatchText: "Try another person, area or period.",
  emptyTitle: "Nothing logged yet",
  emptyText: "Sign-ins, changes, deletions and views of private details show up here as they happen.",
  columns: { time: "Time", who: "Who", what: "What", details: "Details" },
  showDetails: "Show details",
  hideDetails: "Hide details",
  changedTo: "changed to",
  outsidePortal: "Changed outside the portal (import or database)",
  /** Pagination: "Showing 1–50 of 900 entries". */
  pager: { one: "entry", many: "entries" },
  // The CSV export of ticked entries.
  csvFile: "activity-log",
  csvWhen: "When",
  csvEmail: "Email",
  csvRole: "Role",
  csvArea: "Kind",
  footer:
    "Every addition, change and deletion is recorded by the database itself, together with sign-ins, opened files and views of private details. Nobody can edit or delete the log. Values of private details (BSN, IBAN, ID number, address) are never written to it.",
};

export default en;
