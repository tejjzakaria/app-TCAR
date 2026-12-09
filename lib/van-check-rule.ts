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
