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

import type { Messages } from "@/lib/i18n/messages";

type AccessTexts = Messages<"access">;

export type Level = 0 | 1 | 2 | 3;

export type AreaGroup = "People" | "Operations" | "Finance" | "System";

/** Names, hints and level labels are texts: lib/i18n/{en,nl}/access.ts. */
export type AreaDef = {
  key: string;
  group: AreaGroup;
  /** The levels that mean something here (No access is always possible). */
  levels: readonly Level[];
};

export const AREAS = [
  { key: "drivers", group: "People", levels: [1, 2, 3] },
  { key: "private", group: "People", levels: [1, 2] },
  { key: "applications", group: "People", levels: [1, 2, 3] },
  { key: "documents", group: "People", levels: [1, 2, 3] },
  { key: "contracts", group: "People", levels: [1, 2, 3] },
  { key: "leave", group: "People", levels: [1, 2, 3] },
  { key: "planning", group: "Operations", levels: [1, 2, 3] },
  { key: "placements", group: "Operations", levels: [1, 2, 3] },
  { key: "partners", group: "Operations", levels: [1, 2, 3] },
  { key: "fleet", group: "Operations", levels: [1, 2, 3] },
  { key: "hours", group: "Finance", levels: [1, 2, 3] },
  { key: "partner_work", group: "Finance", levels: [1, 2, 3] },
  { key: "invoicing", group: "Finance", levels: [1, 2, 3] },
  { key: "deductions", group: "Finance", levels: [1, 2, 3] },
  { key: "payroll", group: "Finance", levels: [1, 2, 3] },
  { key: "bank", group: "Finance", levels: [1, 2, 3] },
  { key: "company", group: "System", levels: [2] },
  { key: "logs", group: "System", levels: [1] },
] as const satisfies readonly AreaDef[];

export type AreaKey = (typeof AREAS)[number]["key"];
export type Access = Partial<Record<AreaKey, Level>>;

/**
 * The parts of the signed-in person that decide what they may do.
 * planningDepots limits Planning to those depots; null or missing means every depot.
 */
export type Permissions = { fullAccess: boolean; access: Access; planningDepots?: string[] | null };

const AREA_KEYS = new Set<string>(AREAS.map((a) => a.key));

/** Whether this person reaches the level in the area (full access always does). */
export function may(p: Permissions | null | undefined, area: AreaKey, level: Level = 1): boolean {
  if (!p) return false;
  return p.fullAccess || (p.access[area] ?? 0) >= level;
}

/** The depots someone may plan, or null for every depot (full access always plans every depot). */
export function planningLimit(p: Permissions | null | undefined): string[] | null {
  if (!p || p.fullAccess || !p.planningDepots) return null;
  return p.planningDepots;
}

/** Whether this person reaches the Planning level at this depot. */
export function mayPlan(p: Permissions | null | undefined, depotId: string, level: Level = 1): boolean {
  if (!may(p, "planning", level)) return false;
  const limit = planningLimit(p);
  return !limit || limit.includes(depotId);
}

const DEPOT_ID = /^[a-z0-9_-]{1,40}$/;

/** Checked depot list from the permissions editor: null (every depot) or 1–200 depot ids. Undefined when invalid. */
export function cleanDepots(raw: unknown): string[] | null | undefined {
  if (raw === null) return null;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 200) return undefined;
  if (!raw.every((d) => typeof d === "string" && DEPOT_ID.test(d))) return undefined;
  return [...new Set(raw as string[])].sort();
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

/** Starting points for a new set of permissions (what the old roles could do). Names and descriptions: lib/i18n access.templates. */
export const TEMPLATES: { name: "HR" | "Recruiter" | "Planner" | "Finance"; access: Access }[] = [
  {
    name: "HR",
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
    access: { drivers: 2, applications: 3, documents: 3, planning: 2, placements: 3, partners: 1, fleet: 1, hours: 1 },
  },
  {
    name: "Planner",
    access: { drivers: 1, documents: 1, planning: 3, placements: 3, partners: 2, fleet: 3, hours: 2 },
  },
  {
    name: "Finance",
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
      company: 2,
    },
  },
];

/** A short line for the team list: "Full access", "No access" or "7 areas · edits 3". `t` is the access texts. */
export function accessSummary(p: Permissions, t: AccessTexts): string {
  if (p.fullAccess) return t.fullAccess;
  const levels = Object.values(p.access).filter((l): l is Level => !!l);
  if (!levels.length) return t.levels[0];
  return t.summary(levels.length, levels.filter((l) => l >= 2).length);
}
