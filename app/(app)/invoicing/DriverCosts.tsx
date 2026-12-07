"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useMemo, useState, useTransition, type CSSProperties } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { eur, num as fmtNum, parseNum, todayIso } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { PaySpec } from "@/lib/invoicing/pay-spec";
import { saveDriverCosts, type CostsInput } from "./actions";
import type { DriverCosts, StatementDetail, StatementDriver } from "./statements";

const FIELDS = ["vanRent", "fuel", "fines", "advance"] as const;
type Field = (typeof FIELDS)[number];
type Texts = Record<Field, string>;

const money = (v: number) => eur(v, 2);
const amountText = (v: number) => fmtNum(v, 2, 2);
/** An amount in euros: "" → 0; garbage, negative, over 100,000 or more than two decimals → NaN. */
function parseAmount(s: string): number {
  if (s.replace(/[€\s]/g, "") === "") return 0;
  const v = parseNum(s);
  return v === null || v < 0 || v > 100_000 || Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? NaN : v;
}
const EMPTY: Texts = { vanRent: "", fuel: "", fines: "", advance: "" };
const textsOf = (c: DriverCosts | undefined): Texts =>
  c ? { vanRent: amountText(c.vanRent), fuel: amountText(c.fuel), fines: amountText(c.fines), advance: amountText(c.advance) } : EMPTY;

type Row = {
  driverId: string;
  name: string;
  routes: number;
  /** Sum of the saved driver pay on their routes. */
  pay: number;
  /** Some of their routes have no driver pay yet. */
  payMissing: boolean;
  /** Saved amounts: the driver is ready to invoice. */
  saved: DriverCosts | undefined;
  /** Has saved amounts but no route on the statement anymore (read-only). */
  gone: boolean;
};

/**
 * Before a driver's invoice: per driver on the statement, their driver pay
 * and what comes off it (van rent, fuel, fines, advance already paid), with
 * what is left to pay. Saving marks a driver ready to invoice. Works on the
 * saved driver pay, so unsaved route changes above are not counted yet.
 */
export function DriverCostsPanel({
  s,
  drivers,
  canEdit,
  unsavedPay,
  toast,
}: {
  s: StatementDetail;
  drivers: StatementDriver[];
  canEdit: boolean;
  /** The routes above have unsaved changes. */
  unsavedPay: boolean;
  toast: (m: string, e?: boolean) => void;
}) {
  const t = useT("invoicing").statements.costs;
  const f = useFormat();
  const [saving, startSave] = useTransition();
  const [making, setMaking] = useState<string | null>(null);

  const rows = useMemo<Row[]>(() => {
    const names = new Map(drivers.map((d) => [d.id, d.name]));
    const saved = new Map(s.costs.map((c) => [c.driverId, c]));
    const by = new Map<string, Row>();
    for (const r of s.routes) {
      if (!r.driverId) continue;
      const row = by.get(r.driverId) ?? {
        driverId: r.driverId,
        name: names.get(r.driverId) ?? "—",
        routes: 0,
        pay: 0,
        payMissing: false,
        saved: saved.get(r.driverId),
        gone: false,
      };
      row.routes += 1;
      if (r.pay === null) row.payMissing = true;
      else row.pay += r.pay;
      by.set(r.driverId, row);
    }
    // Amounts saved for a driver who no longer has a route stay visible.
    for (const c of s.costs)
      if (!by.has(c.driverId))
        by.set(c.driverId, {
          driverId: c.driverId,
          name: names.get(c.driverId) ?? "—",
          routes: 0,
          pay: 0,
          payMissing: false,
          saved: c,
          gone: true,
        });
    return [...by.values()].sort((a, b) => Number(a.gone) - Number(b.gone) || a.name.localeCompare(b.name));
  }, [s.routes, s.costs, drivers]);

  const savedTexts = useMemo(() => Object.fromEntries(rows.map((r) => [r.driverId, textsOf(r.saved)])), [rows]);
  const [texts, setTexts] = useState<Record<string, Texts>>(savedTexts);
  const textOf = (id: string) => texts[id] ?? savedTexts[id] ?? EMPTY;

  const changed = rows.filter((r) => !r.gone && FIELDS.some((f) => textOf(r.driverId)[f] !== (savedTexts[r.driverId]?.[f] ?? "")));
  const invalid = changed.some((r) => FIELDS.some((f) => Number.isNaN(parseAmount(textOf(r.driverId)[f]))));
  const active = rows.filter((r) => !r.gone);
  const ready = active.filter((r) => r.saved).length;

  /** What comes off and what is left, from what is typed (an invalid amount counts as 0 until fixed). */
  const figures = (r: Row) => {
    const tx = textOf(r.driverId);
    const off = FIELDS.reduce((sum, f) => sum + (parseAmount(tx[f]) || 0), 0);
    return { off, toPay: r.pay - off };
  };
  const totals = active.reduce(
    (acc, r) => {
      const { off, toPay } = figures(r);
      acc.pay += r.pay;
      acc.off += off;
      acc.toPay += toPay;
      for (const f of FIELDS) acc[f] += parseAmount(textOf(r.driverId)[f]) || 0;
      return acc;
    },
    { pay: 0, off: 0, toPay: 0, vanRent: 0, fuel: 0, fines: 0, advance: 0 },
  );

  const setField = (id: string, f: Field, v: string) => setTexts((cur) => ({ ...cur, [id]: { ...textOf(id), [f]: v } }));

  /** Why a ready driver's pay specification cannot be made right now; null when it can. */
  const pdfBlocked = (r: Row) => (changed.includes(r) || unsavedPay ? t.pdfSaveFirst : r.payMissing ? t.pdfPayMissing : null);

  /** The pay specification of a ready driver, from the saved pay and amounts. */
  const paySpec = async (r: Row) => {
    if (!r.saved || making) return;
    setMaking(r.driverId);
    try {
      const contact = s.contacts.find((c) => c.driverId === r.driverId);
      const place = [contact?.postcode, contact?.city].filter(Boolean).join(" ");
      const country = contact?.country && !/^(nl|netherlands|nederland)$/i.test(contact.country.trim()) ? contact.country : null;
      const spec: PaySpec = {
        company: s.company,
        driver: {
          name: r.name,
          address: [contact?.address, place, country].filter((l): l is string => !!l),
          ibanLast4: contact?.ibanLast4 ?? null,
        },
        partner: s.partner,
        statementNumber: s.number,
        period: s.period,
        date: f.date(todayIso()),
        routes: s.routes
          .filter((x) => x.driverId === r.driverId)
          .map((x) => ({
            code: x.code,
            label: x.label,
            pay: x.pay,
            lines: x.lines
              .filter((l) => l.driverRate !== null)
              .map((l) => ({
                date: l.date,
                description: l.description,
                quantity: l.quantity,
                rate: l.driverRate!,
                amount: Math.round((l.quantity ?? 1) * l.driverRate! * 100) / 100,
              })),
          })),
        pay: r.pay,
        vanRent: r.saved.vanRent,
        fuel: r.saved.fuel,
        fines: r.saved.fines,
        advance: r.saved.advance,
      };
      const { downloadPaySpec } = await import("@/lib/invoicing/pay-spec");
      await downloadPaySpec(spec, t.pdf, t.fileName(r.name, s.number));
    } catch {
      toast(t.pdfFailed, true);
    } finally {
      setMaking(null);
    }
  };

  const save = () => {
    if (invalid || changed.length === 0) return;
    const input: CostsInput[] = changed.map((r) => {
      const tx = textOf(r.driverId);
      return {
        driverId: r.driverId,
        vanRent: parseAmount(tx.vanRent),
        fuel: parseAmount(tx.fuel),
        fines: parseAmount(tx.fines),
        advance: parseAmount(tx.advance),
      };
    });
    startSave(async () => {
      const res = await saveDriverCosts(s.id, input);
      if (res.ok) toast(t.saved(input.length));
      else toast(res.error, true);
    });
  };

  return (
    <section className="glass" style={{ borderRadius: 24, overflow: "hidden" }} aria-labelledby="driver-costs-title">
      <div style={{ padding: "18px 20px 14px", display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 320px", minWidth: 0 }}>
          <h2 id="driver-costs-title" style={{ margin: 0, font: `700 17px ${F.display}`, letterSpacing: "-.01em" }}>
            {t.title}
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, lineHeight: 1.5, color: "var(--muted)", maxWidth: 720 }}>{t.sub}</p>
        </div>
        {active.length > 0 && (
          <span
            style={{
              ...chip,
              background: ready === active.length ? "var(--ok-bg)" : "var(--warn-bg)",
              color: ready === active.length ? "var(--ok)" : "var(--warn)",
            }}
          >
            {t.ready(ready, active.length)}
          </span>
        )}
      </div>

      {unsavedPay && rows.length > 0 && (
        <p role="note" style={{ ...note, margin: "0 20px 14px" }}>
          {t.unsavedPay}
        </p>
      )}

      {rows.length === 0 ? (
        <p style={{ ...note, margin: "0 20px 20px" }}>{t.noDrivers}</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="mt" style={{ width: "100%", minWidth: 920, borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: "left", fontSize: 12, color: "var(--muted)", background: "var(--head)" }}>
                <th style={{ ...th, padding: "10px 8px 10px 20px" }}>{t.colDriver}</th>
                <th style={{ ...th, ...numCell }}>{t.colPay}</th>
                {FIELDS.map((f) => (
                  <th key={f} style={{ ...th, ...numCell }}>
                    {t[f]}
                  </th>
                ))}
                <th style={{ ...th, ...numCell, padding: "10px 20px 10px 8px" }}>{t.colToPay}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const tx = textOf(r.driverId);
                const { toPay } = figures(r);
                const editable = canEdit && !r.gone;
                return (
                  <tr key={r.driverId} style={{ borderTop: "1px solid var(--row-line)", opacity: r.gone ? 0.6 : 1 }}>
                    <td className="mt-main" style={{ ...td, padding: "10px 8px 10px 20px" }}>
                      <div style={{ fontWeight: 600 }}>{r.name}</div>
                      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>{r.gone ? t.noRoute : t.routes(r.routes)}</span>
                        {!r.gone && (
                          <span
                            style={{
                              ...chip,
                              height: 20,
                              fontSize: 11,
                              background: r.saved ? "var(--ok-bg)" : "var(--chip)",
                              color: r.saved ? "var(--ok)" : "var(--text2)",
                            }}
                          >
                            {r.saved ? t.isReady : t.toFill}
                          </span>
                        )}
                        {!r.gone && r.saved && (
                          <button
                            type="button"
                            className="btn2"
                            onClick={() => void paySpec(r)}
                            disabled={!!pdfBlocked(r) || making !== null}
                            aria-label={t.downloadFor(r.name)}
                            title={pdfBlocked(r) ?? t.downloadFor(r.name)}
                            style={{ ...pdfBtn, opacity: pdfBlocked(r) ? 0.5 : 1, cursor: pdfBlocked(r) ? "not-allowed" : "pointer" }}
                          >
                            <Icon d={ICONS.download} size={13} />
                            {making === r.driverId ? "…" : t.download}
                          </button>
                        )}
                      </div>
                      {r.payMissing && <div style={{ fontSize: 12, color: "var(--warn)", marginTop: 4 }}>{t.payMissing}</div>}
                    </td>
                    <td data-label={t.colPay} style={{ ...td, ...numCell, fontWeight: 600 }}>
                      {money(r.pay)}
                    </td>
                    {FIELDS.map((f) => {
                      const bad = Number.isNaN(parseAmount(tx[f]));
                      const dirty = tx[f] !== (savedTexts[r.driverId]?.[f] ?? "");
                      return (
                        <td key={f} data-label={t[f]} style={{ ...td, ...numCell }}>
                          <span style={{ position: "relative", display: "inline-block", width: 116 }}>
                            <span
                              aria-hidden="true"
                              style={{ position: "absolute", left: 10, top: 9, fontSize: 13, color: "var(--muted)" }}
                            >
                              €
                            </span>
                            <input
                              className="share-in"
                              aria-label={t.amountFor(t[f], r.name)}
                              aria-invalid={bad || undefined}
                              inputMode="decimal"
                              placeholder="0,00"
                              readOnly={!editable}
                              value={tx[f]}
                              onChange={(e) => setField(r.driverId, f, e.target.value)}
                              onBlur={() => {
                                const v = parseAmount(tx[f]);
                                if (!Number.isNaN(v) && tx[f].trim() !== "") setField(r.driverId, f, amountText(v));
                              }}
                              style={{
                                width: "100%",
                                height: 36,
                                padding: "0 10px 0 22px",
                                borderRadius: 10,
                                border: `1px solid ${bad ? "var(--err)" : dirty ? "var(--green)" : "var(--line-strong)"}`,
                                background: editable ? "var(--sel)" : "transparent",
                                font: `600 14px ${F.body}`,
                                color: "var(--text)",
                                textAlign: "right",
                                fontVariantNumeric: "tabular-nums",
                                boxShadow: dirty ? "0 0 0 3px var(--ring)" : "none",
                              }}
                            />
                          </span>
                        </td>
                      );
                    })}
                    <td data-label={t.colToPay} style={{ ...td, ...numCell, padding: "10px 20px 10px 8px" }}>
                      <div style={{ fontWeight: 700, color: toPay < 0 ? "var(--crit)" : "var(--text)" }}>{money(toPay)}</div>
                      {toPay < 0 && <div style={{ fontSize: 11.5, color: "var(--crit)", fontWeight: 600 }}>{t.owes}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {active.length > 1 && (
              <tfoot>
                <tr style={{ borderTop: "2px solid var(--line)", fontWeight: 700 }}>
                  <td className="mt-main" style={{ ...td, padding: "14px 8px 14px 20px" }}>
                    {t.total}
                  </td>
                  <td data-label={t.colPay} style={{ ...td, ...numCell }}>
                    {money(totals.pay)}
                  </td>
                  {FIELDS.map((f) => (
                    <td key={f} data-label={t[f]} style={{ ...td, ...numCell, paddingRight: 18 }}>
                      {money(totals[f])}
                    </td>
                  ))}
                  <td
                    data-label={t.colToPay}
                    style={{ ...td, ...numCell, padding: "14px 20px 14px 8px", color: totals.toPay < 0 ? "var(--crit)" : "var(--text)" }}
                  >
                    {money(totals.toPay)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {canEdit && changed.length > 0 && (
        <div className="save-bar" role="region" aria-label={t.unsaved(changed.length)} style={bar}>
          <span style={{ fontWeight: 600 }}>
            {t.unsaved(changed.length)}
            {invalid && <span style={{ color: "var(--crit)", fontWeight: 500 }}> · {t.invalid}</span>}
          </span>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn2" onClick={() => setTexts(savedTexts)} disabled={saving} style={ghost}>
            {t.discard}
          </button>
          <button
            type="button"
            className="btnl"
            onClick={save}
            disabled={saving || invalid}
            style={{ ...ghost, border: 0, background: "var(--btn)", color: "#FFFFFF", opacity: invalid ? 0.5 : 1 }}
          >
            {t.save}
          </button>
        </div>
      )}
    </section>
  );
}

const th: CSSProperties = { fontWeight: 500, padding: "10px 8px", whiteSpace: "nowrap" };
const td: CSSProperties = { padding: "10px 8px", verticalAlign: "middle" };
const numCell: CSSProperties = { textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
const chip: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  height: 26,
  padding: "0 10px",
  borderRadius: 99,
  fontSize: 12,
  fontWeight: 600,
  whiteSpace: "nowrap",
};
const pdfBtn: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  height: 22,
  padding: "0 9px",
  borderRadius: 99,
  border: "1px solid var(--line-strong)",
  background: "var(--field)",
  color: "var(--text)",
  font: `600 11px ${F.body}`,
};
const note: CSSProperties = { padding: "10px 14px", borderRadius: 14, background: "var(--chip)", color: "var(--text2)", fontSize: 13 };
const bar: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "12px 20px",
  borderTop: "1px solid var(--row-line)",
  background: "var(--head)",
  fontSize: 14,
};
const ghost: CSSProperties = {
  height: 38,
  padding: "0 16px",
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  font: `600 14px ${F.body}`,
  cursor: "pointer",
};
