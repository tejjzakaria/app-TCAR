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
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { savePartnerRates } from "./actions";
import type { StandardRate } from "./view";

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
 * A line's standard rate in a month: the newest dated on or before it. Rates
 * come newest first, and a line's first rate also covers the months before it.
 */
export function rateOn(rates: StandardRate[], line: string, month: string): StandardRate | null {
  const mine = rates.filter((r) => r.line === line);
  return mine.find((r) => r.from <= month) ?? mine[mine.length - 1] ?? null;
}

type Props = {
  open: boolean;
  partner: { id: string; name: string };
  standard: StandardRate[];
  /** The lines the partner's invoices have, by description, in their order. */
  lines: string[];
  today: string;
  editable: boolean;
  /** Why the rates cannot be changed, when the database is not ready for them. */
  note?: string;
  onClose: () => void;
};

/** A partner's standard driver rate for each line of its invoices: see them, or set them from a month on. */
export function RatesDialog({ open, partner, standard, lines, today, editable, note, onClose }: Props) {
  const t = useT("partners").rates;
  const f = useFormat();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [saving, startSave] = useTransition();

  // Every line the invoices have, then any with a rate but no longer on an invoice.
  const all = [...lines, ...standard.map((r) => r.line).filter((l, i, a) => !lines.includes(l) && a.indexOf(l) === i)];
  const textsFor = (month: string) => Object.fromEntries(all.map((l) => [l, show(rateOn(standard, l, month)?.rate ?? null)]));

  const thisMonth = `${today.slice(0, 7)}-01`;
  const [month, setMonth] = useState(thisMonth);
  const [texts, setTexts] = useState<Record<string, string>>(() => textsFor(thisMonth));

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
      setTexts(textsFor(thisMonth));
    }
  }

  const base = textsFor(month);
  const values = Object.fromEntries(all.map((l) => [l, read(texts[l] ?? "")]));
  const invalid = all.some((l) => Number.isNaN(values[l]));
  const changed = all.filter((l) => (texts[l] ?? "") !== base[l]);

  // A year back to three months ahead.
  const months = Array.from({ length: 16 }, (_, i) => addMonth(thisMonth, 3 - i));

  function pickMonth(m: string) {
    setMonth(m);
    // Lines not changed yet follow the month picked.
    const next = textsFor(m);
    setTexts((x) => Object.fromEntries(all.map((l) => [l, (x[l] ?? "") !== base[l] ? x[l] : next[l]])));
  }

  function save() {
    if (invalid) {
      toast({ text: t.invalid, tone: "crit" });
      return;
    }
    startSave(async () => {
      const res = await savePartnerRates({
        partnerId: partner.id,
        validFrom: month,
        rates: changed.map((l) => ({ line: l, rate: values[l] })),
      });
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
        width: "min(640px, calc(100vw - 32px))",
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
      <div style={{ padding: "24px 24px 18px", display: "grid", gap: 16, maxHeight: "calc(100vh - 160px)", overflowY: "auto" }}>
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
          <span style={{ fontSize: 12, color: "var(--muted)", paddingBottom: 6 }}>{t.validFromNote}</span>
        </div>

        {all.length === 0 ? (
          note ? null : (
            <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>{t.noLines}</p>
          )
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 12 }}>
            {all.map((l) => {
              const bad = Number.isNaN(values[l]);
              const from = rateOn(standard, l, month);
              return (
                <label key={l} style={{ display: "grid", gap: 4, alignContent: "start" }}>
                  <span style={{ fontSize: 12, color: "var(--text2)" }}>{l}</span>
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
                      aria-label={l}
                      inputMode="decimal"
                      readOnly={!editable}
                      aria-invalid={bad || undefined}
                      value={texts[l] ?? ""}
                      placeholder="—"
                      onChange={(e) => setTexts((x) => ({ ...x, [l]: e.target.value }))}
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
                  {from && from.from <= month && <span style={{ fontSize: 11, color: "var(--muted)" }}>{t.from(f.date(from.from))}</span>}
                </label>
              );
            })}
          </div>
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
            disabled={saving || invalid || changed.length === 0}
            style={{
              ...btn,
              border: 0,
              background: "var(--btn)",
              color: "#FFFFFF",
              opacity: saving || invalid || changed.length === 0 ? 0.5 : 1,
              cursor: saving || invalid || changed.length === 0 ? "default" : "pointer",
            }}
          >
            {t.save}
          </button>
        )}
      </div>
    </dialog>
  );
}
