"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { CountUp } from "@/components/CountUp";
import { Topbar } from "@/components/Topbar";
import { EmptyRow } from "@/components/EmptyState";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { matches } from "@/lib/search";
import { PartnerLogo } from "@/components/PartnerLogo";
import { useRowKit } from "@/components/table/useRowKit";
import type { FieldValue } from "@/lib/tables/types";
import { F } from "@/lib/fonts";
import { eur } from "@/lib/dates";
import { useT } from "@/lib/i18n/client";
import { RatesDialog, rateOn } from "./RatesDialog";
import styles from "./styles.module.css";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type Tile = { value: string; label: string };

export type Partner = {
  id: string;
  name: string;
  mono: string;
  depots: string;
  manager: string;
  drivers: number;
  open: number;
  /** "96%", or "—" when there is no roster to measure. */
  fill: string;
  /** Bar width in percent (0 when there is no roster). */
  fillPct: number;
  contract: string;
  /** Stored values of the editable fields (registry "partners"). */
  raw: Record<string, FieldValue>;
  /** Standard driver rates per invoice line, newest first. */
  standard: StandardRate[];
  /** The lines this partner's invoices have, by description, in their order. */
  lines: string[];
};

/** A partner's standard driver rate for one invoice line, from a month on. Null: nothing for that line. */
export type StandardRate = { line: string; from: string; rate: number | null };

export type ReqKey = "ok" | "urgent" | "warn" | "open";
const REQ: Record<ReqKey, { bg: string; fg: string; icon: string }> = {
  ok: { bg: "var(--ok-bg)", fg: "var(--ok)", icon: "✓" },
  urgent: { bg: "var(--crit-bg)", fg: "var(--crit)", icon: "!" },
  warn: { bg: "var(--warn-bg)", fg: "var(--warn)", icon: "→" },
  open: { bg: "var(--chip)", fg: "var(--text2)", icon: "○" },
};

export type Depot = {
  id: string;
  name: string;
  area: string;
  drivers: number;
  shift: string;
  contact: string;
  req: string;
  st: ReqKey;
  /** Stored values of the editable fields (registry "depots"). */
  raw: Record<string, FieldValue>;
};

export type PartnersData = {
  tiles: Tile[];
  partners: Partner[];
  depots: Depot[];
  /** Null when the user may not see pay (Invoicing). */
  rates: { canEdit: boolean; ready: boolean; today: string } | null;
};

const CUBE = (
  <svg viewBox="0 0 28 28" aria-hidden="true" style={{ width: 28, height: 28, flex: "none" }}>
    <path d="M14 2L26 9L14 16L2 9Z" fill="#37B34A" />
    <path d="M2 9L14 16V27L2 20Z" fill="#006838" />
    <path d="M26 9L14 16V27L26 20Z" fill="#009345" />
  </svg>
);

const glassPanel = {
  background: "var(--glass)",
  border: "1px solid var(--glass-line)",
  backdropFilter: "blur(28px) saturate(1.6)",
  WebkitBackdropFilter: "blur(28px) saturate(1.6)",
  boxShadow: "var(--glass-sh)",
} as const;

/** Placeholder link (`href="#"` in the design) rendered as a button that looks like `.app a`. */
const linkBtn = {
  padding: 0,
  border: 0,
  background: "transparent",
  color: "var(--green)",
  font: `600 13px ${F.body}`,
  cursor: "pointer",
} as const;

// ── View ──────────────────────────────────────────────────────────────────

/** Rates keep a third decimal when they have one (€ 0,125). */
const rateText = (v: number) => eur(v, Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? 3 : 2);

export function PartnersView({ tiles, partners, depots, rates }: PartnersData) {
  const t = useT("partners");
  const [ratesOf, setRatesOf] = useState<Partner | null>(null);
  const page = useT("pages").app.partners;
  // Partners are a few cards, not a table: no checkboxes there. The depots table below has them.
  const partnerKit = useRowKit<Partner>({ table: "partners", id: (p) => p.id, name: (p) => p.name, values: (p) => p.raw, bulk: false });
  const depotKit = useRowKit<Depot>({ table: "depots", id: (d) => d.id, name: (d) => d.name, values: (d) => d.raw });
  const [q, setQ] = useState("");
  const [reqFilter, setReqFilter] = useState<"all" | "urgent" | "open" | "ok">("all");
  const shownDepots = depotKit
    .visible(depots)
    .filter(
      (d) =>
        (reqFilter === "all" ||
          (reqFilter === "urgent" && d.st === "urgent") ||
          (reqFilter === "open" && (d.st === "warn" || d.st === "open")) ||
          (reqFilter === "ok" && d.st === "ok")) &&
        matches(q, d.name, d.area, d.contact, d.shift, d.req),
    );
  const { rows: pageDepots, bar } = usePagination(shownDepots, { storageKey: "depots", resetKey: `${reqFilter}|${q}` });
  return (
    <>
      <Topbar eyebrow={page.eyebrow} heading={page.heading} />

      <div
        className="tiles"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {tiles.map((tile) => (
          <div
            key={tile.label}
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
                <CountUp value={tile.value} />
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{tile.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div
        className="g3"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {partnerKit.visible(partners).map((p) => (
          <article
            key={p.id}
            {...partnerKit.rowProps(p)}
            className="pc"
            style={{
              ...glassPanel,
              borderRadius: 24,
              padding: "18px 20px",
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <PartnerLogo id={p.id} name={p.name} size={44} />
              <div style={{ flex: 1, minWidth: 0 }}>
                {partnerKit.cell(p, "name", <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{p.name}</h2>)}
                <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
                  {p.depots} · {p.manager}
                </div>
              </div>
              {partnerKit.menu(p)}
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                gap: 8,
              }}
            >
              <div>
                <div style={{ font: `700 20px ${F.display}` }}>{p.drivers}</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.card.activeDrivers}</div>
              </div>
              <div>
                <div
                  style={{
                    font: `700 20px ${F.display}`,
                    color: p.open > 0 ? "var(--warn)" : "var(--text)",
                  }}
                >
                  {p.open}
                </div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.card.stillToFill}</div>
              </div>
              <div>
                <div style={{ font: `700 20px ${F.display}` }}>{p.fill}</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.card.fillRate}</div>
              </div>
            </div>

            <div style={{ height: 6, borderRadius: 99, background: "var(--chip)" }}>
              <div
                className="grow-x"
                style={{
                  height: 6,
                  borderRadius: 99,
                  background: "var(--bar)",
                  width: `${p.fillPct}%`,
                }}
              />
            </div>

            {rates &&
              (() => {
                // The rates that apply this month, for the lines the partner's invoices have, in their order.
                const month = `${rates.today.slice(0, 7)}-01`;
                const lines = [...p.lines, ...p.standard.map((x) => x.line).filter((l) => !p.lines.includes(l))];
                const parts = lines
                  .map((l) => [l, rateOn(p.standard, l, month)?.rate ?? null] as const)
                  .filter(([, r]) => r !== null)
                  .map(([l, r]) => `${rateText(r as number)} / ${l}`);
                return (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      justifyContent: "space-between",
                      gap: 12,
                      padding: "10px 12px",
                      borderRadius: 14,
                      background: "var(--chip)",
                      fontSize: 13,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.rates.title}</div>
                      <div
                        style={{ marginTop: 2, color: parts.length ? "var(--text)" : "var(--muted)", fontVariantNumeric: "tabular-nums" }}
                      >
                        {parts.length ? parts.join(" · ") : t.rates.none}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={styles.linkBtn}
                      style={{ ...linkBtn, flex: "none" }}
                      aria-label={t.rates.editLabel(p.name)}
                      onClick={() => setRatesOf(p)}
                    >
                      {rates.canEdit && rates.ready ? t.rates.edit : t.rates.view}
                    </button>
                  </div>
                );
              })()}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 13,
                color: "var(--muted)",
              }}
            >
              {partnerKit.cell(p, "contract_renews_on", <span>{p.contract}</span>)}
              <button type="button" className={styles.linkBtn} style={linkBtn}>
                {t.card.view}
              </button>
            </div>
          </article>
        ))}

        <button
          type="button"
          className="btn2"
          style={{
            borderRadius: 22,
            border: "1.5px dashed var(--line-strong)",
            background: "transparent",
            color: "var(--text2)",
            cursor: "pointer",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            font: `600 14px ${F.body}`,
            minHeight: 180,
          }}
        >
          <span
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              display: "grid",
              placeItems: "center",
              background: "var(--tint)",
              color: "var(--green)",
            }}
          >
            <Icon d={ICONS.plus} size={20} strokeWidth={2.2} />
          </span>
          {t.addPartner}
        </button>
      </div>

      <section style={{ ...glassPanel, borderRadius: 24, overflow: "hidden" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "16px 20px",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t.depotsHeading}</h2>
            <span style={{ fontSize: 13, color: "var(--muted)" }}>{t.depotsInRegion(depots.length)}</span>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <SearchBox label={t.searchLabel} placeholder={t.searchPlaceholder} height={40} width={210} value={q} onChange={setQ} />
            <Select
              variant="pill"
              label={t.requests}
              height={40}
              value={reqFilter}
              onChange={(v) => setReqFilter(v as typeof reqFilter)}
              options={[
                { value: "all", label: t.reqFilter.all },
                { value: "urgent", label: t.reqFilter.urgent },
                { value: "open", label: t.reqFilter.open },
                { value: "ok", label: t.reqFilter.ok },
              ]}
              style={{ background: "transparent" }}
            />
          </div>
        </div>
        {depotKit.bulk.bar(shownDepots)}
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
                {depotKit.bulk.headCell(pageDepots)}
                <th style={{ fontWeight: 500, padding: depotKit.bulk.on ? "10px 8px" : "10px 20px" }}>{t.cols.depot}</th>
                <th style={{ fontWeight: 500, padding: "10px 8px" }}>{t.cols.area}</th>
                <th style={{ fontWeight: 500, padding: "10px 8px" }}>{t.cols.drivers}</th>
                <th style={{ fontWeight: 500, padding: "10px 8px" }}>{t.cols.shiftStart}</th>
                <th style={{ fontWeight: 500, padding: "10px 8px" }}>{t.cols.contact}</th>
                <th style={{ fontWeight: 500, padding: "10px 8px" }}>{t.cols.requests}</th>
                <th style={{ width: 46 }}>
                  <span className="sr-only-tc">{t.cols.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {depots.length > 0 && shownDepots.length === 0 && (
                <EmptyRow
                  colSpan={7 + depotKit.bulk.cols}
                  icon={ICONS.partners}
                  title={q.trim() ? t.empty.match(q.trim()) : t.empty.filtered}
                >
                  {t.empty.filteredBody}
                </EmptyRow>
              )}
              {depots.length === 0 && (
                <EmptyRow colSpan={7 + depotKit.bulk.cols} icon={ICONS.partners} title={t.empty.noneTitle}>
                  {t.empty.noneBody}
                </EmptyRow>
              )}
              {pageDepots.map((d) => {
                const st = REQ[d.st];
                return (
                  <tr key={d.id} {...depotKit.rowProps(d)} className="hov" style={{ borderTop: "1px solid var(--row-line)" }}>
                    {depotKit.bulk.cell(d)}
                    <td className="mt-main" style={{ padding: depotKit.bulk.on ? "11px 8px" : "11px 20px", fontWeight: 600 }}>
                      {d.name}
                    </td>
                    <td data-label={t.cols.area} style={{ padding: "11px 8px", color: "var(--text2)" }}>
                      {depotKit.cell(d, "district", d.area)}
                    </td>
                    <td
                      data-label={t.cols.drivers}
                      style={{
                        padding: "11px 8px",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {d.drivers}
                    </td>
                    <td
                      data-label={t.cols.shiftStart}
                      style={{
                        padding: "11px 8px",
                        font: `400 13px ${F.mono}`,
                        color: "var(--text2)",
                      }}
                    >
                      {depotKit.cell(d, "shift_times", d.shift)}
                    </td>
                    <td data-label={t.cols.contact} style={{ padding: "11px 8px", color: "var(--text2)" }}>
                      {depotKit.cell(d, "contact", d.contact)}
                    </td>
                    <td data-label={t.cols.requests} style={{ padding: "11px 8px" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          padding: "4px 10px",
                          borderRadius: 99,
                          background: st.bg,
                          color: st.fg,
                        }}
                      >
                        <span aria-hidden="true">{st.icon}</span>
                        {d.req}
                      </span>
                    </td>
                    <td className="mt-act" style={{ textAlign: "right", padding: "6px 12px 6px 4px" }}>
                      {depotKit.menu(d)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {shownDepots.length > 0 && <Pagination {...bar} noun={t.depotNoun} />}
      </section>
      {partnerKit.dialogs}
      {depotKit.dialogs}
      {rates && (
        <RatesDialog
          open={ratesOf !== null}
          partner={ratesOf ?? { id: "", name: "" }}
          standard={ratesOf?.standard ?? []}
          lines={ratesOf?.lines ?? []}
          today={rates.today}
          editable={rates.canEdit && rates.ready}
          note={rates.ready ? undefined : t.rates.notReady}
          onClose={() => setRatesOf(null)}
        />
      )}
    </>
  );
}
