"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { CSSProperties } from "react";
import { CheckChips, Checkbox, Segmented } from "@/components/Choice";
import { useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages";
import { MAX_EVERY_DAYS, usesVanChange, VAN_CHECK_MODES, type VanCheckMode, type VanCheckRule } from "@/lib/van-check-rule";

type VanCheckT = Messages<"settings">["vanCheck"];

/** The rule in one line: "Every Monday, and when the van changed". */
export function describeVanCheckRule(r: VanCheckRule, t: VanCheckT): string {
  const s = t.summary;
  if (r.mode === "every_shift") return s.every_shift;
  if (r.mode === "never") return s.never;
  const names = r.weekdays.map((d) => s.dayNames[d - 1]);
  const days = names.length > 1 ? `${names.slice(0, -1).join(", ")} ${s.and} ${names[names.length - 1]}` : (names[0] ?? "");
  const base = r.mode === "weekdays" ? s.weekdays(days) : s.every_days(r.days);
  return r.onVanChange ? base + s.vanChange : base;
}

const label: CSSProperties = { fontSize: 13, fontWeight: 600 };
const hint: CSSProperties = { fontSize: 12, color: "var(--muted)" };

/**
 * When the driver app asks for one step of the van check: weekly on chosen
 * days, every few days, every shift or never, and also when the van changed.
 * Settings → Van check, and a driver's own rules on the driver page.
 */
export function VanCheckRuleEditor({
  value,
  onChange,
  disabled,
  idPrefix,
  label: title,
}: {
  value: VanCheckRule;
  onChange: (next: VanCheckRule) => void;
  disabled?: boolean;
  /** Keeps the ids unique when the editor shows twice on a page. */
  idPrefix: string;
  /** What the mode choice is called (default "When"). */
  label?: string;
}) {
  const t = useT("settings").vanCheck;
  const set = (patch: Partial<VanCheckRule>) => onChange({ ...value, ...patch });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={label}>{title ?? t.when}</span>
        <Segmented
          label={title ?? t.when}
          value={value.mode}
          disabled={disabled}
          onChange={(v) => set({ mode: v as VanCheckMode })}
          options={VAN_CHECK_MODES.map((m) => ({ value: m, label: t.modes[m] }))}
        />
        <span style={hint}>{t.modeHints[value.mode]}</span>
      </div>

      {value.mode === "weekdays" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={label}>{t.onDays}</span>
          <CheckChips
            label={t.onDays}
            disabled={disabled}
            value={value.weekdays.map(String)}
            onChange={(v) => set({ weekdays: v.map(Number) })}
            options={t.dayChips.map((d, i) => ({ value: String(i + 1), label: d, hint: t.summary.dayNames[i] }))}
          />
        </div>
      )}

      {value.mode === "every_days" && (
        <label htmlFor={`${idPrefix}-days`} style={{ ...label, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {t.everyDays}
          <input
            id={`${idPrefix}-days`}
            className="fld"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_EVERY_DAYS}
            disabled={disabled}
            value={Number.isFinite(value.days) ? value.days : ""}
            onChange={(e) => set({ days: e.target.value === "" ? NaN : Number(e.target.value) })}
            style={{ width: 90 }}
          />
          <span style={{ fontWeight: 500 }}>{t.daysUnit(value.days)}</span>
        </label>
      )}

      {usesVanChange(value.mode) && (
        <Checkbox checked={value.onVanChange} disabled={disabled} onChange={(on) => set({ onVanChange: on })} label={t.vanChange} hint={t.vanChangeHint} />
      )}
    </div>
  );
}
