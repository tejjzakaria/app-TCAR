/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * When the driver app asks for the six van photos. The QR scan is on every
 * shift; the photos follow this rule (company_settings.van_check_rule, or a
 * driver's own drivers.van_check_rule). The database decides with it
 * (private.van_photos_reason, migration 20261209120000_van_check_rule).
 */

export type VanCheckMode = "weekdays" | "every_days" | "every_shift" | "never";
export const VAN_CHECK_MODES: VanCheckMode[] = ["weekdays", "every_days", "every_shift", "never"];

export type VanCheckRule = {
  mode: VanCheckMode;
  /** ISO weekdays, 1 = Monday. Used with "weekdays". */
  weekdays: number[];
  /** Used with "every_days": at least once every so many days. */
  days: number;
  /** Also when the van differs from the one at the last check with photos ("weekdays" and "every_days"). */
  onVanChange: boolean;
};

/** Why the photos are asked on a shift (van_checks.photos_reason). */
export type PhotosReason = "every_shift" | "first" | "asked" | "van_changed" | "schedule";

/** Weekly on Monday, and when the van changed. */
export const DEFAULT_VAN_CHECK_RULE: VanCheckRule = { mode: "weekdays", weekdays: [1], days: 7, onVanChange: true };

export const MAX_EVERY_DAYS = 60;

/** Whether the rule looks at the van (and so shows the "van changed" choice). */
export const usesVanChange = (mode: VanCheckMode) => mode === "weekdays" || mode === "every_days";

/** A rule as stored, or null when there is none or it is not one. */
export function readVanCheckRule(raw: unknown): VanCheckRule | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const mode = r.mode;
  if (typeof mode !== "string" || !(VAN_CHECK_MODES as string[]).includes(mode)) return null;
  const weekdays = Array.isArray(r.weekdays)
    ? [...new Set(r.weekdays.filter((d): d is number => Number.isInteger(d) && (d as number) >= 1 && (d as number) <= 7))].sort((a, b) => a - b)
    : [];
  const days = Number.isInteger(r.days) && (r.days as number) >= 1 && (r.days as number) <= MAX_EVERY_DAYS ? (r.days as number) : DEFAULT_VAN_CHECK_RULE.days;
  return {
    mode: mode as VanCheckMode,
    weekdays: weekdays.length ? weekdays : DEFAULT_VAN_CHECK_RULE.weekdays,
    days,
    onVanChange: typeof r.on_van_change === "boolean" ? r.on_van_change : false,
  };
}

/**
 * A rule sent by the browser, checked, in the shape the database stores; or
 * null when it is not a valid rule (no weekday, days out of range).
 */
export function vanCheckRuleJson(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== "object") return null;
  const r = input as Partial<VanCheckRule>;
  switch (r.mode) {
    case "every_shift":
    case "never":
      return { mode: r.mode };
    case "weekdays": {
      if (!Array.isArray(r.weekdays)) return null;
      const days = [...new Set(r.weekdays)].sort((a, b) => a - b);
      if (!days.length || days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) return null;
      return { mode: "weekdays", weekdays: days, on_van_change: r.onVanChange === true };
    }
    case "every_days": {
      const n = Number(r.days);
      if (!Number.isInteger(n) || n < 1 || n > MAX_EVERY_DAYS) return null;
      return { mode: "every_days", days: n, on_van_change: r.onVanChange === true };
    }
    default:
      return null;
  }
}

export function sameVanCheckRule(a: VanCheckRule, b: VanCheckRule): boolean {
  return JSON.stringify(vanCheckRuleJson(a)) === JSON.stringify(vanCheckRuleJson(b));
}

// ── A rule per step (migration 20261209160000_van_check_steps) ──────────────

/**
 * The steps of the van check that each have their own rule: the QR scan, each
 * of the six photos, and the damage question (as in the database).
 */
export const VAN_CHECK_ITEMS = ["qr", "front", "back", "left", "right", "interior", "dashboard", "damage"] as const;
export type VanCheckItem = (typeof VAN_CHECK_ITEMS)[number];

/** The six photos among the items, in the order the app asks for them. */
export const PHOTO_ITEMS = ["front", "back", "left", "right", "interior", "dashboard"] as const satisfies readonly VanCheckItem[];

/**
 * Why an item is asked on a shift: as for the photos, plus "no_van" (QR scan
 * without a planned van) and "switched" (the driver switched to this van by
 * scanning it: every photo and the damage question, migration 20261210090000).
 */
export type ItemReason = PhotosReason | "no_van" | "switched";

/** A rule for every item (company_settings.van_check_rules). */
export type VanCheckRules = Record<VanCheckItem, VanCheckRule>;
/** A driver's own rules for some items (drivers.van_check_rules); the rest follow the company's. */
export type VanCheckOverrides = Partial<Record<VanCheckItem, VanCheckRule>>;

const EVERY_SHIFT: VanCheckRule = { ...DEFAULT_VAN_CHECK_RULE, mode: "every_shift" };

/** The QR scan every shift; the photos and the damage question weekly on Monday and when the van changed. */
export const DEFAULT_VAN_CHECK_RULES: VanCheckRules = {
  qr: EVERY_SHIFT,
  front: DEFAULT_VAN_CHECK_RULE,
  back: DEFAULT_VAN_CHECK_RULE,
  left: DEFAULT_VAN_CHECK_RULE,
  right: DEFAULT_VAN_CHECK_RULE,
  interior: DEFAULT_VAN_CHECK_RULE,
  dashboard: DEFAULT_VAN_CHECK_RULE,
  damage: DEFAULT_VAN_CHECK_RULE,
};

export const isVanCheckItem = (v: unknown): v is VanCheckItem => typeof v === "string" && (VAN_CHECK_ITEMS as readonly string[]).includes(v);

/** A driver's stored rules (only the items that are valid), or null when there are none. */
export function readVanCheckOverrides(raw: unknown): VanCheckOverrides | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: VanCheckOverrides = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const rule = isVanCheckItem(k) ? readVanCheckRule(v) : null;
    if (rule) out[k as VanCheckItem] = rule;
  }
  return Object.keys(out).length ? out : null;
}

/** The company's stored rules, every item filled (a missing one by the default), or null when there are none. */
export function readVanCheckRules(raw: unknown): VanCheckRules | null {
  const some = readVanCheckOverrides(raw);
  return some ? { ...DEFAULT_VAN_CHECK_RULES, ...some } : null;
}

/** The rules that count: the company's with a driver's own on top. */
export function mergeVanCheckRules(company: VanCheckRules, own: VanCheckOverrides | null): VanCheckRules {
  return { ...company, ...(own ?? {}) };
}

/**
 * Rules sent by the browser, checked, in the shape the database stores; or
 * null when one is not valid. `complete`: every item must be there (the
 * company's); else at least one (a driver's).
 */
export function vanCheckRulesJson(input: unknown, complete: boolean): Record<string, unknown> | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (!isVanCheckItem(k)) return null;
    const json = vanCheckRuleJson(v);
    if (!json) return null;
    out[k] = json;
  }
  if (complete && VAN_CHECK_ITEMS.some((i) => !(i in out))) return null;
  if (!Object.keys(out).length) return null;
  return out;
}

/** The items asked at the next check (drivers.van_check_asked); null: all of them. */
export function readAskedItems(raw: unknown): VanCheckItem[] | null {
  if (!Array.isArray(raw)) return null;
  const items = VAN_CHECK_ITEMS.filter((i) => raw.includes(i));
  return items.length ? items : null;
}
