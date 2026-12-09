"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, type CSSProperties, type ReactNode } from "react";
import { Checkbox } from "@/components/Choice";
import { Icon, ICONS } from "@/components/Icon";
import { describeVanCheckRule, VanCheckRuleEditor } from "@/components/VanCheckRuleEditor";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import {
  PHOTO_ITEMS,
  sameVanCheckRule,
  vanCheckRuleJson,
  type VanCheckItem,
  type VanCheckOverrides,
  type VanCheckRule,
  type VanCheckRules,
} from "@/lib/van-check-rule";

/** A row of the editor: one item, or "photos" for all six photos at once. */
type RowKey = VanCheckItem | "photos";

const group: CSSProperties = { display: "flex", flexDirection: "column", gap: 8 };
const rowBox: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 12,
  padding: "10px 12px",
  borderRadius: 12,
  background: "var(--head)",
};
const linkBtn: CSSProperties = { border: 0, padding: 0, background: "transparent", color: "var(--green)", font: `600 13px ${F.body}`, cursor: "pointer" };

const allSame = (rules: (VanCheckRule | undefined)[]) =>
  rules.every((r) => (r === undefined) === (rules[0] === undefined) && (!r || !rules[0] || sameVanCheckRule(r, rules[0])));

/**
 * When the driver app asks for each step of the van check: the QR scan, each
 * of the six photos (or all six with one rule) and the damage question.
 *
 * Without `base` (Settings → Van check) every item has a rule and `value`
 * holds them all. With `base` (a driver's own rules on the driver page) an
 * item follows the company's rule in `base` unless it is in `value`.
 */
export function VanCheckRulesEditor({
  value,
  onChange,
  base,
  disabled,
  idPrefix,
}: {
  value: VanCheckOverrides;
  onChange: (next: VanCheckOverrides) => void;
  base?: VanCheckRules;
  disabled?: boolean;
  idPrefix: string;
}) {
  const t = useT("settings").vanCheck;
  const tv = useT("driver").appPanel.vanRule;
  // One rule for all six photos while they are the same (a driver: all own, or all the company's).
  const [same, setSame] = useState(() => allSame(PHOTO_ITEMS.map((k) => value[k])) && (!base || allSame(PHOTO_ITEMS.map((k) => base[k]))));
  const [open, setOpen] = useState<RowKey | null>(null);

  const ruleOf = (k: VanCheckItem): VanCheckRule | undefined => value[k] ?? base?.[k];
  const itemsOf = (k: RowKey): VanCheckItem[] => (k === "photos" ? [...PHOTO_ITEMS] : [k]);

  const setRule = (k: RowKey, rule: VanCheckRule) => {
    const next = { ...value };
    for (const i of itemsOf(k)) next[i] = rule;
    onChange(next);
  };
  const setOwn = (k: RowKey, own: boolean) => {
    const next = { ...value };
    for (const i of itemsOf(k)) {
      if (own) next[i] = value[i] ?? base?.[i];
      else delete next[i];
    }
    onChange(next);
    if (!own && open === k) setOpen(null);
  };

  const row = (k: RowKey, name: string): ReactNode => {
    const first = itemsOf(k)[0];
    const rule = ruleOf(first);
    const own = !base || itemsOf(k).every((i) => value[i] !== undefined);
    const valid = rule ? vanCheckRuleJson(rule) !== null : false;
    const editing = open === k && own && rule;
    return (
      <div key={k} style={rowBox}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 200px", minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>{name}</div>
            <div style={{ fontSize: 12, color: valid ? "var(--muted)" : "var(--crit)", marginTop: 2 }}>
              {!rule ? "–" : valid ? describeVanCheckRule(rule, t) : t.invalid}
              {base && !own ? ` · ${tv.company}` : ""}
            </div>
          </div>
          {base && (
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, cursor: disabled ? "default" : "pointer" }}>
              <input
                type="checkbox"
                checked={own}
                disabled={disabled}
                onChange={(e) => setOwn(k, e.target.checked)}
                style={{ width: 16, height: 16, margin: 0, accentColor: "var(--btn)" }}
              />
              {tv.useOwn}
            </label>
          )}
          {own && !disabled && (
            <button type="button" style={linkBtn} aria-expanded={Boolean(editing)} onClick={() => setOpen(editing ? null : k)}>
              {editing ? t.close : t.change}
            </button>
          )}
        </div>
        {editing && (
          <VanCheckRuleEditor idPrefix={`${idPrefix}-${k}`} label={t.when} value={rule} disabled={disabled} onChange={(next) => setRule(k, next)} />
        )}
      </div>
    );
  };

  const head = (icon: string, title: string, hint: string) => (
    <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
      <Icon d={icon} size={16} style={{ flex: "none", marginTop: 2, color: "var(--green)" }} />
      <div>
        <div style={{ fontSize: 14, fontWeight: 700 }}>{title}</div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{hint}</div>
      </div>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={group}>
        {head(ICONS.qr, t.steps.qr, t.stepHints.qr)}
        {row("qr", t.items.qr)}
      </div>

      <div style={group}>
        {head(ICONS.camera, t.steps.photos, t.stepHints.photos)}
        <Checkbox
          checked={same}
          disabled={disabled}
          label={t.samePhotos}
          onChange={(on) => {
            setSame(on);
            setOpen(null);
            if (!on) return;
            // One rule for all six: the first photo's (own or the company's).
            const firstOwn = value[PHOTO_ITEMS[0]];
            const next = { ...value };
            for (const i of PHOTO_ITEMS) {
              if (base && firstOwn === undefined) delete next[i];
              else next[i] = firstOwn ?? base?.[i] ?? next[i];
            }
            onChange(next);
          }}
        />
        {same ? row("photos", t.allPhotos) : PHOTO_ITEMS.map((k) => row(k, t.items[k]))}
      </div>

      <div style={group}>
        {head(ICONS.warn, t.steps.damage, t.stepHints.damage)}
        {row("damage", t.items.damage)}
      </div>
    </div>
  );
}
