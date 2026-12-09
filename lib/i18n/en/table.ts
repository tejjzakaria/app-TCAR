/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { capFirst, num } from "@/lib/dates";
import { count } from "@/lib/i18n/count";

/** English: Editable tables: field labels, validation, save and delete messages (lib/tables). Dutch is in ../nl/table.ts with the same keys. */

/** A kind of row: "vehicle" / "vehicles" / "this vehicle". */
type Noun = { one: string; many: string; this: string };

const en = {
  /** Every kind of row the tables edit, delete or count (lib/tables/registry.ts refers to these keys). */
  nouns: {
    driver: { one: "driver", many: "drivers", this: "this driver" },
    application: { one: "application", many: "applications", this: "this application" },
    document: { one: "document", many: "documents", this: "this document" },
    placement: { one: "placement", many: "placements", this: "this placement" },
    partner: { one: "partner", many: "partners", this: "this partner" },
    depot: { one: "depot", many: "depots", this: "this depot" },
    partnerRequest: { one: "partner request", many: "partner requests", this: "this partner request" },
    vehicle: { one: "vehicle", many: "vehicles", this: "this vehicle" },
    assignment: { one: "assignment", many: "assignments", this: "this assignment" },
    vehicleAssignment: { one: "vehicle assignment", many: "vehicle assignments", this: "this vehicle assignment" },
    fuelCardPeriod: { one: "fuel card period", many: "fuel card periods", this: "this fuel card period" },
    fuelCard: { one: "fuel card", many: "fuel cards", this: "this fuel card" },
    deduction: { one: "deduction", many: "deductions", this: "this deduction" },
    instalment: { one: "instalment", many: "instalments", this: "this instalment" },
    leaveRecord: { one: "leave record", many: "leave records", this: "this leave record" },
    leaveBalance: { one: "leave balance", many: "leave balances", this: "this leave balance" },
    bankTransaction: { one: "bank transaction", many: "bank transactions", this: "this bank transaction" },
    partnerWorkRow: { one: "partner work row", many: "partner work rows", this: "this partner work row" },
    shift: { one: "shift", many: "shifts", this: "this shift" },
    timesheet: { one: "timesheet", many: "timesheets", this: "this timesheet" },
    invoice: { one: "invoice", many: "invoices", this: "this invoice" },
    statement: { one: "statement", many: "statements", this: "this statement" },
    route: { one: "route", many: "routes", this: "this route" },
    contract: { one: "contract", many: "contracts", this: "this contract" },
    housingRecord: { one: "housing record", many: "housing records", this: "this housing record" },
    issuedItem: { one: "issued item", many: "issued items", this: "this issued item" },
    linkedSystemId: { one: "linked system id", many: "linked system ids", this: "this linked system id" },
    teamMember: { one: "team member", many: "team members", this: "this team member" },
    payrollLine: { one: "payroll line", many: "payroll lines", this: "this payroll line" },
    payrollPeriod: { one: "payroll period", many: "payroll periods", this: "this payroll period" },
    reviewFlag: { one: "review flag", many: "review flags", this: "this review flag" },
    partnerBadge: { one: "partner badge", many: "partner badges", this: "this partner badge" },
    rosterDay: { one: "roster day", many: "roster days", this: "this roster day" },
  } satisfies Record<string, Noun>,

  /** Field labels per table and column. */
  fields: {
    drivers: {
      first_name: "First name",
      name_prefix: "Prefix",
      last_name: "Last name",
      phone: "Phone",
      email: "Email",
      licences: "Licences",
      languages: "Languages",
      status: "Status",
      employment: "Employment",
      started_on: "Started on",
      left_on: "Left on",
      leave_reason: "Reason for leaving",
      licence_automatic_only: "Automatic only",
    },
    applications: {
      full_name: "Name",
      source: "Source",
      licences: "Licences",
      experience: "Experience",
      languages: "Languages",
      area: "Area",
      note: "Note",
      state: "State",
    },
    driver_documents: {
      number_last4: "Last 4 characters",
      reference: "Reference",
      issued_on: "Issued on",
      expires_on: "Valid until",
      uploaded: "On file",
    },
    placements: {
      contract_type: "Contract",
      starts_on: "Starts on",
      ends_on: "Ends on",
      route: "Route",
      partner_ref: "Partner reference",
      note: "Note",
    },
    partners: {
      name: "Name",
      mono: "Short code",
      account_manager: "Account manager",
      contract_renews_on: "Contract renews on",
    },
    depots: {
      city: "City",
      district: "District",
      shift_times: "Shift times",
      shift_window: "Shift window",
      contact: "Contact",
    },
    partner_requests: {
      starts_on: "Starts on",
      needed: "Drivers needed",
      filled: "Filled",
    },
    vehicles: {
      plate: "Plate",
      make: "Make",
      model: "Model",
      vehicle_class: "Class",
      build_year: "Build year",
      apk_expires_on: "APK until",
      rvv_permit_until: "RVV until",
      ownership: "Owned or rented",
      provider: "Provider",
      rent_per_month: "Rent a month",
      rent_until: "Rent until",
      insurer: "Insurer",
      status: "Status",
      notes: "Notes",
    },
    vehicle_assignments: {
      route: "Route",
      starts_on: "From",
      ends_on: "Until",
    },
    fuel_card_assignments: {
      starts_on: "From",
      ends_on: "Until",
    },
    fuel_cards: {
      provider: "Provider",
      card_last4: "Last 4 digits",
      issued_on: "Issued",
      returned_on: "Returned",
      status: "Status",
      notes: "Note",
    },
    driver_charges: {
      kind: "Kind",
      occurred_on: "Date",
      amount: "Amount",
      admin_fee: "Admin fee (excl. VAT)",
      description: "Description",
      location: "Location",
      reference: "Reference",
      plate: "Plate",
      status: "Status",
      recorded_on: "Recorded on",
      settled_on: "Settled on",
      due_on: "Pay by",
    },
    leave_taken: {
      kind: "Kind",
      hours: "Hours",
    },
    leave_balances: {
      entitled_hours: "Entitled hours",
      carried_over_hours: "Carried over",
      adjustment_hours: "Adjustment",
      note: "Note",
    },
    bank_transactions: {
      description: "Description",
      period_end: "Period end",
    },
    partner_work: {
      work_date: "Date",
      route: "Route",
      driver_name: "Driver as printed",
      activity: "Activity",
      vehicle_class: "Vehicle",
      break_minutes: "Break (min)",
      hours: "Hours",
      stops: "Stops",
      stops_delivered: "Delivered",
      stops_billable: "Billable",
      quantity: "Quantity",
      rate: "Rate",
      amount: "Amount",
      note: "Note",
    },
    shifts: {
      work_date: "Date",
      route: "Route",
      vehicle_class: "Vehicle",
      break_minutes: "Break (min)",
      hours: "Hours",
      note: "Note",
    },
    timesheets: {},
    invoices: {
      number: "Number",
      period: "Period",
      amount: "Amount",
      issued_on: "Issued on",
      due_on: "Due on",
      paid_on: "Paid on",
      status: "Status",
    },
    partner_statements: {
      invoice_number: "Invoice number",
      invoice_date: "Invoice date",
      period_start: "Period from",
      period_end: "Period until",
      notes: "Notes",
    },
    driver_contracts: {
      employer: "Employer",
      contract_type: "Type",
      hours_per_week: "Hours a week",
      starts_on: "Starts on",
      ends_on: "Ends on",
      notes: "Notes",
    },
    driver_housing: {
      location: "Location",
      starts_on: "From",
      ends_on: "Until",
      weekly_cost: "Weekly cost",
      note: "Note",
    },
    driver_items: {
      item: "Item",
      size: "Size",
      quantity: "Quantity",
      issued_on: "Issued",
      returned_on: "Returned",
      deposit: "Deposit",
      charged: "Charged",
      notes: "Notes",
    },
    driver_external_ids: {
      external_id: "Id in that system",
    },
    payroll_periods: {
      employer: "Employer",
      adp_client_number: "ADP client number",
      starts_on: "Starts on",
      ends_on: "Ends on",
      status: "Status",
    },
    team_members: {
      full_name: "Name",
      active: "Active",
    },
  },

  /** Said in the delete confirmation, after the counts. */
  notes: {
    drivers: "Their private details and document scans are deleted too.",
    driver_documents: "The scan is deleted too.",
    partners: "Placements, requests, roster days and timesheets at its depots are deleted with the depots.",
    partner_statements: "The uploaded PDF is deleted too.",
    team_members: "They can no longer sign in to the portal.",
    payroll_periods: "Drivers no longer see these weeks as paid.",
  },

  /** Shown when a text field does not match its pattern. */
  patterns: {
    email: "Enter a valid email address.",
    plate: "A plate has only letters and digits.",
    last4Digits: "Enter the last 4 digits.",
  },

  // Checking a typed value (on screen and again on the server).
  empty: (label: string) => `${label} cannot be empty.`,
  chooseYesNo: (label: string) => `${label}: choose yes or no.`,
  notNumber: (label: string) => `${label} must be a number.`,
  notWhole: (label: string) => `${label} must be a whole number.`,
  atLeast: (label: string, min: string) => `${label} must be at least ${min}.`,
  atMost: (label: string, max: string) => `${label} must be at most ${max}.`,
  badDate: (label: string) => `${label} is not a valid date.`,
  chooseOption: (label: string) => `${label}: choose one of the options.`,
  tooLong: (label: string, max: number) => `${label} can be at most ${count(max, "character", "characters")}.`,
  /** "Ends on cannot be before starts on." (the second label in lower case) */
  notBefore: (label: string, other: string) => `${label} cannot be before ${other}.`,
  theStart: "the start",

  // Saving and deleting on the server.
  notEditable: "This table cannot be edited.",
  unknownRow: (n: Noun) => `Unknown ${n.one}.`,
  onlyEdit: (area: string | null, n: Noun) =>
    area ? `Only people allowed to edit ${area} can change ${n.many}.` : `Only people with full access can change ${n.many}.`,
  onlyDelete: (area: string | null, n: Noun) =>
    area ? `Only people allowed to delete in ${area} can delete ${n.many}.` : `Only people with full access can delete ${n.many}.`,
  nothingToSave: "Nothing to save.",
  fieldLocked: (label: string) => `${label} cannot be changed here.`,
  rowGone: (n: Noun) => `${capFirst(n.this)} no longer exists.`,
  rowGoneOrNoEdit: (n: Noun) => `${capFirst(n.this)} no longer exists, or you cannot change it.`,
  rowGoneOrNoDelete: (n: Noun) => `${capFirst(n.this)} no longer exists, or you cannot delete it.`,
  needsName: "A driver needs a name.",
  invalidSelection: "Invalid selection.",
  /** "This partner has 2 invoices; delete or move those first." */
  blockedBy: (n: Noun, what: string) => `${capFirst(n.this)} has ${what}; delete or move those first.`,
  partlyDeleted: (done: number, total: number) => `Only ${done} of ${total} could be deleted.`,
  partlySaved: (done: number, total: number) => `Only ${done} of ${total} could be changed.`,
  /** A field that is not changed for many rows at once (names, which make up the full name). */
  notInBulk: (label: string) => `${label} cannot be changed for several rows at once.`,
  /** A check that failed for some of the rows changed at once: "3 rows: Ends on cannot be before starts on." */
  inRows: (k: number, message: string) => `${count(k, "row", "rows")}: ${message}`,
  /** "3 shifts", for the delete confirmation. */
  rowCount: (k: number, n: Noun) => count(k, n.one, n.many),
  // Database errors, as something the person can act on.
  duplicate: (n: Noun, label: string | null) => `Another ${n.one} already has this ${label ?? "value"}.`,
  notAllowedValue: (label: string | null) => `That ${label ?? "value"} is not allowed here.`,
  stillUsed: (n: Noun) => `${capFirst(n.this)} is still used elsewhere.`,
  cannotChange: (n: Noun) => `You cannot change ${n.this}.`,
  couldNotSave: (error: string) => `Could not save: ${error}`,
  // Team members.
  ownAccess: "You cannot change your own access. Ask someone else with full access.",
  lastFullAccess: "At least one active team member needs full access.",
  // The route that commits waiting deletes when a tab closes.
  wrongOrigin: "Wrong origin.",
  invalidRequest: "Invalid.",

  // On screen (components/table).
  doubleClickToEdit: (label: string) => `Double-click to edit ${label}`,
  editTitle: (n: Noun, name: string) => `Edit ${n.one} · ${name}`,
  rowSaved: (n: Noun) => `${capFirst(n.one)} saved`,
  fieldSaved: (label: string) => `${label} saved`,
  couldNotReach: "Could not reach the server. Try again.",
  couldNotUndo: (error: string) => `Could not undo: ${error}`,
  actionsFor: (name: string) => `Actions for ${name}`,
  deleteTitle: (n: Noun, name: string) => `Delete ${n.one} ${name}?`,
  checking: "Checking what goes with it…",
  /** The blockers, already counted: ["2 invoices"]. */
  blocked: (what: string[]) =>
    `It cannot be deleted while it has ${what.length > 1 ? `${what.slice(0, -1).join(", ")} and ${what.at(-1)}` : what[0]}. Delete or move those first.`,
  alsoDeleted: (what: string[]) => `Also deleted: ${what.join(", ")}.`,
  keptUnlinked: (what: string[]) => `Kept but unlinked: ${what.join(", ")}.`,
  canUndo: "You can undo this for 10 seconds.",
  /** Toasts of a delete waiting out its Undo time. */
  deleted: (n: Noun, name: string) => `${capFirst(n.one)} ${name} deleted`,
  notDeleted: (n: Noun, name: string, error: string) => `${capFirst(n.one)} ${name} was not deleted: ${error}`,

  /** Ticking rows and acting on all of them at once (components/table/useBulk.tsx, useRowKit.tsx). */
  bulk: {
    selectRow: (name: string) => `Select ${name}`,
    selectPage: "Select every row on this page",
    /** "3 vehicles selected" / "3 rows selected" */
    selected: (k: number, n?: { one: string; many: string }) => `${n ? count(k, n.one, n.many) : count(k, "row", "rows")} selected`,
    /** Selects every row that matches the search and filters, on every page. */
    selectAll: (k: number) => `Select all ${num(k)} that match`,
    clear: "Clear selection",
    region: "Bulk actions",
    /** A bulk action with how many selected rows it applies to: "Delete (3)". */
    withCount: (label: string, k: number) => `${label} (${num(k)})`,
    tooMany: (max: number) => `Change or delete at most ${num(max)} rows at once.`,
    setField: "Change field",
    exportCsv: "Export CSV",
    setTitle: (k: number, n: Noun) => `Change ${count(k, n.one, n.many)}`,
    field: "Field",
    value: "New value",
    setIntro: "Every selected row gets this value. You can undo it right after.",
    apply: (k: number) => `Apply to ${num(k)}`,
    /** Toast: "Status changed for 12 vehicles" */
    setDone: (label: string, k: number, n: Noun) => `${label} changed for ${count(k, n.one, n.many)}`,
    deleteTitle: (k: number, n: Noun) => `Delete ${count(k, n.one, n.many)}?`,
    deleted: (k: number, n: Noun) => `${capFirst(count(k, n.one, n.many))} deleted`,
    notDeleted: (k: number, n: Noun, error: string) => `${capFirst(count(k, n.one, n.many))} not deleted: ${error}`,
    exported: (k: number) => `${count(k, "row", "rows")} exported`,
    yes: "Yes",
    no: "No",
  },

  /** Archiving drivers and vehicles (components/table/useArchive.tsx). */
  archive: {
    archive: "Archive",
    restore: "Restore",
    /** The toggle that shows only archived rows: "Archived (12)". */
    show: (k: number) => `Archived (${num(k)})`,
    chip: "Archived",
    title: (k: number, n: Noun) => `Archive ${count(k, n.one, n.many)}?`,
    intro: (n: Noun) =>
      `Archived ${n.many} leave this list and the pickers. Their hours, payroll, invoices and history stay, and you can restore them at any time.`,
    safety:
      "Anyone with Amazon, anyone who worked or is planned in the last 30 days, and anyone still placed or assigned is left out until you confirm them separately.",
    reason: "Reason (optional)",
    reasonPlaceholder: "e.g. Not on Team Cargo's list of December 2026",
    archived: (k: number, n: Noun) => `${capFirst(count(k, n.one, n.many))} archived`,
    nothingArchived: "Nothing archived",
    restored: (k: number, n: Noun) => `${capFirst(count(k, n.one, n.many))} restored`,
    failed: (error: string) => `Not archived: ${error}`,
    restoreFailed: (error: string) => `Not restored: ${error}`,
    notReady: "Archiving is not set up in the database yet.",
    needsPlacements: "Ending their placements needs edit rights on Placements.",
    skippedTitle: (k: number, n: Noun) => `${capFirst(count(k, n.one, n.many))} not archived yet`,
    skippedIntro: "These need a second look before they are archived:",
    groups: {
      amazon: "With Amazon: always kept",
      recent: "Worked or planned in the last 30 days",
      placed: "Still placed",
      assigned: "Still assigned to a driver or depot",
    } as Record<string, string>,
    /** The detail behind a name: the last day worked, where they are placed, who drives the van. */
    lastDay: (day: string) => `last ${day}`,
    force: (k: number) => `Archive ${num(k)} anyway`,
    forceNote: "Their open placements and van assignments end today.",
    keep: "Keep them",
    /** A count of more names than shown: "and 4 more". */
    more: (k: number) => `and ${num(k)} more`,
  },
};

export default en;
