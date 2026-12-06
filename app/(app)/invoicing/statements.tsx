"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type DragEvent, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { CountUp } from "@/components/CountUp";
import { Icon, ICONS } from "@/components/Icon";
import { eur, num as fmtNum, parseNum } from "@/lib/dates";
import { useT } from "@/lib/i18n/client";
import { EmptyRow } from "@/components/EmptyState";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { matches } from "@/lib/search";
import { PartnerLogo } from "@/components/PartnerLogo";
import { Select } from "@/components/Select";
import { useRowKit } from "@/components/table/useRowKit";
import { F } from "@/lib/fonts";
import type { FieldValue } from "@/lib/tables/types";
import { createClient } from "@/lib/supabase/client";
import { deleteStatement, importStatement, saveStatementPay, type PayAssignment } from "./actions";
import styles from "./styles.module.css";
import { logEvent } from "@/lib/activity";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type StatementSummary = {
  id: string;
  partner: string;
  partnerId: string | null;
  number: string;
  period: string;
  /** Total excl. VAT, e.g. "€70,621.07". */
  total: string;
  routes: number;
  /** Routes with a driver pay filled in. */
  assigned: number;
  /** Billed minus driver pay over the routes that have pay; null when none has. */
  margin: string | null;
  imported: string;
  /** Stored values of the editable fields (registry "partner_statements"). */
  raw: Record<string, FieldValue>;
};
export type StatementLine = {
  description: string;
  /** "3 Nov" when the line belongs to one day. */
  date: string | null;
  quantity: number | null;
  unitPrice: number | null;
  amount: number;
  remark: string | null;
};
export type StatementRoute = {
  id: string;
  code: string;
  label: string | null;
  /** Sum of the route's lines. */
  amount: number;
  printedSubtotal: number | null;
  driverId: string | null;
  pay: number | null;
  lines: StatementLine[];
};
export type StatementDetail = {
  id: string;
  partner: string;
  partnerId: string | null;
  printedPartner: string;
  number: string | null;
  date: string | null;
  period: string;
  currency: string;
  /** What the partner groups lines by: "Route", "Tour", "Driver"… */
  groupLabel: string;
  totalExcl: number | null;
  vatRate: number | null;
  vat: number | null;
  totalIncl: number | null;
  notes: string | null;
  filePath: string;
  fileName: string;
  imported: string;
  routes: StatementRoute[];
};
/** A driver to assign to a route; partnerIds lists every partner they are placed with. */
export type StatementDriver = { id: string; name: string; partnerIds: string[]; status: string };
export type StatementsData = {
  list: StatementSummary[];
  selected: StatementDetail | null;
  drivers: StatementDriver[];
};

// ── Helpers ───────────────────────────────────────────────────────────────

const BUCKET = "partner-statements";
const MAX_BYTES = 20 * 1024 * 1024;

const money = (v: number) => eur(v, 2);
const near = (a: number, b: number) => Math.abs(a - b) < 0.005;

/** "1.234,56", "1234.56", "€ 1 234,5" → number; "" → null; garbage, negative or more than two decimals → NaN. */
function parseMoney(s: string): number | null {
  if (s.replace(/[€\s]/g, "") === "") return null;
  const v = parseNum(s);
  return v === null || v < 0 || Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? NaN : v;
}
/** Unit prices keep extra decimals when they have them (e.g. €0.125). */
const unitPrice = (v: number) => eur(v, Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? 4 : 2);
const payText = (v: number | null) => (v === null ? "" : fmtNum(v, 2, 2));
const qty = (v: number) => fmtNum(v, 3);

const th: CSSProperties = { fontWeight: 500, padding: "10px 8px", whiteSpace: "nowrap" };
const td: CSSProperties = { padding: "10px 8px" };
const num: CSSProperties = { textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };

const btnGhost: CSSProperties = {
  height: 34,
  padding: "0 12px",
  borderRadius: 11,
  border: "1px solid var(--line)",
  background: "var(--field)",
  font: `600 12px ${F.body}`,
  color: "var(--text)",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  whiteSpace: "nowrap",
};
const btnPrimary: CSSProperties = {
  ...btnGhost,
  height: 40,
  padding: "0 16px",
  border: 0,
  background: "var(--btn)",
  color: "#FFFFFF",
  fontSize: 14,
};

function Chip({ tone, children, title }: { tone: "ok" | "warn" | "crit" | "info" | "plain"; children: ReactNode; title?: string }) {
  const c = {
    ok: ["var(--ok-bg)", "var(--ok)"],
    warn: ["var(--warn-bg)", "var(--warn)"],
    crit: ["var(--crit-bg)", "var(--crit)"],
    info: ["var(--info-bg)", "var(--info)"],
    plain: ["var(--chip)", "var(--text2)"],
  }[tone];
  return (
    <span
      title={title}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        fontSize: 12,
        fontWeight: 600,
        padding: "3px 9px",
        borderRadius: 99,
        whiteSpace: "nowrap",
        background: c[0],
        color: c[1],
      }}
    >
      {children}
    </span>
  );
}

type Toast = { msg: string; error?: boolean };

function useToast() {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = (msg: string, error = false) => {
    setToast({ msg, error });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 4200);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const node = toast && (
    <div
      role={toast.error ? "alert" : "status"}
      className="confirm-in"
      style={{
        position: "fixed",
        right: 28,
        bottom: 28,
        zIndex: 60,
        alignItems: "center",
        gap: 10,
        padding: "12px 16px",
        borderRadius: 16,
        background: "#063A1F",
        color: "#FFFFFF",
        fontSize: 14,
        fontWeight: 600,
        boxShadow: "0 20px 40px -16px rgba(0,0,0,.5)",
        maxWidth: 420,
      }}
    >
      <span
        style={{
          width: 22,
          height: 22,
          flex: "none",
          borderRadius: "50%",
          display: "grid",
          placeItems: "center",
          background: toast.error ? "#FFD3CC" : "#D4F25A",
          color: toast.error ? "#7A1607" : "#1B2A06",
        }}
      >
        {toast.error ? "!" : "✓"}
      </span>
      {toast.msg}
    </div>
  );
  return { show, node };
}

// ── Tab ───────────────────────────────────────────────────────────────────

export function StatementsTab({ list, selected, drivers }: StatementsData) {
  const router = useRouter();
  const [navPending, startNav] = useTransition();
  const toast = useToast();
  const go = (id: string | null) =>
    startNav(() => router.push(id ? `/invoicing?tab=statements&statement=${id}` : "/invoicing?tab=statements", { scroll: false }));

  return (
    <div className="contents">
      {selected ? (
        <StatementReview key={selected.id} s={selected} drivers={drivers} onBack={() => go(null)} toast={toast.show} pending={navPending} />
      ) : (
        <>
          <Uploader onImported={(id) => go(id)} toast={toast.show} />
          <History list={list} onOpen={go} pending={navPending} />
        </>
      )}
      {toast.node}
    </div>
  );
}

// ── Upload ────────────────────────────────────────────────────────────────

type Phase =
  | { kind: "idle" }
  | { kind: "uploading"; name: string }
  | { kind: "reading"; name: string; started: number }
  | { kind: "error"; msg: string };

function Uploader({ onImported, toast }: { onImported: (id: string) => void; toast: (m: string, e?: boolean) => void }) {
  const t = useT("invoicing").statements;
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [over, setOver] = useState(false);
  const [now, setNow] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const busy = phase.kind === "uploading" || phase.kind === "reading";

  useEffect(() => {
    if (phase.kind !== "reading") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase.kind]);

  async function handle(file: File | undefined) {
    if (!file || busy) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setPhase({ kind: "error", msg: t.onlyPdf });
      return;
    }
    if (file.size > MAX_BYTES) {
      setPhase({ kind: "error", msg: t.tooLarge });
      return;
    }

    setPhase({ kind: "uploading", name: file.name });
    const path = `${new Date().getFullYear()}/${crypto.randomUUID()}.pdf`;
    const { error: upError } = await createClient().storage.from(BUCKET).upload(path, file, { contentType: "application/pdf" });
    if (upError) {
      setPhase({ kind: "error", msg: t.uploadFailed });
      return;
    }

    const started = Date.now();
    setNow(started);
    setPhase({ kind: "reading", name: file.name, started });
    const res = await importStatement(path, file.name).catch(() => ({ ok: false as const, error: t.connectionLost }));
    if (!res.ok) {
      setPhase({ kind: "error", msg: res.error });
      return;
    }
    setPhase({ kind: "idle" });
    toast(t.imported);
    onImported(res.id);
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void handle(e.dataTransfer.files?.[0]);
  };

  const secs = phase.kind === "reading" ? Math.max(0, Math.round((now - phase.started) / 1000)) : 0;

  return (
    <section className="glass" style={{ borderRadius: 24, padding: 20 }}>
      <div
        style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 14 }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t.importTitle}</h2>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>{t.importIntro}</div>
        </div>
      </div>

      <div
        role="button"
        tabIndex={busy ? -1 : 0}
        aria-disabled={busy}
        aria-label={t.chooseLabel}
        onClick={() => !busy && input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !busy && (e.preventDefault(), input.current?.click())}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        style={{
          position: "relative",
          overflow: "hidden",
          borderRadius: 18,
          border: `1.5px dashed ${over ? "var(--green)" : phase.kind === "error" ? "var(--crit-line)" : "var(--line-strong)"}`,
          background: over ? "var(--tint)" : "var(--field)",
          padding: "26px 20px",
          display: "flex",
          alignItems: "center",
          gap: 16,
          cursor: busy ? "progress" : "pointer",
          transition: "border-color .2s, background-color .2s",
        }}
      >
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          hidden
          onChange={(e) => {
            void handle(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <div
          aria-hidden="true"
          style={{
            width: 48,
            height: 48,
            flex: "none",
            borderRadius: 14,
            display: "grid",
            placeItems: "center",
            background: busy ? "var(--tint)" : "var(--chip)",
            color: "var(--green)",
          }}
        >
          {busy ? (
            <span className={styles.spin} style={spinner} />
          ) : (
            <Icon d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" size={22} />
          )}
        </div>
        <div style={{ minWidth: 0, flex: 1 }} aria-live="polite">
          {phase.kind === "uploading" && (
            <>
              <div style={{ fontWeight: 600 }}>{t.uploading(phase.name)}</div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.storing}</div>
            </>
          )}
          {phase.kind === "reading" && (
            <>
              <div style={{ fontWeight: 600 }}>{t.reading(phase.name, secs)}</div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.readingNote}</div>
            </>
          )}
          {(phase.kind === "idle" || phase.kind === "error") && (
            <>
              <div style={{ fontWeight: 600 }}>
                {t.dropOr} <span style={{ color: "var(--green)" }}>{t.chooseFile}</span>
              </div>
              <div
                style={{ fontSize: 13, color: phase.kind === "error" ? "var(--crit)" : "var(--muted)", marginTop: 2 }}
                role={phase.kind === "error" ? "alert" : undefined}
              >
                {phase.kind === "error" ? phase.msg : t.dropHint}
              </div>
            </>
          )}
        </div>
        {busy && (
          <div
            aria-hidden="true"
            className={styles.scan}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: 3,
              background: "linear-gradient(90deg, transparent, var(--bar), transparent)",
            }}
          />
        )}
      </div>
    </section>
  );
}

const spinner: CSSProperties = {
  width: 20,
  height: 20,
  borderRadius: "50%",
  border: "2.5px solid var(--ok-line)",
  borderTopColor: "var(--green)",
  display: "inline-block",
};

// ── History ───────────────────────────────────────────────────────────────

function History({ list, onOpen, pending }: { list: StatementSummary[]; onOpen: (id: string) => void; pending: boolean }) {
  const ti = useT("invoicing");
  const t = ti.statements;
  const tc = useT("common");
  const [q, setQ] = useState("");
  const [partner, setPartner] = useState("all");
  // A row opens its statement on click, so its cells do not edit on double-click: Edit is in the ⋯ menu.
  const kit = useRowKit<StatementSummary>({
    table: "partner_statements",
    id: (s) => s.id,
    name: (s) => (s.number === "—" ? s.partner : `${s.partner} ${s.number}`),
    values: (s) => s.raw,
    dialogFields: ["invoice_number", "invoice_date", "period_start", "period_end", "notes"],
    actions: (s) => [{ label: t.openStatement, icon: ICONS.invoicing, onSelect: () => onOpen(s.id) }],
  });
  const partnerNames = [...new Set(list.map((s) => s.partner))].sort((a, b) => a.localeCompare(b));
  const shown = kit
    .visible(list)
    .filter((s) => (partner === "all" || s.partner === partner) && matches(q, s.partner, s.number, s.period, s.total, s.imported));
  const { rows: pageList, bar } = usePagination(shown, { storageKey: "statements", resetKey: `${partner}|${q}` });
  return (
    <section className="glass" style={{ borderRadius: 24, overflow: "hidden", opacity: pending ? 0.6 : 1, transition: "opacity .2s" }}>
      <div
        style={{ padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t.importedTitle}</h2>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>{t.statementCount(list.length)}</span>
        </div>
        {list.length > 0 && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <SearchBox
              label={t.searchStatements}
              placeholder={t.searchStatementsPlaceholder}
              height={36}
              width={210}
              value={q}
              onChange={setQ}
            />
            {partnerNames.length > 1 && (
              <Select
                variant="pill"
                label={ti.partner}
                height={36}
                value={partner}
                onChange={setPartner}
                options={[{ value: "all", label: ti.allPartners }, ...partnerNames.map((n) => ({ value: n, label: n }))]}
                style={{ background: "transparent" }}
              />
            )}
          </div>
        )}
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="mt" style={{ width: "100%", minWidth: 760, borderCollapse: "collapse", fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: "left", fontSize: 12, color: "var(--muted)", background: "var(--head)" }}>
              <th style={{ ...th, padding: "10px 16px" }}>{ti.partner}</th>
              <th style={th}>{ti.colInvoice}</th>
              <th style={th}>{ti.colPeriod}</th>
              <th style={{ ...th, textAlign: "right" }}>{t.colTotalExcl}</th>
              <th style={th}>{t.colDriverPay}</th>
              <th style={{ ...th, textAlign: "right" }}>{t.colMargin}</th>
              <th style={th}>{t.colImported}</th>
              <th style={{ ...th, width: 46, padding: "10px 12px 10px 4px" }}>
                <span className="sr-only-tc">{tc.actions}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <EmptyRow colSpan={8} icon={ICONS.invoicing} title={t.noneImported}>
                {t.noneImportedText}
              </EmptyRow>
            )}
            {list.length > 0 && shown.length === 0 && (
              <EmptyRow colSpan={8} icon={ICONS.invoicing} title={q.trim() ? t.noStatementsMatch(q.trim()) : t.noStatementsForPartner}>
                {t.tryAnotherStatement}
              </EmptyRow>
            )}
            {pageList.map((s) => {
              const pct = s.routes ? (s.assigned / s.routes) * 100 : 0;
              return (
                <tr
                  key={s.id}
                  className="hov"
                  tabIndex={0}
                  onClick={() => onOpen(s.id)}
                  onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && onOpen(s.id)}
                  style={{ borderTop: "1px solid var(--row-line)", cursor: "pointer" }}
                  aria-label={t.openLabel(s.partner, s.number)}
                  {...kit.rowProps(s)}
                >
                  <td className="mt-main" style={{ padding: "12px 16px", fontWeight: 600 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                      <PartnerLogo id={s.partnerId} name={s.partner} size={28} />
                      {s.partner}
                    </span>
                  </td>
                  <td data-label={ti.colInvoice} style={{ ...td, font: `500 13px ${F.mono}` }}>
                    {s.number}
                  </td>
                  <td data-label={ti.colPeriod} style={{ ...td, color: "var(--text2)", whiteSpace: "nowrap" }}>
                    {s.period}
                  </td>
                  <td data-label={t.colTotalExcl} style={{ ...td, ...num, fontWeight: 600 }}>
                    {s.total}
                  </td>
                  <td className="mt-full" data-label={t.colDriverPay} style={td}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 150 }}>
                      <div style={{ flex: 1, height: 6, borderRadius: 99, background: "var(--chip)", overflow: "hidden" }}>
                        <div
                          style={{
                            width: `${pct}%`,
                            height: "100%",
                            borderRadius: 99,
                            background: pct === 100 ? "var(--bar)" : "var(--warn)",
                          }}
                        />
                      </div>
                      <span style={{ fontSize: 12, color: "var(--muted)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                        {t.routesAssigned(s.assigned, s.routes)}
                      </span>
                    </div>
                  </td>
                  <td data-label={t.colMargin} style={{ ...td, ...num, fontWeight: 600, color: s.margin ? "var(--text)" : "var(--faint)" }}>
                    {s.margin ?? "—"}
                  </td>
                  <td data-label={t.colImported} style={{ ...td, color: "var(--text2)", whiteSpace: "nowrap" }}>
                    {s.imported}
                  </td>
                  <td className="mt-act" style={{ textAlign: "right", padding: "12px 12px 12px 4px" }}>
                    {kit.menu(s)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {shown.length > 0 && <Pagination {...bar} noun={t.statementsNoun} />}
      {kit.dialogs}
    </section>
  );
}

// ── Review one statement ──────────────────────────────────────────────────

type Edit = { driverId: string; pay: string };

function StatementReview({
  s,
  drivers,
  onBack,
  toast,
  pending,
}: {
  s: StatementDetail;
  drivers: StatementDriver[];
  onBack: () => void;
  toast: (m: string, e?: boolean) => void;
  pending: boolean;
}) {
  const router = useRouter();
  const t = useT("invoicing").statements;
  const tc = useT("common");
  const saved = useMemo(
    () => Object.fromEntries(s.routes.map((r) => [r.id, { driverId: r.driverId ?? "", pay: payText(r.pay) }])),
    [s.routes],
  );
  const [edits, setEdits] = useState<Record<string, Edit>>(saved);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [saving, startSave] = useTransition();
  const [deleting, startDelete] = useTransition();

  // After a save the server sends fresh rows: take them as the new baseline.
  const [base, setBase] = useState(saved);
  if (base !== saved) {
    setBase(saved);
    setEdits(saved);
  }

  // The word the partner groups lines by ("route", "tour"…), as printed on the document.
  const unit = s.groupLabel.charAt(0).toUpperCase() + s.groupLabel.slice(1);
  const unitWord = unit.toLowerCase();
  const unitsWord = t.unitPlural(unitWord);

  const worksHere = (d: StatementDriver) => !!s.partnerId && d.partnerIds.includes(s.partnerId);
  const own = drivers.filter(worksHere);
  const others = drivers.filter((d) => !worksHere(d));

  const rows = s.routes.map((r) => {
    const e = edits[r.id];
    const pay = parseMoney(e.pay);
    const invalid = Number.isNaN(pay);
    const payNum = invalid ? null : pay;
    const changed = e.driverId !== saved[r.id].driverId || e.pay.trim() !== saved[r.id].pay;
    return { r, e, payNum, invalid, changed, margin: payNum === null ? null : r.amount - payNum };
  });

  // Search and filter. Rows with unsaved changes stay visible, so a route does not vanish while you edit it.
  const [routeQ, setRouteQ] = useState("");
  const [routeFilter, setRouteFilter] = useState<"all" | "unassigned" | "assigned" | "changed" | "mismatch">("all");
  const driverName = new Map(drivers.map((d) => [d.id, d.name]));
  const shownRows = rows.filter(
    (x) =>
      (routeFilter === "all" ||
        (routeFilter === "unassigned" && (!x.e.driverId || x.changed)) ||
        (routeFilter === "assigned" && (!!x.e.driverId || x.changed)) ||
        (routeFilter === "changed" && x.changed) ||
        (routeFilter === "mismatch" && x.r.printedSubtotal !== null && !near(x.r.printedSubtotal, x.r.amount))) &&
      matches(routeQ, x.r.code, x.r.label, x.e.driverId ? driverName.get(x.e.driverId) : null, ...x.r.lines.map((l) => l.description)),
  );
  // Totals below the table cover the whole statement; the table shows one page of the routes that match.
  const { rows: pageRows, bar } = usePagination(shownRows, {
    storageKey: "statement-routes",
    resetKey: `${s.id}|${routeFilter}|${routeQ}`,
  });
  const billed = s.routes.reduce((t, r) => t + r.amount, 0);
  const withPay = rows.filter((x) => x.payNum !== null);
  const payTotal = withPay.reduce((t, x) => t + (x.payNum ?? 0), 0);
  const billedWithPay = withPay.reduce((t, x) => t + x.r.amount, 0);
  const margin = billedWithPay - payTotal;
  const marginPct = billedWithPay > 0 ? (margin / billedWithPay) * 100 : null;
  const dirty = rows.filter((x) => x.changed);
  const anyInvalid = rows.some((x) => x.invalid);
  const subtotalIssues = rows.filter((x) => x.r.printedSubtotal !== null && !near(x.r.printedSubtotal, x.r.amount));
  const totalOk = s.totalExcl === null ? null : near(s.totalExcl, billed);
  const vatOk = s.totalExcl === null || s.vat === null || s.totalIncl === null ? null : near(s.totalExcl + s.vat, s.totalIncl);

  const set = (id: string, patch: Partial<Edit>) => setEdits((m) => ({ ...m, [id]: { ...m[id], ...patch } }));
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function save() {
    if (anyInvalid || dirty.length === 0) return;
    const assignments: PayAssignment[] = dirty.map((x) => ({ routeId: x.r.id, driverId: x.e.driverId || null, pay: x.payNum }));
    startSave(async () => {
      const res = await saveStatementPay(s.id, assignments);
      if (res.ok) toast(t.paySaved(dirty.length));
      else toast(res.error, true);
    });
  }

  const [confirmDelete, setConfirmDelete] = useState(false);

  function remove() {
    setConfirmDelete(false);
    startDelete(async () => {
      const res = await deleteStatement(s.id);
      if (res.ok) {
        toast(t.deleted);
        router.push("/invoicing?tab=statements", { scroll: false });
      } else toast(res.error, true);
    });
  }

  async function viewPdf() {
    const w = window.open("", "_blank");
    const sb = createClient();
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(s.filePath, 300);
    if (error || !data) {
      w?.close();
      toast(t.pdfFailed, true);
      return;
    }
    void logEvent(sb, "opened_file", [s.printedPartner, s.number].filter(Boolean).join(" "), {
      table: "partner_statements",
      record: s.id,
      file: s.fileName,
    });
    if (w) w.location.href = data.signedUrl;
    else window.location.href = data.signedUrl;
  }

  const tiles = [
    {
      key: "billed",
      value: money(s.totalExcl ?? billed),
      label: t.billedExcl,
      badge:
        totalOk === null ? null : totalOk ? (
          <Chip tone="ok" title={t.linesMatchTitle}>
            {t.linesMatch}
          </Chip>
        ) : (
          <Chip tone="crit" title={t.linesAddUpTo(money(billed))}>
            {t.linesDiffer(money(Math.abs(billed - (s.totalExcl ?? 0))))}
          </Chip>
        ),
    },
    {
      key: "pay",
      value: money(payTotal),
      label: t.driverPay,
      badge: <Chip tone={withPay.length === rows.length ? "ok" : "warn"}>{t.unitsDone(withPay.length, rows.length, unitsWord)}</Chip>,
    },
    {
      key: "margin",
      value: withPay.length ? money(margin) : "—",
      label: t.margin,
      badge:
        marginPct === null ? (
          <Chip tone="plain">{t.fillInPay}</Chip>
        ) : (
          <Chip tone={margin >= 0 ? "ok" : "crit"}>{fmtNum(marginPct, 1, 1)}%</Chip>
        ),
    },
  ];

  return (
    <>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          opacity: pending ? 0.6 : 1,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          <button type="button" className="btn2" onClick={onBack} style={btnGhost} aria-label={t.backLabel}>
            {t.allStatements}
          </button>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                font: `700 20px ${F.display}`,
                letterSpacing: "-.02em",
                display: "flex",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <PartnerLogo id={s.partnerId} name={s.partner} size={36} />
              {s.partner} <span style={{ font: `500 15px ${F.mono}`, color: "var(--text2)" }}>{s.number ?? t.noNumber}</span>
              {!s.partnerId && (
                <Chip tone="warn" title={t.printedAs(s.printedPartner)}>
                  {t.unknownPartner}
                </Chip>
              )}
            </div>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.meta(s.period, s.date, s.imported)}</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn2" onClick={viewPdf} style={btnGhost} title={s.fileName}>
            <Icon d={ICONS.invoicing} size={14} /> {t.viewPdf}
          </button>
          <button
            type="button"
            className="btn2"
            onClick={() => setConfirmDelete(true)}
            disabled={deleting}
            style={{ ...btnGhost, color: "var(--crit)" }}
          >
            {deleting ? tc.deleting : tc.delete}
          </button>
        </div>
      </div>

      <div className="tiles" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 16 }}>
        {tiles.map((t) => (
          <div key={t.key} className="glass lift" style={{ borderRadius: 22, padding: "14px 18px" }}>
            <div
              style={{ font: `700 24px ${F.display}`, letterSpacing: "-.03em", color: "var(--text)", fontVariantNumeric: "tabular-nums" }}
            >
              {t.value === "—" ? "—" : <CountUp value={t.value} />}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, color: "var(--muted)" }}>{t.label}</span>
              {t.badge}
            </div>
          </div>
        ))}
      </div>

      {(s.notes || subtotalIssues.length > 0 || vatOk === false) && (
        <div
          role="note"
          style={{
            padding: "12px 16px",
            borderRadius: 16,
            background: "var(--warn-bg)",
            border: "1px solid var(--warn-line)",
            color: "var(--warn)",
            fontSize: 13,
            lineHeight: 1.5,
          }}
        >
          <b>{t.checkBeforePaying}</b>{" "}
          {subtotalIssues.length > 0 && (
            <>{t.subtotalIssues(subtotalIssues.length, unitWord, unitsWord, subtotalIssues.map((x) => x.r.code).join(", "))} </>
          )}
          {vatOk === false && <>{t.vatMismatch} </>}
          {s.notes && t.readerNote(s.notes)}
        </div>
      )}

      <section className="glass" style={{ borderRadius: 24, overflow: "hidden" }}>
        <div
          style={{
            padding: "14px 16px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t.unitsAndPay(unitsWord)}</h2>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.unitsSub(rows.length, unitWord, unitsWord)}</div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <SearchBox
              label={t.searchUnits(unitsWord)}
              placeholder={t.unitsPlaceholder(unitWord)}
              height={36}
              width={210}
              value={routeQ}
              onChange={setRouteQ}
            />
            <Select
              variant="pill"
              label={t.show}
              height={36}
              value={routeFilter}
              onChange={(v) => setRouteFilter(v as typeof routeFilter)}
              options={[
                { value: "all", label: t.allUnits(unitsWord) },
                { value: "unassigned", label: t.noDriverYet },
                { value: "assigned", label: t.driverSet },
                { value: "changed", label: t.notSavedYet },
                { value: "mismatch", label: t.subtotalDiffers },
              ]}
              style={{ background: "transparent" }}
            />
            <button
              type="button"
              className="btn2"
              style={btnGhost}
              onClick={() => setOpen(open.size === rows.length ? new Set() : new Set(rows.map((x) => x.r.id)))}
            >
              {open.size === rows.length ? t.collapseAll : t.expandAll}
            </button>
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="mt" style={{ width: "100%", minWidth: 900, borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: "left", fontSize: 12, color: "var(--muted)", background: "var(--head)" }}>
                <th style={{ ...th, padding: "10px 8px 10px 16px", width: 40 }} aria-label={t.colDetails} />
                <th style={th}>{unit}</th>
                <th style={th}>{t.colServices}</th>
                <th style={{ ...th, textAlign: "right" }}>{t.colBilled}</th>
                <th style={th}>{t.colDriver}</th>
                <th style={{ ...th, textAlign: "right" }}>{t.driverPay}</th>
                <th style={{ ...th, textAlign: "right", padding: "10px 16px 10px 8px" }}>{t.margin}</th>
              </tr>
            </thead>
            <tbody>
              {shownRows.length === 0 && (
                <EmptyRow
                  colSpan={7}
                  icon={ICONS.invoicing}
                  title={routeQ.trim() ? t.noUnitsMatch(unitsWord, routeQ.trim()) : t.noUnitsWithFilter(unitsWord)}
                >
                  {t.tryAnotherUnit(unitWord, unitsWord)}
                </EmptyRow>
              )}
              {pageRows.map(({ r, e, invalid, changed, margin: m }) => {
                const isOpen = open.has(r.id);
                const mismatch = r.printedSubtotal !== null && !near(r.printedSubtotal, r.amount);
                const stopLines = r.lines.filter((l) => /stop/i.test(l.description) && typeof l.quantity === "number");
                const stops = stopLines.length ? stopLines.reduce((t, l) => t + (l.quantity as number), 0) : undefined;
                return (
                  <Fragment key={r.id}>
                    <tr className="hov" style={{ borderTop: "1px solid var(--row-line)", background: changed ? "var(--tint)" : undefined }}>
                      <td className="mt-act" style={{ padding: "10px 8px 10px 16px" }}>
                        <button
                          type="button"
                          onClick={() => toggle(r.id)}
                          aria-expanded={isOpen}
                          aria-label={t.toggleLines(isOpen, unitWord, r.code)}
                          style={{
                            width: 28,
                            height: 28,
                            border: 0,
                            borderRadius: 8,
                            background: "var(--chip)",
                            color: "var(--text2)",
                            cursor: "pointer",
                            display: "grid",
                            placeItems: "center",
                            transform: isOpen ? "rotate(90deg)" : "none",
                            transition: "transform .25s var(--ease-out)",
                          }}
                        >
                          <Icon d="M9 6l6 6-6 6" size={14} />
                        </button>
                      </td>
                      <td className="mt-main" style={td}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span
                            style={{
                              font: `700 13px ${F.mono}`,
                              padding: "4px 9px",
                              borderRadius: 8,
                              background: "var(--sel)",
                              border: "1px solid var(--line)",
                            }}
                          >
                            {r.code}
                          </span>
                          {r.label && <span style={{ fontSize: 12, color: "var(--muted)" }}>{r.label}</span>}
                        </div>
                      </td>
                      <td data-label={t.colServices} style={{ ...td, color: "var(--text2)", fontSize: 13, whiteSpace: "nowrap" }}>
                        {t.lineCount(r.lines.length)}
                        {typeof stops === "number" && <> · {t.stops(qty(stops))}</>}
                      </td>
                      <td data-label={t.colBilled} style={{ ...td, ...num, fontWeight: 600 }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          {mismatch && (
                            <span
                              title={t.printedSubtotal(money(r.printedSubtotal ?? 0))}
                              style={{ color: "var(--crit)", fontWeight: 700 }}
                              aria-label={t.subtotalMismatch}
                            >
                              !
                            </span>
                          )}
                          {money(r.amount)}
                        </span>
                      </td>
                      <td data-label={t.colDriver} style={td}>
                        <Select
                          ariaLabel={t.driverFor(unitWord, r.code)}
                          height={36}
                          width={200}
                          placeholder={t.chooseDriver}
                          value={e.driverId}
                          onChange={(v) => set(r.id, { driverId: v })}
                          options={[
                            { value: "", label: t.noDriver },
                            ...own.map((d) => ({ value: d.id, label: d.name, group: t.partnerDrivers(s.partner) })),
                            ...others.map((d) => ({ value: d.id, label: d.name, group: own.length ? t.otherDrivers : t.drivers })),
                          ]}
                        />
                      </td>
                      <td data-label={t.driverPay} style={{ ...td, textAlign: "right" }}>
                        <div style={{ position: "relative", display: "inline-block", width: 130 }}>
                          <span aria-hidden="true" style={{ position: "absolute", left: 10, top: 9, fontSize: 13, color: "var(--muted)" }}>
                            €
                          </span>
                          <input
                            aria-label={t.payFor(unitWord, r.code)}
                            aria-invalid={invalid || undefined}
                            inputMode="decimal"
                            placeholder={fmtNum(0, 2, 2)}
                            value={e.pay}
                            onChange={(ev) => set(r.id, { pay: ev.target.value })}
                            onBlur={() => {
                              const v = parseMoney(e.pay);
                              if (v !== null && !Number.isNaN(v)) set(r.id, { pay: payText(v) });
                            }}
                            style={{
                              width: "100%",
                              height: 36,
                              padding: "0 10px 0 22px",
                              borderRadius: 10,
                              border: `1px solid ${invalid ? "var(--err)" : changed ? "var(--green)" : "var(--line)"}`,
                              background: "var(--field)",
                              font: `600 13px ${F.body}`,
                              color: "var(--text)",
                              textAlign: "right",
                              fontVariantNumeric: "tabular-nums",
                              transition: "border-color .2s, box-shadow .2s",
                              boxShadow: changed ? "0 0 0 3px var(--tint)" : "none",
                            }}
                          />
                        </div>
                      </td>
                      <td data-label={t.margin} style={{ ...td, ...num, padding: "10px 16px 10px 8px" }}>
                        {m === null ? (
                          <span style={{ color: "var(--faint)" }}>—</span>
                        ) : (
                          <span style={{ fontWeight: 700, color: m >= 0 ? "var(--ok)" : "var(--crit)" }}>
                            {money(m)}
                            <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--muted)" }}>
                              {r.amount > 0 ? `${fmtNum((m / r.amount) * 100, 1, 1)}%` : ""}
                            </span>
                          </span>
                        )}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr style={{ background: "var(--head)", animation: "none" }}>
                        <td className="mt-hide" />
                        <td colSpan={6} style={{ padding: "4px 16px 14px 8px" }}>
                          <LinesTable route={r} unit={unitWord} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ borderTop: "2px solid var(--line)", fontWeight: 700 }}>
                <td className="mt-hide" />
                <td className="mt-main" style={{ ...td, padding: "14px 8px" }} colSpan={2}>
                  {t.total}
                </td>
                <td data-label={t.colBilled} style={{ ...td, ...num, padding: "14px 8px" }}>
                  {money(billed)}
                </td>
                <td data-label={t.colDriver} style={{ ...td, color: "var(--muted)", fontWeight: 500, fontSize: 13 }}>
                  {t.assigned(rows.filter((x) => x.e.driverId).length, rows.length)}
                </td>
                <td data-label={t.driverPay} style={{ ...td, ...num, padding: "14px 18px 14px 8px" }}>
                  {money(payTotal)}
                </td>
                <td
                  data-label={t.margin}
                  style={{
                    ...td,
                    ...num,
                    padding: "14px 16px 14px 8px",
                    color: withPay.length ? (margin >= 0 ? "var(--ok)" : "var(--crit)") : "var(--faint)",
                  }}
                >
                  {withPay.length ? money(margin) : "—"}
                </td>
              </tr>
              {(s.vat !== null || s.totalIncl !== null) && (
                <tr style={{ fontSize: 13, color: "var(--muted)" }}>
                  <td className="mt-hide" />
                  <td className="mt-main" colSpan={2} style={{ ...td, paddingTop: 0 }}>
                    {t.vatLine(s.vatRate !== null ? fmtNum(s.vatRate, 2) : null)}
                  </td>
                  <td style={{ ...td, ...num, paddingTop: 0 }}>
                    {s.vat !== null ? money(s.vat) : "—"} · {s.totalIncl !== null ? money(s.totalIncl) : "—"}
                  </td>
                  <td className="mt-hide" colSpan={3} />
                </tr>
              )}
            </tfoot>
          </table>
        </div>
        {shownRows.length > 0 && <Pagination {...bar} noun={{ one: unitWord, many: unitsWord }} />}
      </section>

      {dirty.length > 0 && (
        <div
          className="confirm-in"
          role="region"
          aria-label={t.unsavedLabel}
          style={{
            position: "sticky",
            bottom: 16,
            zIndex: 20,
            alignSelf: "center",
            alignItems: "center",
            gap: 14,
            padding: "10px 10px 10px 18px",
            borderRadius: 18,
            background: "#063A1F",
            color: "#FFFFFF",
            boxShadow: "0 20px 40px -16px rgba(0,0,0,.55)",
            fontSize: 14,
          }}
        >
          <span style={{ fontWeight: 600 }}>
            {t.unsaved(dirty.length)}
            {anyInvalid && <span style={{ color: "#FFD3CC", fontWeight: 500 }}> · {t.fixAmounts}</span>}
          </span>
          <button
            type="button"
            onClick={() => setEdits(saved)}
            disabled={saving}
            style={{ ...btnGhost, height: 36, background: "transparent", color: "#FFFFFF", borderColor: "rgba(255,255,255,.25)" }}
          >
            {t.discard}
          </button>
          <button
            type="button"
            className="btnl"
            onClick={save}
            disabled={saving || anyInvalid}
            style={{
              ...btnPrimary,
              height: 36,
              background: "var(--primary)",
              color: "var(--on-primary)",
              opacity: anyInvalid ? 0.5 : 1,
              cursor: anyInvalid ? "not-allowed" : "pointer",
            }}
          >
            {saving ? tc.saving : t.savePay}
          </button>
        </div>
      )}
      <ConfirmDialog
        open={confirmDelete}
        danger
        title={t.confirmDelete(s.partner, s.number)}
        confirmLabel={t.deleteStatement}
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      >
        {t.deleteBody}
      </ConfirmDialog>
    </>
  );
}

/** `unit` is the group word in lowercase ("route"). */
function LinesTable({ route, unit }: { route: StatementRoute; unit: string }) {
  const t = useT("invoicing").statements;
  const dated = route.lines.some((l) => l.date);
  const mismatch = route.printedSubtotal !== null && !near(route.printedSubtotal, route.amount);
  return (
    <table className="mt" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
      <thead>
        <tr style={{ textAlign: "left", fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: ".04em" }}>
          {dated && <th style={{ ...th, fontWeight: 600 }}>{t.colDate}</th>}
          <th style={{ ...th, fontWeight: 600 }}>{t.colService}</th>
          <th style={{ ...th, fontWeight: 600, textAlign: "right" }}>{t.colQty}</th>
          <th style={{ ...th, fontWeight: 600, textAlign: "right" }}>{t.colUnitPrice}</th>
          <th style={{ ...th, fontWeight: 600, textAlign: "right" }}>{t.colAmount}</th>
          <th style={{ ...th, fontWeight: 600 }}>{t.colRemark}</th>
        </tr>
      </thead>
      <tbody>
        {route.lines.map((l, i) => (
          <tr key={i} style={{ borderTop: "1px solid var(--row-line)", animation: "none" }}>
            {dated && (
              <td
                className={l.date ? undefined : "mt-hide"}
                data-label={t.colDate}
                style={{ padding: "7px 8px", color: "var(--text2)", whiteSpace: "nowrap" }}
              >
                {l.date ?? ""}
              </td>
            )}
            <td className="mt-main" style={{ padding: "7px 8px" }}>
              {l.description}
            </td>
            <td data-label={t.colQty} style={{ padding: "7px 8px", ...num }}>
              {l.quantity === null ? "—" : qty(l.quantity)}
            </td>
            <td data-label={t.colUnitPrice} style={{ padding: "7px 8px", ...num, color: "var(--text2)" }}>
              {l.unitPrice === null ? "—" : unitPrice(l.unitPrice)}
            </td>
            <td data-label={t.colAmount} style={{ padding: "7px 8px", ...num, fontWeight: 600 }}>
              {money(l.amount)}
            </td>
            <td className={l.remark ? undefined : "mt-hide"} data-label={t.colRemark} style={{ padding: "7px 8px", color: "var(--muted)" }}>
              {l.remark ?? ""}
            </td>
          </tr>
        ))}
        <tr style={{ borderTop: "1px solid var(--line)", animation: "none" }}>
          <td className="mt-main" style={{ padding: "8px", fontWeight: 600 }} colSpan={dated ? 4 : 3}>
            {route.code === "General" ? t.total : t.unitTotal(unit)}{" "}
            {route.printedSubtotal !== null && (
              <span style={{ marginLeft: 6 }}>
                {mismatch ? <Chip tone="crit">{t.printed(money(route.printedSubtotal))}</Chip> : <Chip tone="ok">{t.matchesPrinted}</Chip>}
              </span>
            )}
          </td>
          <td data-label={t.colAmount} style={{ padding: "8px", ...num, fontWeight: 700 }}>
            {money(route.amount)}
          </td>
          <td className="mt-hide" />
        </tr>
      </tbody>
    </table>
  );
}
