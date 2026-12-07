"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Icon } from "@/components/Icon";
import { PartnerLogo } from "@/components/PartnerLogo";
import { Select } from "@/components/Select";
import { eur, num as fmtNum, parseNum } from "@/lib/dates";
import { COUNTS, RATES } from "@/lib/driver-pay";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import {
  addWork,
  enteredDiff,
  OFF,
  RATE_OF,
  statementPay,
  WORK,
  withEntered,
  type OffKey,
  type RateKey,
  type Work,
  type WorkKey,
} from "@/lib/statement-pay";
import { toast } from "@/lib/toast";
import styles from "../styles.module.css";
import { saveDriverCheck } from "./actions";
import type { DriverCheckData } from "./types";

// ── Numbers in boxes ──────────────────────────────────────────────────────

const INTS = new Set<string>(COUNTS);
const money = (v: number) => eur(v, 2);
/** Rates keep a third decimal when they have one (€ 0,125). */
const rateText = (v: number) => eur(v, Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? 3 : 2);
const countText = (k: WorkKey, v: number) => fmtNum(v, INTS.has(k) ? 0 : 2);

const showCount = (k: WorkKey, v: number) => (INTS.has(k) ? String(v) : fmtNum(v, 2));
const showMoney = (v: number | null) => (v === null ? "" : fmtNum(v, 3, 2));

/** A count as typed: NaN when it is not valid. Empty counts as 0. */
function readCount(k: WorkKey, s: string): number {
  if (!s.trim()) return 0;
  const v = parseNum(s);
  if (v === null || v < 0 || v > 1_000_000) return NaN;
  if (INTS.has(k)) return Number.isInteger(v) ? v : NaN;
  return Math.round(v * 100) / 100;
}
/** An amount or rate as typed: null when empty, NaN when not valid. */
function readMoney(s: string, max: number, min = 0): number | null {
  if (!s.trim()) return null;
  const v = parseNum(s);
  if (v === null || v < min || v > max) return NaN;
  return Math.round(v * 1000) / 1000;
}
const bad = (v: number | null) => typeof v === "number" && Number.isNaN(v);

// ── Styles ────────────────────────────────────────────────────────────────

const btnGhost: CSSProperties = {
  height: 44,
  padding: "0 18px",
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  font: `600 14px ${F.body}`,
  color: "var(--text)",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  whiteSpace: "nowrap",
};
const btnPrimary: CSSProperties = { ...btnGhost, border: 0, background: "var(--btn)", color: "#FFFFFF" };
const lbl: CSSProperties = { fontSize: 13, fontWeight: 600, color: "var(--text)" };
const numCell: CSSProperties = { textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
const h2: CSSProperties = { margin: 0, font: `700 20px ${F.display}`, letterSpacing: "-.02em" };

function Chip({ tone, children }: { tone: "ok" | "warn" | "plain"; children: ReactNode }) {
  const [bg, fg] = { ok: ["var(--ok-bg)", "var(--ok)"], warn: ["var(--warn-bg)", "var(--warn)"], plain: ["var(--chip)", "var(--text2)"] }[
    tone
  ];
  return (
    <span style={{ fontSize: 12, fontWeight: 600, padding: "4px 10px", borderRadius: 99, background: bg, color: fg, whiteSpace: "nowrap" }}>
      {children}
    </span>
  );
}

/** A heading that opens and closes the part below it. */
function Fold({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div style={{ border: "1px solid var(--line)", borderRadius: 14, background: "var(--field)", overflow: "hidden" }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "14px 16px",
          border: 0,
          background: "transparent",
          cursor: "pointer",
          font: `600 15px ${F.body}`,
          color: "var(--text)",
          textAlign: "left",
        }}
      >
        <span style={{ display: "grid", transform: open ? "rotate(90deg)" : "none", transition: "transform .2s var(--ease-out)" }}>
          <Icon d="M9 6l6 6-6 6" size={16} />
        </span>
        {title}
      </button>
      {open && <div style={{ padding: "0 16px 16px" }}>{children}</div>}
    </div>
  );
}

// ── Check ─────────────────────────────────────────────────────────────────

type Texts = {
  entered: Record<string, Record<WorkKey, string>>;
  off: Record<OffKey, string>;
  surcharges: string;
  client: string;
  rates: Record<RateKey, string>;
};

function textsOf(d: DriverCheckData): Texts {
  return {
    entered: Object.fromEntries(
      d.routes.map((r) => {
        const w = withEntered(r.statement, r.entered);
        return [r.id, Object.fromEntries(WORK.map((k) => [k, showCount(k, w[k])])) as Record<WorkKey, string>];
      }),
    ),
    off: Object.fromEntries(OFF.map((k) => [k, showMoney(d.saved[k])])) as Record<OffKey, string>,
    surcharges: showMoney(d.saved.surcharges),
    client: d.saved.clientName ?? d.clientOptions[0] ?? "",
    rates: Object.fromEntries(RATES.map((k) => [k, showMoney(d.rates[k])])) as Record<RateKey, string>,
  };
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** One driver's work and pay on one statement, as in the old calculation tool: check the counts, see the pay, mark it checked. */
export function DriverCheck({ data: d }: { data: DriverCheckData }) {
  const router = useRouter();
  const t = useT("invoicing").check;
  const f = useFormat();
  const [navigating, startNav] = useTransition();
  const [saving, startSave] = useTransition();

  const [base, setBase] = useState(() => textsOf(d));
  const [texts, setTexts] = useState(base);
  const [lastData, setLastData] = useState(d);
  // Fresh data from the server (after a save, or another driver) becomes the new baseline.
  if (lastData !== d) {
    const next = textsOf(d);
    setLastData(d);
    setBase(next);
    setTexts(next);
  }

  const [routeSel, setRouteSel] = useState(d.routes.length === 1 ? d.routes[0].id : "all");
  const [showAll, setShowAll] = useState(false);
  const [openOther, setOpenOther] = useState(false);
  const [openRates, setOpenRates] = useState(!d.ratesSource);
  const [allRates, setAllRates] = useState(false);
  const [openCalc, setOpenCalc] = useState(false);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  // Each driver opens at the top: the page scrolls inside <main>, which navigation leaves where it was.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.scrollIntoView({ block: "start" });
  }, []);

  const editable = d.canEdit && d.ready;
  const dirty = !same(texts, base);
  // Work and rates in the statement's own words ("Bezorging stop"); the portal's names where it has none.
  const fieldLabel = (k: WorkKey | RateKey | OffKey) => d.labels.work[k as WorkKey] ?? d.labels.rates[k as RateKey] ?? t.fields[k];

  // What is typed, read as numbers.
  const enteredOf = (routeId: string): Work => Object.fromEntries(WORK.map((k) => [k, readCount(k, texts.entered[routeId][k])])) as Work;
  const rates = Object.fromEntries(RATES.map((k) => [k, readMoney(texts.rates[k], 1000)])) as Record<RateKey, number | null>;
  const offTyped = Object.fromEntries(OFF.map((k) => [k, readMoney(texts.off[k], 100_000)])) as Record<OffKey, number | null>;
  const surchargesTyped = readMoney(texts.surcharges, 100_000, -100_000);
  const autoSurcharges = Math.round(d.routes.reduce((s, r) => s + r.surcharges, 0) * 100) / 100;

  const anyBad =
    d.routes.some((r) => WORK.some((k) => Number.isNaN(enteredOf(r.id)[k]))) ||
    RATES.some((k) => bad(rates[k])) ||
    OFF.some((k) => bad(offTyped[k])) ||
    bad(surchargesTyped);

  // The check table follows the route picked; the pay covers all the driver's routes on the statement.
  const shown = routeSel === "all" ? d.routes : d.routes.filter((r) => r.id === routeSel);
  const stmtShown = addWork(shown.map((r) => r.statement));
  const entShown = addWork(shown.map((r) => enteredOf(r.id)));
  const allEntered = addWork(d.routes.map((r) => enteredOf(r.id)));
  const allStatement = addWork(d.routes.map((r) => r.statement));
  const editCounts = editable && shown.length === 1;

  const safeRates = Object.fromEntries(RATES.map((k) => [k, bad(rates[k]) ? null : rates[k]])) as Record<RateKey, number | null>;
  const off = Object.fromEntries(
    OFF.map((k) => [k, offTyped[k] === null || bad(offTyped[k]) ? d.auto[k] : (offTyped[k] as number)]),
  ) as Record<OffKey, number>;
  const surcharges = surchargesTyped === null || bad(surchargesTyped) ? autoSurcharges : surchargesTyped;
  const safeWork = Object.fromEntries(WORK.map((k) => [k, Number.isNaN(allEntered[k]) ? 0 : allEntered[k]])) as Work;
  const pay = statementPay(safeWork, safeRates, surcharges, off);

  // The work the statement has lines for, in its own words, and anything counted or entered. A statement
  // with no such lines (work entered by hand) shows the usual parts and any the driver has a rate for.
  const named = WORK.some((k) => d.labels.work[k]);
  const rows = WORK.filter(
    (k) =>
      Boolean(d.labels.work[k]) ||
      stmtShown[k] !== 0 ||
      entShown[k] !== 0 ||
      (!named &&
        (k === "delivery_stops" ||
          k === "delivery_normal" ||
          k === "delivery_small" ||
          (RATE_OF[k] !== "stop_rate" && d.rates[RATE_OF[k]] !== null))),
  );

  // What needs a look before the driver can be paid.
  const items: string[] = [];
  if (!d.ready) items.push(t.notReady);
  if (d.driver.employee) items.push(t.isEmployee);
  for (const k of WORK) {
    const diff = allEntered[k] - allStatement[k];
    if (!Number.isNaN(diff) && Math.abs(diff) > 1e-9) items.push(t.diff(countText(k, Math.abs(diff)), fieldLabel(k).toLowerCase()));
  }
  if (RATES.every((k) => safeRates[k] === null)) items.push(t.noRates(d.driver.name, d.statement.partner));
  else for (const r of pay.rows) if (r.rate === null) items.push(t.noRate(fieldLabel(r.key).toLowerCase()));
  if (WORK.every((k) => allStatement[k] === 0)) items.push(t.nothingCounted);
  const firstDiff = WORK.find((k) => Math.abs(allEntered[k] - allStatement[k]) > 1e-9);

  // The rates the statement has lines for, in its words, and any paying work entered by hand; the rest on request.
  const namedRates = RATES.filter((k) => d.labels.rates[k] || WORK.some((w) => RATE_OF[w] === k && allEntered[w] > 0));
  const ratesToShow = namedRates.length ? namedRates : [...RATES];
  const shownRates = allRates ? [...RATES] : ratesToShow;
  const hiddenRates = RATES.length - ratesToShow.length;

  const otherLines = shown.flatMap((r) => r.other.map((l) => ({ ...l, route: r.code })));
  const statementUrl = `/invoicing?statement=${d.statement.id}`;
  const go = (url: string) => {
    if (dirty) setLeaveTo(url);
    else startNav(() => router.push(url, { scroll: false }));
  };

  function save(checked?: boolean) {
    if (!editable) return;
    if (anyBad) {
      toast({ text: t.invalid, tone: "crit" });
      return;
    }
    const ratesChanged = !same(texts.rates, base.rates);
    startSave(async () => {
      const res = await saveDriverCheck({
        statementId: d.statement.id,
        driverId: d.driver.id,
        routes: d.routes.map((r) => ({ routeId: r.id, entered: enteredDiff(r.statement, enteredOf(r.id)) })),
        off: offTyped,
        surcharges: surchargesTyped,
        clientName: texts.client || null,
        rates: ratesChanged ? rates : null,
        checked,
      });
      if (!res.ok) toast({ text: res.error, tone: "crit" });
      else toast({ text: checked === true ? t.markedChecked : checked === false ? t.uncheckedDone : t.saved });
    });
  }

  const routeOptions = [
    ...(d.routes.length > 1 ? [{ value: "all", label: t.allRoutes(d.routes.length) }] : []),
    ...d.routes.map((r) => ({ value: r.id, label: r.label ? `${r.code} · ${r.label}` : r.code })),
  ];
  const clientOptions = d.clientOptions.map((c) => ({ value: c, label: c }));

  const box = (
    value: string,
    onChange: (v: string) => void,
    opts: { invalid?: boolean; placeholder?: string; money?: boolean; label: string },
  ) => (
    <span style={{ position: "relative", display: "block" }}>
      {opts.money && (
        <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", fontSize: 13, color: "var(--muted)" }}>
          €
        </span>
      )}
      <input
        className="fld"
        aria-label={opts.label}
        inputMode="decimal"
        readOnly={!editable}
        aria-invalid={opts.invalid || undefined}
        value={value}
        placeholder={opts.placeholder}
        onChange={(e) => onChange(e.target.value)}
        style={{
          height: 40,
          width: "100%",
          textAlign: "right",
          fontVariantNumeric: "tabular-nums",
          paddingLeft: opts.money ? 26 : 12,
          borderColor: opts.invalid ? "var(--err)" : undefined,
          color: opts.invalid ? "var(--crit)" : undefined,
          background: editable ? undefined : "transparent",
        }}
      />
    </span>
  );

  return (
    <>
      <div ref={top} style={{ display: "flex", alignItems: "center", gap: 12, opacity: navigating ? 0.6 : 1, scrollMarginTop: 120 }}>
        <button
          type="button"
          className="btn2"
          onClick={() => go(statementUrl)}
          style={{ ...btnGhost, height: 34, padding: "0 12px", fontSize: 12, borderRadius: 11 }}
          aria-label={t.backLabel}
        >
          ← {[d.statement.partner, d.statement.number].filter(Boolean).join(" ")}
        </button>
        <span style={{ fontSize: 13, color: "var(--muted)" }}>
          {d.statement.period} · {t.place(d.place.n, d.place.of)}
        </span>
      </div>

      <section className="glass" style={{ borderRadius: 24, overflow: "hidden", opacity: navigating ? 0.6 : 1 }}>
        <div style={{ padding: "26px 28px 24px", display: "grid", gap: 22 }}>
          {/* Title */}
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <h1 style={{ margin: 0, font: `700 30px ${F.display}`, letterSpacing: "-.03em" }}>
              {t.title(d.driver.name, d.statement.month)}
            </h1>
            {d.checked ? <Chip tone="ok">{t.checkedOn(d.checked)}</Chip> : <Chip tone="plain">{t.notChecked}</Chip>}
            {d.driver.company && <Chip tone="plain">{d.driver.company}</Chip>}
            {d.driver.employee && <Chip tone="warn">{t.employee}</Chip>}
          </div>

          {/* Partner, client on the invoice, route */}
          <div className={styles.checkFields}>
            <div style={{ display: "grid", gap: 6 }}>
              <span style={lbl}>{t.partner}</span>
              <div
                className="fld"
                style={{ height: 44, display: "flex", alignItems: "center", gap: 10, background: "transparent", cursor: "default" }}
              >
                <PartnerLogo id={d.statement.partnerId} name={d.statement.partner} size={22} />
                {d.statement.partner}
              </div>
            </div>
            <div style={{ display: "grid", gap: 6 }}>
              <span style={lbl}>{t.clientName}</span>
              <Select
                ariaLabel={t.clientName}
                height={44}
                value={texts.client}
                disabled={!editable || clientOptions.length < 2}
                onChange={(v) => setTexts((x) => ({ ...x, client: v }))}
                options={clientOptions}
              />
            </div>
            <div style={{ display: "grid", gap: 6 }}>
              <span style={lbl}>{t.route}</span>
              <Select
                ariaLabel={t.route}
                height={44}
                value={routeSel}
                disabled={routeOptions.length < 2}
                onChange={setRouteSel}
                options={routeOptions}
              />
            </div>
          </div>

          {/* What to check */}
          {items.length > 0 ? (
            <div
              role="note"
              style={{
                display: "grid",
                gap: 8,
                padding: "14px 18px",
                borderRadius: 14,
                background: "var(--warn-bg)",
                border: "1px solid var(--warn-line)",
                color: "var(--text)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                <span
                  aria-hidden
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: "50%",
                    border: "2px solid var(--warn)",
                    color: "var(--warn)",
                    display: "grid",
                    placeItems: "center",
                    font: `700 15px ${F.body}`,
                    flex: "none",
                  }}
                >
                  !
                </span>
                <b style={{ fontSize: 16 }}>{t.toCheck(items.length)}</b>
                <span style={{ width: 1, height: 22, background: "var(--warn-line)" }} />
                <span style={{ flex: 1, minWidth: 200, fontSize: 15 }}>{items[0]}</span>
                {(items.length > 1 || firstDiff) && (
                  <button
                    type="button"
                    onClick={() => setShowAll((v) => !v)}
                    style={{
                      border: 0,
                      background: "transparent",
                      color: "var(--green)",
                      font: `600 14px ${F.body}`,
                      textDecoration: "underline",
                      cursor: "pointer",
                    }}
                  >
                    {showAll ? t.showLess : t.showAll} ›
                  </button>
                )}
              </div>
              {showAll && (
                <ul style={{ margin: "4px 0 0 44px", padding: 0, fontSize: 14, lineHeight: 1.6, color: "var(--text2)" }}>
                  {items.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div
              role="note"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "14px 18px",
                borderRadius: 14,
                background: "var(--ok-bg)",
                color: "var(--ok)",
                fontSize: 14,
              }}
            >
              <b>✓ {t.nothingToCheck}</b>
              <span style={{ color: "var(--text2)" }}>{t.nothingToCheckText}</span>
            </div>
          )}

          <div className={styles.checkGrid}>
            {/* Work */}
            <div style={{ display: "grid", gap: 14, alignContent: "start", minWidth: 0 }}>
              <h2 style={h2}>{t.checkWork}</h2>
              <div style={{ border: "1px solid var(--line)", borderRadius: 14, overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 15 }}>
                  <thead>
                    <tr style={{ background: "var(--head)", textAlign: "left" }}>
                      <th style={{ padding: "12px 16px", fontWeight: 600 }}>{t.colPart}</th>
                      <th style={{ padding: "12px 8px", fontWeight: 600, ...numCell, width: 120 }}>{t.colEntered}</th>
                      <th style={{ padding: "12px 8px", fontWeight: 600, ...numCell }}>{t.colImport}</th>
                      <th style={{ padding: "12px 16px", fontWeight: 600, ...numCell }}>{t.colDiff}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((k) => {
                      const diff = entShown[k] - stmtShown[k];
                      const off = !Number.isNaN(diff) && Math.abs(diff) > 1e-9;
                      const route = shown[0];
                      const invalid = Number.isNaN(entShown[k]);
                      return (
                        <tr key={k} style={{ borderTop: "1px solid var(--row-line)", background: off ? "var(--warn-bg)" : undefined }}>
                          <td style={{ padding: "10px 16px", fontWeight: off ? 600 : 400, color: off ? "var(--warn)" : undefined }}>
                            {fieldLabel(k)}
                          </td>
                          <td style={{ padding: "6px 8px", ...numCell, minWidth: editCounts ? 104 : undefined }}>
                            {editCounts ? (
                              box(
                                texts.entered[route.id][k],
                                (v) =>
                                  setTexts((x) => ({ ...x, entered: { ...x.entered, [route.id]: { ...x.entered[route.id], [k]: v } } })),
                                { invalid, label: `${t.colEntered}: ${fieldLabel(k)}` },
                              )
                            ) : (
                              <span style={{ paddingRight: 4 }}>{invalid ? "—" : countText(k, entShown[k])}</span>
                            )}
                          </td>
                          <td style={{ padding: "10px 8px", ...numCell }}>{countText(k, stmtShown[k])}</td>
                          <td
                            style={{
                              padding: "10px 16px",
                              ...numCell,
                              fontWeight: off ? 700 : 400,
                              color: off ? "var(--warn)" : "var(--text2)",
                            }}
                          >
                            {invalid ? "—" : off ? `${diff > 0 ? "+" : "−"}${countText(k, Math.abs(diff))}` : "0"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {editable && shown.length > 1 && <div style={{ fontSize: 13, color: "var(--muted)" }}>{t.pickRoute}</div>}

              <Fold title={t.otherLines} open={openOther} onToggle={() => setOpenOther((v) => !v)}>
                {otherLines.length === 0 ? (
                  <div style={{ fontSize: 13, color: "var(--muted)" }}>{t.otherLinesNone}</div>
                ) : (
                  <>
                    <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 8 }}>{t.otherLinesText}</div>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                      <thead>
                        <tr style={{ textAlign: "left", color: "var(--muted)", fontSize: 12 }}>
                          {shown.length > 1 && <th style={{ padding: "6px 8px 6px 0", fontWeight: 500 }}>{t.route}</th>}
                          <th style={{ padding: "6px 8px 6px 0", fontWeight: 500 }}>{t.colLine}</th>
                          <th style={{ padding: "6px 8px", fontWeight: 500, ...numCell }}>{t.colQty}</th>
                          <th style={{ padding: "6px 0 6px 8px", fontWeight: 500, ...numCell }}>{t.colAmount}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {otherLines.map((l, i) => (
                          <tr key={i} style={{ borderTop: "1px solid var(--row-line)" }}>
                            {shown.length > 1 && <td style={{ padding: "7px 8px 7px 0", fontFamily: F.mono }}>{l.route}</td>}
                            <td style={{ padding: "7px 8px 7px 0" }}>{l.description}</td>
                            <td style={{ padding: "7px 8px", ...numCell }}>{l.quantity === null ? "—" : fmtNum(l.quantity, 3)}</td>
                            <td style={{ padding: "7px 0 7px 8px", ...numCell }}>{money(l.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </Fold>

              <Fold title={t.ratesTitle} open={openRates} onToggle={() => setOpenRates((v) => !v)}>
                <div style={{ display: "grid", gap: 18 }}>
                  <div style={{ display: "grid", gap: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                      <b style={{ fontSize: 14 }}>{t.rates}</b>
                      <span style={{ fontSize: 12, color: "var(--muted)" }}>
                        {t.ratesNote(d.ratesSource, d.ratesFrom ? f.date(d.ratesFrom) : null, d.statement.month, d.statement.partner)}
                      </span>
                    </div>
                    <div className={styles.checkInputs}>
                      {shownRates.map((k) => (
                        <label key={k} style={{ display: "grid", gap: 4 }}>
                          <span style={{ fontSize: 12, color: "var(--text2)" }}>{fieldLabel(k)}</span>
                          {box(texts.rates[k], (v) => setTexts((x) => ({ ...x, rates: { ...x.rates, [k]: v } })), {
                            invalid: bad(rates[k]),
                            placeholder: "—",
                            money: true,
                            label: fieldLabel(k),
                          })}
                        </label>
                      ))}
                    </div>
                    {hiddenRates > 0 || allRates ? (
                      <button
                        type="button"
                        className="btn2"
                        onClick={() => setAllRates((v) => !v)}
                        style={{ ...btnGhost, height: 32, padding: "0 12px", fontSize: 12, borderRadius: 10, justifySelf: "start" }}
                      >
                        {allRates ? t.fewerRates : t.moreRates(hiddenRates)}
                      </button>
                    ) : null}
                  </div>

                  <div style={{ display: "grid", gap: 8 }}>
                    <b style={{ fontSize: 14 }}>{t.surcharges}</b>
                    <div className={styles.checkInputs}>
                      <label style={{ display: "grid", gap: 4 }}>
                        <span style={{ fontSize: 12, color: "var(--text2)" }}>{t.surchargesLabel}</span>
                        {box(texts.surcharges, (v) => setTexts((x) => ({ ...x, surcharges: v })), {
                          invalid: bad(surchargesTyped),
                          placeholder: showMoney(autoSurcharges),
                          money: true,
                          label: t.surchargesLabel,
                        })}
                        <span style={{ fontSize: 11, color: "var(--muted)" }}>{t.fromStatement}</span>
                      </label>
                    </div>
                  </div>

                  <div style={{ display: "grid", gap: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                      <b style={{ fontSize: 14 }}>{t.deductions}</b>
                      <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.emptyIsAuto}</span>
                    </div>
                    <div className={styles.checkInputs}>
                      {OFF.map((k) => (
                        <label key={k} style={{ display: "grid", gap: 4 }}>
                          <span style={{ fontSize: 12, color: "var(--text2)" }}>{fieldLabel(k)}</span>
                          {box(texts.off[k], (v) => setTexts((x) => ({ ...x, off: { ...x.off, [k]: v } })), {
                            invalid: bad(offTyped[k]),
                            placeholder: showMoney(d.auto[k]),
                            money: true,
                            label: fieldLabel(k),
                          })}
                          <span style={{ fontSize: 11, color: "var(--muted)" }}>
                            {k === "van_rent"
                              ? d.auto.van
                                ? t.fromVan(d.auto.van)
                                : t.noVan
                              : k === "fuel"
                                ? t.fillUps(d.auto.fillUps)
                                : k === "fines"
                                  ? t.chargesDue(d.auto.charges)
                                  : t.byHand}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </Fold>
            </div>

            {/* Pay */}
            <div className={styles.checkPay} style={{ display: "grid", gap: 14, alignContent: "start", minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                <h2 style={h2}>{t.payTitle}</h2>
                {d.routes.length > 1 && <span style={{ fontSize: 13, color: "var(--muted)" }}>{t.allRoutesShort(d.routes.length)}</span>}
              </div>
              <div style={{ display: "grid", gap: 10, fontSize: 16, fontVariantNumeric: "tabular-nums" }}>
                {pay.rows.length === 0 && <div style={{ color: "var(--muted)", fontSize: 14 }}>{t.noWork}</div>}
                {pay.rows.map((r) => (
                  <div key={r.key} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                    <span title={fieldLabel(r.key)}>
                      {countText(r.key, r.count)} ×{" "}
                      {r.rate === null ? <span style={{ color: "var(--warn)" }}>{t.noRateShort}</span> : rateText(r.rate)} =
                    </span>
                    <span style={{ whiteSpace: "nowrap", color: r.rate === null ? "var(--muted)" : undefined }}>
                      {r.rate === null ? "—" : money(r.amount)}
                    </span>
                  </div>
                ))}
                {pay.surcharges !== 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                    <span>{t.surchargesLabel}</span>
                    <span>{money(pay.surcharges)}</span>
                  </div>
                )}
              </div>
              <div style={{ display: "grid", gap: 10, fontSize: 16, marginTop: 12, fontVariantNumeric: "tabular-nums" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                  <span>{t.driverPay}</span>
                  <span>{money(pay.pay)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                  <span>{t.deductions}</span>
                  <span style={{ whiteSpace: "nowrap" }}>− {money(pay.off)}</span>
                </div>
              </div>
              <div style={{ borderTop: "2px solid var(--line)", paddingTop: 16, marginTop: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
                  <b style={{ fontSize: 17 }}>{t.toPay}</b>
                  <b style={{ font: `700 28px ${F.display}`, letterSpacing: "-.02em", whiteSpace: "nowrap" }}>{money(pay.toPay)}</b>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpenCalc((v) => !v)}
                aria-expanded={openCalc}
                style={{
                  justifySelf: "start",
                  border: 0,
                  padding: 0,
                  background: "transparent",
                  color: "var(--green)",
                  font: `600 15px ${F.body}`,
                  textDecoration: "underline",
                  cursor: "pointer",
                }}
              >
                {openCalc ? t.hideCalc : t.viewCalc} ›
              </button>
              {openCalc && (
                <div style={{ display: "grid", gap: 6, fontSize: 13, color: "var(--text2)", fontVariantNumeric: "tabular-nums" }}>
                  {pay.rows.map((r) => (
                    <div key={r.key} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                      <span>
                        {fieldLabel(r.key)}: {countText(r.key, r.count)} × {r.rate === null ? t.noRateShort : rateText(r.rate)}
                      </span>
                      <span>{money(r.amount)}</span>
                    </div>
                  ))}
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                    <span>
                      {t.surchargesLabel}
                      {surchargesTyped === null ? ` (${t.fromStatement.toLowerCase()})` : ""}
                    </span>
                    <span>{money(pay.surcharges)}</span>
                  </div>
                  <div style={{ borderTop: "1px solid var(--row-line)", margin: "4px 0" }} />
                  {OFF.map((k) => (
                    <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                      <span>
                        {fieldLabel(k)}
                        {offTyped[k] === null ? ` (${t.worked})` : ""}
                      </span>
                      <span style={{ whiteSpace: "nowrap" }}>− {money(off[k])}</span>
                    </div>
                  ))}
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                    {t.ratesNote(d.ratesSource, d.ratesFrom ? f.date(d.ratesFrom) : null, d.statement.month, d.statement.partner)}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            borderTop: "1px solid var(--line)",
            padding: "16px 24px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
            background: "var(--head)",
          }}
        >
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn2"
              style={{ ...btnGhost, opacity: d.prev ? 1 : 0.45, cursor: d.prev ? "pointer" : "default" }}
              disabled={!d.prev || navigating}
              title={d.prev?.name}
              onClick={() => d.prev && go(`${statementUrl}&driver=${d.prev.id}`)}
            >
              ‹ {t.prev}
            </button>
            <button
              type="button"
              className="btn2"
              style={{ ...btnGhost, opacity: d.next ? 1 : 0.45, cursor: d.next ? "pointer" : "default" }}
              disabled={!d.next || navigating}
              title={d.next?.name}
              onClick={() => d.next && go(`${statementUrl}&driver=${d.next.id}`)}
            >
              {t.next} ›
            </button>
          </div>
          {editable && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="button" className="btn2" style={btnGhost} disabled={saving || !dirty} onClick={() => save()}>
                {saving ? t.saving : t.save}
              </button>
              {d.checked && !dirty ? (
                <button type="button" className="btn2" style={btnGhost} disabled={saving} onClick={() => save(false)}>
                  {t.undoCheck}
                </button>
              ) : (
                <button
                  type="button"
                  className="btnl"
                  style={{ ...btnPrimary, background: "var(--primary)", color: "var(--on-primary)" }}
                  disabled={saving}
                  onClick={() => save(true)}
                >
                  {t.markChecked}
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={leaveTo !== null}
        title={t.leaveTitle}
        confirmLabel={t.leave}
        onConfirm={() => {
          const url = leaveTo;
          setLeaveTo(null);
          if (url) startNav(() => router.push(url, { scroll: false }));
        }}
        onCancel={() => setLeaveTo(null)}
      >
        {t.leaveText}
      </ConfirmDialog>
    </>
  );
}
