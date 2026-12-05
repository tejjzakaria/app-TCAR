/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * What each team member may see and do, per area of the portal. Set per
 * person in Settings → Team. The same levels are enforced by the database
 * (private.may in supabase/migrations/20261205280000_member_permissions.sql),
 * so keep the area keys in step with it.
 *
 * Levels: 0 no access · 1 view · 2 edit (add and change) · 3 edit and delete.
 * Full access passes every check and also manages the team.
 */

export type Level = 0 | 1 | 2 | 3;

export const LEVEL_LABEL: Record<Level, string> = { 0: "No access", 1: "View", 2: "Edit", 3: "Edit + delete" };

export type AreaGroup = "People" | "Operations" | "Finance" | "System";

export type AreaDef = {
  key: string;
  label: string;
  group: AreaGroup;
  /** The levels that mean something here (No access is always possible). */
  levels: readonly Level[];
  /** One line under the area name in the permissions editor. */
  hint: string;
};

export const AREAS = [
  {
    key: "drivers",
    label: "Drivers",
    group: "People",
    levels: [1, 2, 3],
    hint: "Driver list and profiles. Edit + delete also clears review flags. Names stay visible on other pages.",
  },
  {
    key: "private",
    label: "Private details",
    group: "People",
    levels: [1, 2],
    hint: "BSN, IBAN, ID number and address. View reveals them (every reveal is logged).",
  },
  { key: "applications", label: "Applications", group: "People", levels: [1, 2, 3], hint: "Applications from the website." },
  {
    key: "documents",
    label: "Documents",
    group: "People",
    levels: [1, 2, 3],
    hint: "View: the list and expiry dates. Edit: also open, upload and change the files.",
  },
  { key: "contracts", label: "Contracts & housing", group: "People", levels: [1, 2, 3], hint: "Employment contracts and housing." },
  { key: "leave", label: "Leave", group: "People", levels: [1, 2, 3], hint: "Holiday and ATV balances." },
  { key: "planning", label: "Planning", group: "Operations", levels: [1, 2, 3], hint: "The roster and partner requests." },
  { key: "placements", label: "Placements", group: "Operations", levels: [1, 2, 3], hint: "Which driver works where." },
  {
    key: "partners",
    label: "Partners & depots",
    group: "Operations",
    levels: [1, 2, 3],
    hint: "Partner companies and depots. Names stay visible on other pages.",
  },
  { key: "fleet", label: "Fleet & equipment", group: "Operations", levels: [1, 2, 3], hint: "Vehicles, fuel cards and equipment." },
  { key: "hours", label: "Hours", group: "Finance", levels: [1, 2, 3], hint: "Timesheets and imported shifts." },
  { key: "partner_work", label: "Partner work", group: "Finance", levels: [1, 2, 3], hint: "Work lines from partner statements." },
  { key: "invoicing", label: "Invoicing", group: "Finance", levels: [1, 2, 3], hint: "Invoices and partner statements." },
  { key: "deductions", label: "Deductions", group: "Finance", levels: [1, 2, 3], hint: "Fines, damage and other deductions." },
  { key: "payroll", label: "Payroll", group: "Finance", levels: [1, 2, 3], hint: "Pay periods, pay lines and pay codes." },
  { key: "bank", label: "Bank", group: "Finance", levels: [1, 2, 3], hint: "Bank transactions." },
  { key: "reports", label: "Reports", group: "Finance", levels: [1], hint: "Monthly reports and partner retention." },
  { key: "company", label: "Company details", group: "System", levels: [2], hint: "Name, KVK, address and payment term on invoices." },
  { key: "logs", label: "Activity log", group: "System", levels: [1], hint: "Who did what, and when." },
] as const satisfies readonly AreaDef[];

export type AreaKey = (typeof AREAS)[number]["key"];
export type Access = Partial<Record<AreaKey, Level>>;

/** The parts of the signed-in person that decide what they may do. */
export type Permissions = { fullAccess: boolean; access: Access };

const AREA_KEYS = new Set<string>(AREAS.map((a) => a.key));

/** Whether this person reaches the level in the area (full access always does). */
export function may(p: Permissions | null | undefined, area: AreaKey, level: Level = 1): boolean {
  if (!p) return false;
  return p.fullAccess || (p.access[area] ?? 0) >= level;
}

/** Reads stored access (jsonb) safely: unknown areas and odd values are dropped. */
export function readAccess(raw: unknown): Access {
  const out: Access = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const area = AREAS.find((a) => a.key === k);
    const n = Number(v);
    if (!area || !Number.isInteger(n) || n <= 0) continue;
    // A level the area doesn't offer drops to the nearest one it does.
    const allowed = (area.levels as readonly number[]).filter((l) => l <= n);
    if (allowed.length) out[area.key] = Math.max(...allowed) as Level;
  }
  return out;
}

/** Checked input from the permissions editor: only known areas and offered levels. */
export function cleanAccess(raw: unknown): Access | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Access = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!AREA_KEYS.has(k)) return null;
    const area = AREAS.find((a) => a.key === k)!;
    if (v === 0) continue;
    if (typeof v !== "number" || !(area.levels as readonly number[]).includes(v)) return null;
    out[area.key] = v as Level;
  }
  return out;
}

/** Starting points for a new set of permissions (what the old roles could do). */
export const TEMPLATES: { name: string; text: string; access: Access }[] = [
  {
    name: "HR",
    text: "Drivers, private details, documents, applications, contracts and leave.",
    access: {
      drivers: 3,
      private: 2,
      applications: 3,
      documents: 3,
      contracts: 3,
      leave: 3,
      planning: 1,
      placements: 3,
      partners: 1,
      fleet: 1,
      hours: 1,
      deductions: 1,
      payroll: 1,
    },
  },
  {
    name: "Recruiter",
    text: "Applications, new drivers, documents and placements.",
    access: { drivers: 2, applications: 3, documents: 3, planning: 2, placements: 3, partners: 1, fleet: 1, hours: 1 },
  },
  {
    name: "Planner",
    text: "Planning, placements, partners, fleet and hours.",
    access: { drivers: 1, documents: 1, planning: 3, placements: 3, partners: 2, fleet: 3, hours: 2 },
  },
  {
    name: "Finance",
    text: "Hours, invoicing, partner work, deductions, payroll, bank and reports.",
    access: {
      drivers: 1,
      private: 1,
      documents: 1,
      contracts: 1,
      leave: 3,
      planning: 1,
      placements: 1,
      partners: 1,
      fleet: 2,
      hours: 3,
      partner_work: 3,
      invoicing: 3,
      deductions: 3,
      payroll: 3,
      bank: 3,
      reports: 1,
      company: 2,
    },
  },
];

/** A short line for the team list: "Full access", "No access" or "7 areas · 3 can edit". */
export function accessSummary(p: Permissions): string {
  if (p.fullAccess) return "Full access";
  const levels = Object.values(p.access).filter((l): l is Level => !!l);
  if (!levels.length) return "No access";
  const edit = levels.filter((l) => l >= 2).length;
  return `${levels.length} ${levels.length === 1 ? "area" : "areas"}${edit ? ` · edits ${edit}` : " · view only"}`;
}
