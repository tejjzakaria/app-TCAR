"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type CSSProperties } from "react";
import { Icon } from "@/components/Icon";
import { Select } from "@/components/Select";
import { num as fmtNum, parseNum } from "@/lib/dates";
import { RATES } from "@/lib/driver-pay";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { RateKey, Rates } from "@/lib/statement-pay";
import { toast } from "@/lib/toast";
import { savePartnerRates } from "./actions";
import type { RateSet } from "./view";

const COIN =
  "M12 2a10 10 0 100 20 10 10 0 000-20zM15 8.5c-.6-.9-1.7-1.5-3-1.5-2 0-3.5 1.6-3.5 5s1.5 5 3.5 5c1.3 0 2.4-.6 3-1.5M7 10.5h6M7 13.5h6";

const show = (v: number | null) => (v === null ? "" : fmtNum(v, 3, 2));
/** A rate as typed: null when empty, NaN when not valid. */
function read(s: string): number | null {
  if (!s.trim()) return null;
  const v = parseNum(s);
  if (v === null || v < 0 || v > 1000) return NaN;
  return Math.round(v * 1000) / 1000;
}

/** "2026-12-01" plus n months. */
function addMonth(first: string, n: number) {
  const d = new Date(Date.UTC(+first.slice(0, 4), +first.slice(5, 7) - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

/**
 * The set that applies in a month: the newest dated on or before it. Sets come
 * newest first, and the first set ever also covers the months before it.
 */
export const setOn = (sets: RateSet[], month: string) => sets.find((s) => s.from <= month) ?? sets[sets.length - 1] ?? null;
/** True for the partner's first set, which has no start for the months before it. */
export const isFirstSet = (sets: RateSet[], set: RateSet | null) => set !== null && set === sets[sets.length - 1];

const textsOf = (rates: Rates | undefined) =>
  Object.fromEntries(RATES.map((k) => [k, show(rates?.[k] ?? null)])) as Record<RateKey, string>;

type Props = {
  open: boolean;
  partner: { id: string; name: string };
  sets: RateSet[];
  /** The rates in the words of the partner's latest statement, where it has them. */
  labels: Partial<Record<RateKey, string>>;
  today: string;
  editable: boolean;
  /** Why the rates cannot be changed, when the database is not ready for them. */
  note?: string;
  onClose: () => void;
};

/** A partner's standard driver rates: see them, or set them from a month on. */
export function RatesDialog({ open, partner, sets, labels, today, editable, note, onClose }: Props) {
  const t = useT("partners").rates;
  const f = useFormat();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [saving, startSave] = useTransition();

  const thisMonth = `${today.slice(0, 7)}-01`;
  const [month, setMonth] = useState(thisMonth);
  const [texts, setTexts] = useState(() => textsOf(setOn(sets, thisMonth)?.rates));
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  // Each opening starts from the rates that apply this month.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setMonth(thisMonth);
      setTexts(textsOf(setOn(sets, thisMonth)?.rates));
      setTouched(false);
    }
  }

  const values = Object.fromEntries(RATES.map((k) => [k, read(texts[k])])) as Record<RateKey, number | null>;
  const invalid = RATES.some((k) => Number.isNaN(values[k]));
  const applying = setOn(sets, month);
  // The rates the partner's statements have lines for come first, in their words.
  const named = RATES.filter((k) => labels[k]);
  const others = RATES.filter((k) => !labels[k]);

  // A year back to three months ahead.
  const months = Array.from({ length: 16 }, (_, i) => addMonth(thisMonth, 3 - i));

  function pickMonth(m: string) {
    setMonth(m);
    // Untouched boxes follow the month picked.
    if (!touched) setTexts(textsOf(setOn(sets, m)?.rates));
  }

  function save() {
    if (invalid) {
      toast({ text: t.invalid, tone: "crit" });
      return;
    }
    startSave(async () => {
      const res = await savePartnerRates({ partnerId: partner.id, validFrom: month, rates: values });
      if (!res.ok) {
        toast({ text: res.error, tone: "crit" });
        return;
      }
      toast({ text: t.saved(partner.name) });
      onClose();
      router.refresh();
    });
  }

  const btn: CSSProperties = {
    height: 40,
    padding: "0 16px",
    borderRadius: 12,
    font: `600 14px ${F.body}`,
    cursor: "pointer",
  };

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        width: "min(560px, calc(100vw - 32px))",
        margin: "auto",
        padding: 0,
        border: "1px solid var(--glass-line)",
        borderRadius: 24,
        background: "var(--menu)",
        color: "var(--text)",
        boxShadow: "0 40px 90px -30px rgba(6,40,20,.55)",
        font: `400 14px ${F.body}`,
      }}
    >
      <div style={{ padding: "24px 24px 18px", display: "grid", gap: 16 }}>
        <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
          <span
            aria-hidden="true"
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              flex: "none",
              display: "grid",
              placeItems: "center",
              background: "var(--tint)",
              color: "var(--green)",
            }}
          >
            <Icon d={COIN} size={20} />
          </span>
          <div style={{ minWidth: 0 }}>
            <h2 id={titleId} style={{ margin: "2px 0 6px", font: `700 18px ${F.display}`, letterSpacing: "-.015em" }}>
              {t.dialogTitle(partner.name)}
            </h2>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--muted)" }}>{t.intro}</p>
            {note && <p style={{ margin: "8px 0 0", fontSize: 13, fontWeight: 600, color: "var(--warn)" }}>{note}</p>}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12, alignItems: "end" }}>
          <div style={{ display: "grid", gap: 4 }}>
            <span style={{ fontSize: 12, color: "var(--text2)" }}>{t.validFrom}</span>
            <Select
              ariaLabel={t.validFrom}
              height={40}
              value={month}
              disabled={!editable}
              onChange={pickMonth}
              options={months.map((m) => ({ value: m, label: f.month(m.slice(0, 7)) }))}
            />
          </div>
          <span style={{ fontSize: 12, color: "var(--muted)", paddingBottom: 10 }}>
            {applying
              ? isFirstSet(sets, applying)
                ? t.firstSet(f.date(applying.from))
                : `${t.title} ${t.from(f.date(applying.from))}. ${t.validFromNote}`
              : `${t.none}. ${t.firstNote}`}
          </span>
        </div>

        {[named, others].map((keys, i) =>
          keys.length ? (
            <div key={i} style={{ display: "grid", gap: 8 }}>
              {i === 1 && named.length > 0 && <b style={{ fontSize: 13 }}>{t.otherRates}</b>}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 12 }}>
                {keys.map((k) => {
                  const bad = Number.isNaN(values[k]);
                  return (
                    <label key={k} style={{ display: "grid", gap: 4 }}>
                      <span style={{ fontSize: 12, color: "var(--text2)" }}>{labels[k] ?? t.fields[k]}</span>
                      <span style={{ position: "relative", display: "block" }}>
                        <span
                          style={{
                            position: "absolute",
                            left: 12,
                            top: "50%",
                            transform: "translateY(-50%)",
                            fontSize: 13,
                            color: "var(--muted)",
                          }}
                        >
                          €
                        </span>
                        <input
                          className="fld"
                          aria-label={labels[k] ?? t.fields[k]}
                          inputMode="decimal"
                          readOnly={!editable}
                          aria-invalid={bad || undefined}
                          value={texts[k]}
                          placeholder="—"
                          onChange={(e) => {
                            setTouched(true);
                            setTexts((x) => ({ ...x, [k]: e.target.value }));
                          }}
                          style={{
                            height: 40,
                            width: "100%",
                            textAlign: "right",
                            fontVariantNumeric: "tabular-nums",
                            paddingLeft: 26,
                            borderColor: bad ? "var(--err)" : undefined,
                            color: bad ? "var(--crit)" : undefined,
                            background: editable ? undefined : "transparent",
                          }}
                        />
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null,
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, padding: "0 24px 22px" }}>
        <button
          type="button"
          className="btn2"
          onClick={onClose}
          style={{ ...btn, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)" }}
        >
          {t.close}
        </button>
        {editable && (
          <button
            type="button"
            className="btnl"
            onClick={save}
            disabled={saving || invalid}
            style={{
              ...btn,
              border: 0,
              background: "var(--btn)",
              color: "#FFFFFF",
              opacity: saving || invalid ? 0.5 : 1,
              cursor: saving || invalid ? "default" : "pointer",
            }}
          >
            {t.save}
          </button>
        )}
      </div>
    </dialog>
  );
}
