/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { FieldDef, Related, TableDef } from "./types";

/**
 * Every table a page lets people edit or delete rows of. The areas mirror the
 * database's Row Level Security (private.may; editing needs "Edit", deleting
 * "Edit + delete"; area null = full access only); the options mirror its
 * check constraints. Ids, links to other rows, imported references, encrypted
 * values and anything worked out from other values are not editable here.
 */

const VEHICLE_CLASS = ["Van", "Box truck", "Car", "Other"] as const;

const text = (label: string, max = 200, extra: Partial<FieldDef> = {}): FieldDef => ({ label, kind: "text", max, ...extra });
const note = (label = "Note"): FieldDef => ({ label, kind: "textarea", max: 2000 });
const date = (label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ label, kind: "date", ...extra });
const select = (label: string, options: readonly string[], extra: Partial<FieldDef> = {}): FieldDef => ({
  label,
  kind: "select",
  options,
  required: true,
  ...extra,
});
const money = (label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ label, kind: "money", min: 0, max: 10_000_000, ...extra });
const int = (label: string, min = 0, max = 1_000_000, extra: Partial<FieldDef> = {}): FieldDef => ({
  label,
  kind: "number",
  int: true,
  min,
  max,
  ...extra,
});
const rel = (table: string, column: string, one: string, many = `${one}s`): Related => ({ table, column, one, many });

const DRIVER_CASCADES: Related[] = [
  rel("placements", "driver_id", "placement"),
  rel("driver_documents", "driver_id", "document"),
  rel("driver_contracts", "driver_id", "contract"),
  rel("shifts", "driver_id", "shift"),
  rel("timesheets", "driver_id", "timesheet"),
  rel("driver_charges", "driver_id", "deduction"),
  rel("leave_taken", "driver_id", "leave record"),
  rel("leave_balances", "driver_id", "leave balance"),
  rel("payroll_lines", "driver_id", "payroll line"),
  rel("driver_items", "driver_id", "issued item"),
  rel("driver_housing", "driver_id", "housing record"),
  rel("driver_external_ids", "driver_id", "linked system id"),
  rel("driver_flags", "driver_id", "review flag"),
];

export const TABLES = {
  drivers: {
    one: "driver",
    idKind: "uuid",
    area: "drivers",
    fields: {
      first_name: text("First name", 80),
      name_prefix: text("Prefix", 20),
      last_name: text("Last name", 80, { required: true }),
      phone: text("Phone", 30),
      email: text("Email", 200, {
        lower: true,
        pattern: { re: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", message: "Enter a valid email address." },
      }),
      licences: text("Licences", 60, { required: true }),
      languages: text("Languages", 120),
      status: select("Status", ["Working", "Starting", "Available", "On leave"]),
      employment: select("Employment", ["Onboarding", "Active", "Offboarded", "Never started"]),
      started_on: date("Started on"),
      left_on: date("Left on", { notBefore: "started_on" }),
      leave_reason: text("Reason for leaving", 200),
      licence_automatic_only: { label: "Automatic only", kind: "bool" },
    },
    cascades: DRIVER_CASCADES,
    unlinks: [
      rel("fuel_cards", "driver_id", "fuel card"),
      rel("vehicle_assignments", "driver_id", "vehicle assignment"),
      rel("partner_work", "driver_id", "partner work row"),
    ],
    note: "Their private details and document scans are deleted too.",
  },

  applications: {
    one: "application",
    idKind: "uuid",
    area: "applications",
    fields: {
      full_name: text("Name", 120, { required: true }),
      source: text("Source", 60, { required: true }),
      licences: text("Licences", 60),
      experience: text("Experience", 200),
      languages: text("Languages", 120),
      area: text("Area", 120),
      note: note(),
      state: select("State", ["new", "invited", "declined"]),
    },
  },

  driver_documents: {
    one: "document",
    idKind: "uuid",
    area: "documents",
    fields: {
      number_last4: text("Last 4 characters", 4, { upper: true }),
      reference: text("Reference", 60),
      issued_on: date("Issued on"),
      expires_on: date("Valid until", { notBefore: "issued_on" }),
      uploaded: { label: "On file", kind: "bool" },
    },
    note: "The scan is deleted too.",
  },

  placements: {
    one: "placement",
    idKind: "uuid",
    area: "placements",
    fields: {
      contract_type: select("Contract", ["Agency", "Fixed-term"]),
      starts_on: date("Starts on", { required: true }),
      ends_on: date("Ends on", { notBefore: "starts_on" }),
      route: text("Route", 40),
      partner_ref: text("Partner reference", 60),
    },
  },

  partners: {
    one: "partner",
    idKind: "text",
    area: "partners",
    fields: {
      name: text("Name", 80, { required: true }),
      mono: text("Short code", 4, { required: true, upper: true }),
      account_manager: text("Account manager", 80),
      contract_renews_on: date("Contract renews on"),
    },
    cascades: [
      rel("depots", "partner_id", "depot"),
      rel("driver_documents", "partner_id", "partner badge"),
      rel("partner_work", "partner_id", "partner work row"),
      rel("partner_retention", "partner_id", "retention figure"),
    ],
    unlinks: [rel("bank_transactions", "partner_id", "bank transaction"), rel("partner_statements", "partner_id", "statement")],
    blockers: [rel("invoices", "partner_id", "invoice")],
    note: "Placements, requests, roster days and timesheets at its depots are deleted with the depots.",
  },

  depots: {
    one: "depot",
    idKind: "text",
    area: "partners",
    fields: {
      city: text("City", 80, { required: true }),
      district: text("District", 80, { required: true }),
      shift_times: text("Shift times", 80, { required: true }),
      shift_window: text("Shift window", 80, { required: true }),
      contact: text("Contact", 120),
    },
    cascades: [
      rel("placements", "depot_id", "placement"),
      rel("partner_requests", "depot_id", "partner request"),
      rel("roster_days", "depot_id", "roster day"),
      rel("timesheets", "depot_id", "timesheet"),
    ],
    unlinks: [
      rel("shifts", "depot_id", "shift"),
      rel("partner_work", "depot_id", "partner work row"),
      rel("vehicle_assignments", "depot_id", "vehicle assignment"),
    ],
  },

  partner_requests: {
    one: "partner request",
    idKind: "uuid",
    area: "planning",
    fields: {
      starts_on: date("Starts on", { required: true }),
      needed: int("Drivers needed", 0, 500, { required: true }),
      filled: int("Filled", 0, 500, { required: true }),
    },
  },

  vehicles: {
    one: "vehicle",
    idKind: "uuid",
    area: "fleet",
    fields: {
      plate: text("Plate", 12, {
        required: true,
        upper: true,
        pattern: { re: "^[A-Z0-9]+$", message: "A plate has only letters and digits." },
      }),
      make: text("Make", 40),
      model: text("Model", 60),
      vehicle_class: select("Class", VEHICLE_CLASS, { required: false }),
      build_year: int("Build year", 1980, 2100),
      apk_expires_on: date("APK until"),
      rvv_permit_until: date("RVV until"),
      ownership: select("Owned or rented", ["Owned", "Leased", "Rented", "Partner"], { required: false }),
      provider: text("Provider", 80),
      rent_per_month: money("Rent a month"),
      rent_until: date("Rent until"),
      insurer: text("Insurer", 80),
      status: select("Status", ["Active", "Off road", "Returned", "Sold"]),
      notes: note("Notes"),
    },
    cascades: [rel("vehicle_assignments", "vehicle_id", "assignment")],
    unlinks: [rel("fuel_cards", "vehicle_id", "fuel card"), rel("driver_charges", "vehicle_id", "deduction")],
  },

  vehicle_assignments: {
    one: "assignment",
    idKind: "uuid",
    area: "fleet",
    fields: {
      route: text("Route", 40),
      starts_on: date("From", { required: true }),
      ends_on: date("Until", { notBefore: "starts_on" }),
    },
  },

  fuel_cards: {
    one: "fuel card",
    idKind: "uuid",
    area: "fleet",
    fields: {
      provider: text("Provider", 60),
      card_last4: text("Last 4 digits", 4, { required: true, pattern: { re: "^[0-9]{4}$", message: "Enter the last 4 digits." } }),
      issued_on: date("Issued"),
      returned_on: date("Returned", { notBefore: "issued_on" }),
      status: select("Status", ["Active", "Blocked", "Returned"]),
      notes: note(),
    },
  },

  driver_charges: {
    one: "deduction",
    idKind: "uuid",
    area: "deductions",
    fields: {
      kind: select("Kind", ["Traffic fine", "Damage", "Equipment", "Uniform", "Other"]),
      occurred_on: date("Date"),
      amount: money("Amount", { required: true, min: 0.01 }),
      description: text("Description", 300),
      location: text("Location", 120),
      reference: text("Reference", 60),
      plate: text("Plate", 12, { upper: true }),
      status: select("Status", ["Open", "Deducting", "Settled", "Waived", "Disputed"]),
      recorded_on: date("Recorded on"),
      settled_on: date("Settled on"),
    },
    cascades: [rel("driver_charge_payments", "charge_id", "instalment")],
  },

  leave_taken: {
    one: "leave record",
    idKind: "uuid",
    area: "leave",
    fields: {
      kind: select("Kind", ["Holiday", "ATV"]),
      hours: { label: "Hours", kind: "number", min: -500, max: 500, required: true },
    },
  },

  leave_balances: {
    one: "leave balance",
    idKind: "uuid",
    area: "leave",
    fields: {
      entitled_hours: { label: "Entitled hours", kind: "number", min: 0, max: 1000, required: true },
      carried_over_hours: { label: "Carried over", kind: "number", min: -1000, max: 1000, required: true },
      adjustment_hours: { label: "Adjustment", kind: "number", min: -1000, max: 1000, required: true },
      note: note(),
    },
  },

  bank_transactions: {
    one: "bank transaction",
    idKind: "uuid",
    area: "bank",
    fields: {
      description: text("Description", 500),
      period_end: date("Period end"),
    },
  },

  partner_work: {
    one: "partner work row",
    idKind: "uuid",
    area: "partner_work",
    fields: {
      work_date: date("Date", { required: true }),
      route: text("Route", 40),
      driver_name: text("Driver as printed", 120),
      activity: text("Activity", 120),
      vehicle_class: select("Vehicle", VEHICLE_CLASS, { required: false }),
      break_minutes: int("Break (min)", 0, 600),
      hours: { label: "Hours", kind: "number", min: 0, max: 24 },
      stops: int("Stops"),
      stops_delivered: int("Delivered"),
      stops_billable: int("Billable"),
      quantity: { label: "Quantity", kind: "number", min: 0, max: 1_000_000 },
      rate: money("Rate"),
      amount: money("Amount", { min: -10_000_000 }),
      note: note(),
    },
  },

  shifts: {
    one: "shift",
    idKind: "uuid",
    area: "hours",
    fields: {
      work_date: date("Date", { required: true }),
      route: text("Route", 40),
      vehicle_class: select("Vehicle", VEHICLE_CLASS, { required: false }),
      break_minutes: int("Break (min)", 0, 600, { required: true }),
      hours: { label: "Hours", kind: "number", min: 0, max: 24 },
      note: note(),
    },
  },

  timesheets: {
    one: "timesheet",
    idKind: "uuid",
    area: "hours",
    fields: {},
  },

  invoices: {
    one: "invoice",
    idKind: "uuid",
    area: "invoicing",
    fields: {
      number: text("Number", 40, { required: true }),
      period: text("Period", 60, { required: true }),
      amount: money("Amount", { required: true, min: -10_000_000 }),
      issued_on: date("Issued on"),
      due_on: date("Due on", { notBefore: "issued_on" }),
      paid_on: date("Paid on"),
      status: select("Status", ["draft", "sent", "paid"]),
    },
    unlinks: [rel("bank_transactions", "invoice_id", "bank transaction")],
  },

  partner_statements: {
    one: "statement",
    idKind: "uuid",
    area: "invoicing",
    fields: {
      invoice_number: text("Invoice number", 60),
      invoice_date: date("Invoice date"),
      period_start: date("Period from"),
      period_end: date("Period until", { notBefore: "period_start" }),
      notes: note("Notes"),
    },
    cascades: [rel("partner_statement_routes", "statement_id", "route")],
    unlinks: [rel("partner_work", "statement_id", "partner work row")],
    note: "The uploaded PDF is deleted too.",
  },

  driver_contracts: {
    one: "contract",
    idKind: "uuid",
    area: "contracts",
    fields: {
      employer: text("Employer", 80, { required: true }),
      contract_type: select("Type", ["Agency", "Fixed-term", "Permanent", "On call"]),
      hours_per_week: { label: "Hours a week", kind: "number", min: 0, max: 60 },
      starts_on: date("Starts on", { required: true }),
      ends_on: date("Ends on", { notBefore: "starts_on" }),
      notes: note("Notes"),
    },
  },

  driver_housing: {
    one: "housing record",
    idKind: "uuid",
    area: "contracts",
    fields: {
      location: text("Location", 200),
      starts_on: date("From", { required: true }),
      ends_on: date("Until", { notBefore: "starts_on" }),
      weekly_cost: money("Weekly cost"),
      note: note(),
    },
  },

  driver_items: {
    one: "issued item",
    idKind: "uuid",
    area: "fleet",
    fields: {
      item: select("Item", ["Rain jacket", "Winter jacket", "T-shirt", "Sweater", "Trousers", "Vest", "Safety shoes", "Scanner", "Other"]),
      size: text("Size", 20),
      quantity: int("Quantity", 1, 100, { required: true }),
      issued_on: date("Issued"),
      returned_on: date("Returned", { notBefore: "issued_on" }),
      deposit: money("Deposit"),
      charged: money("Charged"),
      notes: note("Notes"),
    },
  },

  driver_external_ids: {
    one: "linked system id",
    idKind: "uuid",
    area: "drivers",
    fields: {
      external_id: text("Id in that system", 80, { required: true }),
    },
  },

  team_members: {
    one: "team member",
    idKind: "uuid",
    area: null,
    fields: {
      full_name: text("Name", 120, { required: true }),
      active: { label: "Active", kind: "bool" },
    },
    note: "They can no longer sign in to the portal.",
  },
} satisfies Record<string, TableDef>;

export type TableKey = keyof typeof TABLES;

export const tableDef = (key: string): TableDef | null => (Object.hasOwn(TABLES, key) ? (TABLES as Record<string, TableDef>)[key] : null);
