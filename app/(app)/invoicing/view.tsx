"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, type CSSProperties } from "react";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { matches } from "@/lib/search";
import { CountUp } from "@/components/CountUp";
import { Topbar } from "@/components/Topbar";
import { EmptyAction, EmptyRow } from "@/components/EmptyState";
import { ICONS } from "@/components/Icon";
import { PartnerLogo } from "@/components/PartnerLogo";
import { useRowKit } from "@/components/table/useRowKit";
import { eur } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import type { FieldValue } from "@/lib/tables/types";
import { DriverPay } from "./_pay/DriverPay";
import type { DriverPayData } from "./_pay/types";
import { StatementsTab, type StatementsData } from "./statements";
import styles from "./styles.module.css";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type StatusKey = "sent" | "overdue" | "paid" | "draft";
type TabKey = "all" | StatusKey;
export type Invoice = {
  id: string;
  no: string;
  partner: string;
  partnerId: string | null;
  period: string;
  amount: string;
  due: string;
  k: StatusKey;
  /** Stored values of the editable fields (registry "invoices"). */
  raw: Record<string, FieldValue>;
};
export type BilledBar = { name: string; v: string; w: string; tip: string };
export type InvoicingData = {
  invoices: Invoice[];
  /** Sent and not yet paid, e.g. "€506,500". */
  outstanding: string;
  overdue: { value: string; label: string };
  /** Latest calendar month with issued invoices; null when nothing was issued yet. */
  billed: {
    value: string;
    month: string;
    sub: string;
    badge: string | null;
  } | null;
  bars: BilledBar[];
  /** The current ISO week, for the note about creating invoices. */
  week: { no: number; range: string };
};

// Draft, sent and paid are stored statuses and stay English; "Overdue" is worked out here and translated (label null).
const STATUS: Record<StatusKey, { label: string | null; icon: string; bg: string; fg: string }> = {
  sent: { label: "Sent", icon: "→", bg: "var(--info-bg)", fg: "var(--info)" },
  overdue: {
    label: null,
    icon: "!",
    bg: "var(--crit-bg)",
    fg: "var(--crit)",
  },
  paid: { label: "Paid", icon: "✓", bg: "var(--ok-bg)", fg: "var(--ok)" },
  draft: { label: "Draft", icon: "○", bg: "var(--chip)", fg: "var(--text2)" },
};

const TABS: TabKey[] = ["all", "draft", "sent", "overdue", "paid"];

const CUBE = (
  <svg viewBox="0 0 28 28" aria-hidden="true" style={{ width: 28, height: 28, flex: "none" }}>
    <path d="M14 2L26 9L14 16L2 9Z" fill="#37B34A" />
    <path d="M2 9L14 16V27L2 20Z" fill="#006838" />
    <path d="M26 9L14 16V27L26 20Z" fill="#009345" />
  </svg>
);

const th: CSSProperties = { fontWeight: 500, padding: "10px 8px" };
const td: CSSProperties = { padding: "12px 8px" };

// ── View ──────────────────────────────────────────────────────────────────

export type Section = "invoices" | "statements" | "drivers";
const SECTIONS: Section[] = ["invoices", "statements", "drivers"];
const SECTION_URL: Record<Section, string> = {
  invoices: "/invoicing",
  statements: "/invoicing?tab=statements",
  drivers: "/invoicing?tab=drivers",
};

export function InvoicingView({
  statements,
  driverPay,
  initialTab,
  ...invoicing
}: InvoicingData & { statements: StatementsData; driverPay: DriverPayData; initialTab: Section }) {
  const t = useT("invoicing");
  const pages = useT("pages");
  const [section, setSection] = useState<Section>(initialTab);
  // Follow the URL when it changes (opening a statement, going back).
  const [lastInitial, setLastInitial] = useState(initialTab);
  if (lastInitial !== initialTab) {
    setLastInitial(initialTab);
    setSection(initialTab);
  }

  const pick = (id: Section) => {
    setSection(id);
    // Keep the choice in the address bar without a server round trip.
    window.history.replaceState(null, "", id === "drivers" ? `${SECTION_URL.drivers}&month=${driverPay.month}` : SECTION_URL[id]);
  };

  return (
    <>
      <Topbar eyebrow={pages.app.invoicing.eyebrow} heading={pages.app.invoicing.heading} />

      <div
        role="tablist"
        aria-label={t.sectionsLabel}
        style={{ display: "flex", gap: 4, padding: 4, borderRadius: 14, background: "var(--chip)", alignSelf: "flex-start" }}
      >
        {SECTIONS.map((id) => {
          const sel = section === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={sel}
              onClick={() => pick(id)}
              style={{
                height: 36,
                padding: "0 16px",
                border: 0,
                borderRadius: 10,
                cursor: "pointer",
                font: `600 13px ${F.body}`,
                color: sel ? "var(--text)" : "var(--text2)",
                background: sel ? "var(--sel)" : "transparent",
                boxShadow: sel ? "0 1px 3px rgba(0,0,0,.1)" : "none",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                transition: "background-color .2s, color .2s",
              }}
            >
              {id === "statements" ? t.partnerStatements : id === "drivers" ? t.driverPay : t.issuedInvoices}
              {id === "statements" && statements.list.length > 0 && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "1px 7px",
                    borderRadius: 99,
                    background: "var(--tint)",
                    color: "var(--green)",
                  }}
                >
                  {statements.list.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {section === "statements" ? (
        <StatementsTab {...statements} />
      ) : section === "drivers" ? (
        <DriverPay data={driverPay} />
      ) : (
        <IssuedInvoices {...invoicing} />
      )}
    </>
  );
}

function IssuedInvoices({ invoices, outstanding, overdue, billed, bars, week }: InvoicingData) {
  const t = useT("invoicing");
  const tc = useT("common");
  const statusLabel = (k: StatusKey) => STATUS[k].label ?? t.overdue;
  const [tab, setTab] = useState<TabKey>("all");
  const [q, setQ] = useState("");
  const [partner, setPartner] = useState("all");
  const kit = useRowKit<Invoice>({ table: "invoices", id: (r) => r.id, name: (r) => r.no, values: (r) => r.raw });
  const partnerNames = [...new Set(invoices.map((r) => r.partner))].sort((a, b) => a.localeCompare(b));
  const rows = kit
    .visible(invoices)
    .filter(
      (r) =>
        (tab === "all" || r.k === tab) &&
        (partner === "all" || r.partner === partner) &&
        matches(q, r.no, r.partner, r.period, r.amount, r.due, statusLabel(r.k)),
    );
  const narrowed = q.trim() !== "" || partner !== "all";
  const { rows: pageRows, bar } = usePagination(rows, { storageKey: "invoices", resetKey: `${tab}|${partner}|${q}` });

  return (
    <>
      <div
        className="tiles"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {[
          { key: "outstanding", value: outstanding, label: <>{t.outstanding}</> },
          { key: "overdue", value: overdue.value, label: <>{overdue.label}</> },
          {
            key: "billed",
            value: billed?.value ?? eur(0),
            label: billed ? (
              <>
                {t.billedIn(billed.month)}
                {billed.badge && (
                  <>
                    {" "}
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "1px 7px",
                        borderRadius: 99,
                        background: "#E6F6B0",
                        color: "#2E4304",
                      }}
                    >
                      {billed.badge}
                    </span>
                  </>
                )}
              </>
            ) : (
              <>{t.nothingBilled}</>
            ),
          },
        ].map((t) => (
          <div
            key={t.key}
            className="glass lift"
            style={{
              borderRadius: 22,
              padding: "14px 18px",
              display: "flex",
              alignItems: "center",
              gap: 14,
            }}
          >
            {CUBE}
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  font: `700 24px ${F.display}`,
                  letterSpacing: "-.03em",
                  color: "var(--text)",
                }}
              >
                <CountUp value={t.value} />
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="wrap" style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <section className="glass" style={{ flex: 1, minWidth: 0, borderRadius: 24, overflow: "hidden" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              padding: "12px 16px",
              flexWrap: "wrap",
            }}
          >
            <div
              role="tablist"
              aria-label={t.statusLabel}
              style={{
                display: "flex",
                gap: 4,
                padding: 4,
                borderRadius: 12,
                background: "var(--chip)",
              }}
            >
              {TABS.map((id) => {
                const sel = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={sel}
                    onClick={() => setTab(id)}
                    style={{
                      height: 34,
                      padding: "0 12px",
                      border: 0,
                      borderRadius: 9,
                      cursor: "pointer",
                      font: `600 13px ${F.body}`,
                      color: "var(--text)",
                      background: sel ? "var(--sel)" : "transparent",
                      boxShadow: sel ? "0 1px 3px rgba(0,0,0,.1)" : "none",
                    }}
                  >
                    {id === "all" ? tc.all : statusLabel(id)}
                  </button>
                );
              })}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <SearchBox
                label={t.searchInvoices}
                placeholder={t.searchInvoicesPlaceholder}
                height={36}
                width={210}
                value={q}
                onChange={setQ}
              />
              {partnerNames.length > 1 && (
                <Select
                  variant="pill"
                  label={t.partner}
                  height={36}
                  value={partner}
                  onChange={setPartner}
                  options={[{ value: "all", label: t.allPartners }, ...partnerNames.map((n) => ({ value: n, label: n }))]}
                  style={{ background: "transparent" }}
                />
              )}
              <button
                type="button"
                className={styles.linkBtn}
                style={{
                  padding: 0,
                  border: 0,
                  background: "transparent",
                  cursor: "pointer",
                  font: `600 13px ${F.body}`,
                  color: "var(--green)",
                }}
              >
                {t.downloadAll}
              </button>
            </div>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table
              className="mt"
              style={{
                width: "100%",
                minWidth: 720,
                borderCollapse: "collapse",
                fontSize: 14,
              }}
            >
              <thead>
                <tr
                  style={{
                    textAlign: "left",
                    fontSize: 12,
                    color: "var(--muted)",
                    background: "var(--head)",
                  }}
                >
                  <th style={{ ...th, padding: "10px 16px" }}>{t.colInvoice}</th>
                  <th style={th}>{t.partner}</th>
                  <th style={th}>{t.colPeriod}</th>
                  <th style={{ ...th, textAlign: "right" }}>{t.colAmount}</th>
                  <th style={th}>{t.colDue}</th>
                  <th style={th}>{t.colStatus}</th>
                  <th style={{ ...th, width: 46, padding: "10px 12px 10px 4px" }}>
                    <span className="sr-only-tc">{tc.actions}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <EmptyRow
                    colSpan={7}
                    icon={ICONS.invoicing}
                    title={
                      q.trim()
                        ? t.noInvoicesMatch(q.trim())
                        : tab === "all" && !narrowed
                          ? t.noInvoicesYet
                          : t.noInvoicesFiltered(tab === "all" ? null : statusLabel(tab), partner !== "all" ? partner : null)
                    }
                    action={
                      tab !== "all" || narrowed ? (
                        <EmptyAction
                          onClick={() => {
                            setTab("all");
                            setQ("");
                            setPartner("all");
                          }}
                        >
                          {narrowed ? t.clearSearchFilters : t.showAllInvoices}
                        </EmptyAction>
                      ) : undefined
                    }
                  >
                    {narrowed ? t.tryAnotherInvoice : tab === "all" ? t.invoicesShowUp : t.noInvoiceWithStatus}
                  </EmptyRow>
                )}
                {pageRows.map((r) => {
                  const st = STATUS[r.k];
                  return (
                    <tr key={r.id} className="hov" style={{ borderTop: "1px solid var(--row-line)" }} {...kit.rowProps(r)}>
                      <td
                        data-label={t.colInvoice}
                        style={{
                          padding: "12px 16px",
                          font: `500 13px ${F.mono}`,
                        }}
                      >
                        {kit.cell(r, "number", r.no)}
                      </td>
                      <td className="mt-main" style={{ ...td, fontWeight: 600 }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                          <PartnerLogo id={r.partnerId} name={r.partner} size={28} />
                          {r.partner}
                        </span>
                      </td>
                      <td data-label={t.colPeriod} style={{ ...td, color: "var(--text2)" }}>
                        {kit.cell(r, "period", r.period)}
                      </td>
                      <td
                        data-label={t.colAmount}
                        style={{
                          ...td,
                          textAlign: "right",
                          fontWeight: 600,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {kit.cell(r, "amount", r.amount, "right")}
                      </td>
                      <td
                        data-label={t.colDue}
                        style={{
                          ...td,
                          color: r.k === "overdue" ? "var(--crit)" : "var(--text2)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {kit.cell(r, r.k === "paid" ? "paid_on" : "due_on", r.due)}
                      </td>
                      <td data-label={t.colStatus} style={td}>
                        {kit.cell(
                          r,
                          "status",
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              fontSize: 12,
                              fontWeight: 600,
                              padding: "4px 10px",
                              borderRadius: 99,
                              whiteSpace: "nowrap",
                              background: st.bg,
                              color: st.fg,
                            }}
                          >
                            <span aria-hidden="true">{st.icon}</span>
                            {statusLabel(r.k)}
                          </span>,
                        )}
                      </td>
                      <td className="mt-act" style={{ textAlign: "right", padding: "12px 12px 12px 4px" }}>
                        {kit.menu(r)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.length > 0 && <Pagination {...bar} noun={t.invoicesNoun} />}
          {kit.dialogs}
        </section>

        <aside
          className="panel glass"
          style={{
            width: 320,
            flex: "none",
            borderRadius: 24,
            padding: 20,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{billed ? t.billedIn(billed.month) : t.billedPerPartner}</h2>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>{billed ? billed.sub : t.noInvoicesIssued}</div>
          </div>
          {bars.map((b, i) => (
            <div key={b.name} title={b.tip} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 14,
                }}
              >
                <span style={{ fontWeight: 500 }}>{b.name}</span>
                <span
                  style={{
                    fontWeight: 600,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {b.v}
                </span>
              </div>
              <div
                style={{
                  height: 10,
                  borderRadius: 99,
                  background: "var(--chip)",
                }}
              >
                <div
                  className="bar grow-x"
                  style={{
                    height: 10,
                    borderRadius: 99,
                    background: "var(--bar)",
                    width: b.w,
                    ["--r" as string]: i,
                  }}
                />
              </div>
            </div>
          ))}
          <div
            style={{
              marginTop: 4,
              padding: 14,
              borderRadius: 14,
              background: "var(--sel-row)",
              border: "1px solid var(--ok-line)",
              fontSize: 13,
              lineHeight: 1.5,
              color: "var(--text2)",
            }}
          >
            <b style={{ color: "var(--text)" }}>{t.weekInvoices(week.no)}</b> {t.weekInvoicesRest(week.range)}
          </div>
        </aside>
      </div>
    </>
  );
}
