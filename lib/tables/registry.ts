/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { FieldDef, FieldSpec, Noun, NounKey, Related, TableDef, TableTexts } from "./types";

/**
 * Every table a page lets people edit or delete rows of. The areas mirror the
 * database's Row Level Security (private.may; editing needs "Edit", deleting
 * "Edit + delete"; area null = full access only); the options mirror its
 * check constraints. Ids, links to other rows, imported references, encrypted
 * values and anything worked out from other values are not editable here.
 * Labels, nouns and delete notes are in lib/i18n/en/table.ts (and nl/), keyed
 * by table and column; select options are stored values and stay as they are.
 */

const VEHICLE_CLASS = ["Van", "Box truck", "Car", "Other"] as const;

const text = (max = 200, extra: Partial<FieldSpec> = {}): FieldSpec => ({ kind: "text", max, ...extra });
const note = (): FieldSpec => ({ kind: "textarea", max: 2000 });
const date = (extra: Partial<FieldSpec> = {}): FieldSpec => ({ kind: "date", ...extra });
const select = (options: readonly string[], extra: Partial<FieldSpec> = {}): FieldSpec => ({
  kind: "select",
  options,
  required: true,
  ...extra,
});
const money = (extra: Partial<FieldSpec> = {}): FieldSpec => ({ kind: "money", min: 0, max: 10_000_000, ...extra });
const int = (min = 0, max = 1_000_000, extra: Partial<FieldSpec> = {}): FieldSpec => ({
  kind: "number",
  int: true,
  min,
  max,
  ...extra,
});
const rel = (table: string, column: string, noun: NounKey): Related => ({ table, column, noun });

const DRIVER_CASCADES: Related[] = [
  rel("placements", "driver_id", "placement"),
  rel("driver_documents", "driver_id", "document"),
  rel("driver_contracts", "driver_id", "contract"),
  rel("shifts", "driver_id", "shift"),
  rel("timesheets", "driver_id", "timesheet"),
  rel("driver_charges", "driver_id", "deduction"),
  rel("leave_taken", "driver_id", "leaveRecord"),
  rel("leave_balances", "driver_id", "leaveBalance"),
  rel("payroll_lines", "driver_id", "payrollLine"),
  rel("driver_items", "driver_id", "issuedItem"),
  rel("driver_housing", "driver_id", "housingRecord"),
  rel("driver_external_ids", "driver_id", "linkedSystemId"),
  rel("driver_flags", "driver_id", "reviewFlag"),
  rel("fuel_card_assignments", "driver_id", "fuelCardPeriod"),
];

export const TABLES = {
  drivers: {
    noun: "driver",
    idKind: "uuid",
    area: "drivers",
    fields: {
      first_name: text(80),
      name_prefix: text(20),
      last_name: text(80, { required: true }),
      phone: text(30),
      email: text(200, {
        lower: true,
        pattern: { re: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", message: "email" },
      }),
      licences: text(60, { required: true }),
      languages: text(120),
      status: select(["Working", "Starting", "Available", "On leave"]),
      employment: select(["Onboarding", "Active", "Offboarded", "Never started"]),
      started_on: date(),
      left_on: date({ notBefore: "started_on" }),
      leave_reason: text(200),
      licence_automatic_only: { kind: "bool" },
    },
    cascades: DRIVER_CASCADES,
    unlinks: [
      rel("fuel_cards", "driver_id", "fuelCard"),
      rel("vehicle_assignments", "driver_id", "vehicleAssignment"),
      rel("partner_work", "driver_id", "partnerWorkRow"),
    ],
  },

  applications: {
    noun: "application",
    idKind: "uuid",
    area: "applications",
    fields: {
      full_name: text(120, { required: true }),
      source: text(60, { required: true }),
      licences: text(60),
      experience: text(200),
      languages: text(120),
      area: text(120),
      note: note(),
      state: select(["new", "invited", "declined"]),
    },
  },

  driver_documents: {
    noun: "document",
    idKind: "uuid",
    area: "documents",
    fields: {
      number_last4: text(4, { upper: true }),
      reference: text(60),
      issued_on: date(),
      expires_on: date({ notBefore: "issued_on" }),
      uploaded: { kind: "bool" },
    },
  },

  placements: {
    noun: "placement",
    idKind: "uuid",
    area: "placements",
    fields: {
      contract_type: select(["Agency", "Fixed-term"]),
      starts_on: date({ required: true }),
      ends_on: date({ notBefore: "starts_on" }),
      route: text(40),
      partner_ref: text(60),
      note: { ...note(), max: 300 },
    },
  },

  partners: {
    noun: "partner",
    idKind: "text",
    area: "partners",
    fields: {
      name: text(80, { required: true }),
      mono: text(4, { required: true, upper: true }),
      account_manager: text(80),
      contract_renews_on: date(),
    },
    cascades: [
      rel("depots", "partner_id", "depot"),
      rel("driver_documents", "partner_id", "partnerBadge"),
      rel("partner_work", "partner_id", "partnerWorkRow"),
    ],
    unlinks: [rel("bank_transactions", "partner_id", "bankTransaction"), rel("partner_statements", "partner_id", "statement")],
    blockers: [rel("invoices", "partner_id", "invoice")],
  },

  depots: {
    noun: "depot",
    idKind: "text",
    area: "partners",
    fields: {
      city: text(80, { required: true }),
      district: text(80, { required: true }),
      shift_times: text(80, { required: true }),
      shift_window: text(80, { required: true }),
      contact: text(120),
    },
    cascades: [
      rel("placements", "depot_id", "placement"),
      rel("partner_requests", "depot_id", "partnerRequest"),
      rel("roster_days", "depot_id", "rosterDay"),
      rel("timesheets", "depot_id", "timesheet"),
    ],
    unlinks: [
      rel("shifts", "depot_id", "shift"),
      rel("partner_work", "depot_id", "partnerWorkRow"),
      rel("vehicle_assignments", "depot_id", "vehicleAssignment"),
    ],
  },

  partner_requests: {
    noun: "partnerRequest",
    idKind: "uuid",
    area: "planning",
    fields: {
      starts_on: date({ required: true }),
      needed: int(0, 500, { required: true }),
      filled: int(0, 500, { required: true }),
    },
  },

  vehicles: {
    noun: "vehicle",
    idKind: "uuid",
    area: "fleet",
    fields: {
      plate: text(12, {
        required: true,
        upper: true,
        pattern: { re: "^[A-Z0-9]+$", message: "plate" },
      }),
      make: text(40),
      model: text(60),
      vehicle_class: select(VEHICLE_CLASS, { required: false }),
      build_year: int(1980, 2100),
      apk_expires_on: date(),
      rvv_permit_until: date(),
      ownership: select(["Owned", "Leased", "Rented", "Partner"], { required: false }),
      provider: text(80),
      rent_per_month: money(),
      rent_until: date(),
      insurer: text(80),
      status: select(["Active", "Off road", "Returned", "Sold"]),
      notes: note(),
    },
    cascades: [rel("vehicle_assignments", "vehicle_id", "assignment")],
    unlinks: [rel("fuel_cards", "vehicle_id", "fuelCard"), rel("driver_charges", "vehicle_id", "deduction")],
  },

  vehicle_assignments: {
    noun: "assignment",
    idKind: "uuid",
    area: "fleet",
    fields: {
      route: text(40),
      starts_on: date({ required: true }),
      ends_on: date({ notBefore: "starts_on" }),
    },
  },

  fuel_card_assignments: {
    noun: "fuelCardPeriod",
    idKind: "uuid",
    area: "fleet",
    fields: {
      starts_on: date({ required: true }),
      ends_on: date({ notBefore: "starts_on" }),
    },
  },

  fuel_cards: {
    noun: "fuelCard",
    idKind: "uuid",
    area: "fleet",
    fields: {
      provider: text(60),
      card_last4: text(4, { required: true, pattern: { re: "^[0-9]{4}$", message: "last4Digits" } }),
      issued_on: date(),
      returned_on: date({ notBefore: "issued_on" }),
      status: select(["Active", "Blocked", "Returned"]),
      notes: note(),
    },
    cascades: [rel("fuel_card_assignments", "card_id", "fuelCardPeriod")],
  },

  driver_charges: {
    noun: "deduction",
    idKind: "uuid",
    area: "deductions",
    fields: {
      kind: select(["Traffic fine", "Damage", "Equipment", "Uniform", "Other"]),
      occurred_on: date(),
      amount: money({ required: true, min: 0.01 }),
      admin_fee: money({ max: 1000 }),
      description: text(300),
      location: text(120),
      reference: text(60),
      plate: text(12, { upper: true }),
      status: select(["Open", "Deducting", "Settled", "Waived", "Disputed"]),
      recorded_on: date(),
      settled_on: date(),
      due_on: date(),
    },
    cascades: [rel("driver_charge_payments", "charge_id", "instalment")],
  },

  leave_taken: {
    noun: "leaveRecord",
    idKind: "uuid",
    area: "leave",
    fields: {
      kind: select(["Holiday", "ATV"]),
      hours: { kind: "number", min: -500, max: 500, required: true },
    },
  },

  leave_balances: {
    noun: "leaveBalance",
    idKind: "uuid",
    area: "leave",
    fields: {
      entitled_hours: { kind: "number", min: 0, max: 1000, required: true },
      carried_over_hours: { kind: "number", min: -1000, max: 1000, required: true },
      adjustment_hours: { kind: "number", min: -1000, max: 1000, required: true },
      note: note(),
    },
  },

  bank_transactions: {
    noun: "bankTransaction",
    idKind: "uuid",
    area: "bank",
    fields: {
      description: text(500),
      period_end: date(),
    },
  },

  partner_work: {
    noun: "partnerWorkRow",
    idKind: "uuid",
    area: "partner_work",
    fields: {
      work_date: date({ required: true }),
      route: text(40),
      driver_name: text(120),
      activity: text(120),
      vehicle_class: select(VEHICLE_CLASS, { required: false }),
      break_minutes: int(0, 600),
      hours: { kind: "number", min: 0, max: 24 },
      stops: int(),
      stops_delivered: int(),
      stops_billable: int(),
      quantity: { kind: "number", min: 0, max: 1_000_000 },
      rate: money(),
      amount: money({ min: -10_000_000 }),
      note: note(),
    },
  },

  shifts: {
    noun: "shift",
    idKind: "uuid",
    area: "hours",
    fields: {
      work_date: date({ required: true }),
      route: text(40),
      vehicle_class: select(VEHICLE_CLASS, { required: false }),
      break_minutes: int(0, 600, { required: true }),
      hours: { kind: "number", min: 0, max: 24 },
      note: note(),
    },
  },

  timesheets: {
    noun: "timesheet",
    idKind: "uuid",
    area: "hours",
    fields: {},
  },

  invoices: {
    noun: "invoice",
    idKind: "uuid",
    area: "invoicing",
    fields: {
      number: text(40, { required: true }),
      period: text(60, { required: true }),
      amount: money({ required: true, min: -10_000_000 }),
      issued_on: date(),
      due_on: date({ notBefore: "issued_on" }),
      paid_on: date(),
      status: select(["draft", "sent", "paid"]),
    },
    unlinks: [rel("bank_transactions", "invoice_id", "bankTransaction")],
  },

  partner_statements: {
    noun: "statement",
    idKind: "uuid",
    area: "invoicing",
    fields: {
      invoice_number: text(60),
      invoice_date: date(),
      period_start: date(),
      period_end: date({ notBefore: "period_start" }),
      notes: note(),
    },
    cascades: [rel("partner_statement_routes", "statement_id", "route")],
    unlinks: [rel("partner_work", "statement_id", "partnerWorkRow")],
  },

  driver_contracts: {
    noun: "contract",
    idKind: "uuid",
    area: "contracts",
    fields: {
      employer: text(80, { required: true }),
      contract_type: select(["Agency", "Fixed-term", "Permanent", "On call"]),
      hours_per_week: { kind: "number", min: 0, max: 60 },
      starts_on: date({ required: true }),
      ends_on: date({ notBefore: "starts_on" }),
      notes: note(),
    },
  },

  driver_housing: {
    noun: "housingRecord",
    idKind: "uuid",
    area: "contracts",
    fields: {
      location: text(200),
      starts_on: date({ required: true }),
      ends_on: date({ notBefore: "starts_on" }),
      weekly_cost: money(),
      note: note(),
    },
  },

  driver_items: {
    noun: "issuedItem",
    idKind: "uuid",
    area: "fleet",
    fields: {
      item: select(["Rain jacket", "Winter jacket", "T-shirt", "Sweater", "Trousers", "Vest", "Safety shoes", "Scanner", "Other"]),
      size: text(20),
      quantity: int(1, 100, { required: true }),
      issued_on: date(),
      returned_on: date({ notBefore: "issued_on" }),
      deposit: money(),
      charged: money(),
      notes: note(),
    },
  },

  driver_external_ids: {
    noun: "linkedSystemId",
    idKind: "uuid",
    area: "drivers",
    fields: {
      external_id: text(80, { required: true }),
    },
  },

  payroll_periods: {
    noun: "payrollPeriod",
    idKind: "uuid",
    area: "payroll",
    fields: {
      employer: text(80, { required: true }),
      adp_client_number: text(40),
      starts_on: date({ required: true }),
      ends_on: date({ required: true, notBefore: "starts_on" }),
      status: select(["Open", "Exported", "Closed"]),
    },
    cascades: [rel("payroll_lines", "period_id", "payrollLine")],
  },

  team_members: {
    noun: "teamMember",
    idKind: "uuid",
    area: null,
    fields: {
      full_name: text(120, { required: true }),
      active: { kind: "bool" },
    },
  },
} satisfies Record<string, TableDef>;

export type TableKey = keyof typeof TABLES;

export const isTableKey = (key: string): key is TableKey => Object.hasOwn(TABLES, key);

export const tableDef = (key: string): TableDef | null => (isTableKey(key) ? (TABLES as Record<TableKey, TableDef>)[key] : null);

/** A field of a table with its label in the language of `t`; null when the table has no such field. */
export function fieldDef(t: TableTexts, table: TableKey, field: string): FieldDef | null {
  const fields = (TABLES as Record<TableKey, TableDef>)[table].fields;
  if (!Object.hasOwn(fields, field)) return null;
  return { ...fields[field], label: (t.fields[table] as Record<string, string>)[field] ?? field };
}

/** The words for a table's rows in the language of `t`. */
export const nounOf = (t: TableTexts, def: TableDef | Related): Noun => t.nouns[def.noun];

/** The delete confirmation's extra sentence for a table, if it has one. */
export const deleteNote = (t: TableTexts, table: TableKey): string | null => (t.notes as Partial<Record<TableKey, string>>)[table] ?? null;

/** A label inside a sentence: "Ends on" → "ends on", but "APK until" stays. */
export const lowerLabel = (label: string) => (/^[A-Z]{2}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1));

// Compile-time checks: every field of every table has a label, and every note belongs to a table.
type Assert<T extends true> = T;
type Labelled = { [K in TableKey]: { [F in keyof (typeof TABLES)[K]["fields"]]: string } };
export type LabelsCovered = Assert<TableTexts["fields"] extends Labelled ? true : false>;
export type NotesKnown = Assert<keyof TableTexts["notes"] extends TableKey ? true : false>;
