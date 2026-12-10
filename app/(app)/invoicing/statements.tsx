"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type DragEvent, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { CountUp } from "@/components/CountUp";
import { Icon, ICONS } from "@/components/Icon";
import { eur, num as fmtNum } from "@/lib/dates";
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
import type { RouteDetails } from "@/lib/statements/fedex";
import { nameKey, type Matching, type MatchHow } from "@/lib/statements/matching";
import { READERS, type ReaderKey } from "@/lib/statements/readers";
import {
  deleteStatement,
  importStatement,
  saveStatement,
  setReportName,
  type DayAssignment,
  type DriverAssignment,
  type PersonAssignment,
} from "./actions";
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
  /** Routes with a driver set. */
  assigned: number;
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
/** One day of a route whose lines are dated. */
export type StatementDay = {
  date: string;
  /** "Mon 9 Nov" */
  label: string;
  /** Who drove this day, where not the route's driver. */
  driverId: string | null;
  amount: number;
  lines: number;
};
export type StatementRoute = {
  id: string;
  code: string;
  label: string | null;
  /** Sum of the route's lines. */
  amount: number;
  printedSubtotal: number | null;
  driverId: string | null;
  /** Everyone who drove it (the route's driver and anyone set for some of its days), as saved. */
  drivers: string[];
  days: StatementDay[];
  /** Stops and packages per day, from a partner's Excel export. */
  details: RouteDetails | null;
  /** Who drove it as matched from the partner's daily report, or where its driver came from. */
  matching: Matching | null;
  /** What the route earns its driver at their own rates (before deductions); null without a driver or rates. */
  pay: number | null;
  /** Each driver's part of `pay`, before deductions; null for a driver with no rate on any line. */
  payBy: { driverId: string; pay: number | null }[];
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
  /** Drivers whose work and pay on this statement were marked checked. */
  checked: string[];
  /** What comes off each driver's pay, once for the whole statement (van rent, fuel, fines…), as on their check. */
  deductions: Record<string, number>;
  /** What the import could not match from the daily report. */
  review: {
    toursNotBilled: { code: string; days: number; names: string[] }[];
    period: string | null;
    daily: string | null;
    /** FedEx: what the workbook's Pivot Merge left open (names matched closely or not at all, days with no name or no row). */
    fedex: {
      names: { name: string; driverId: string | null; routes: string[]; days: number }[];
      unnamed: { code: string; date: string }[];
      missing: { code: string; dates: string[] }[];
    } | null;
    /** FedEx: what the calendar month still lacks (package export days, weekdays with no data at all). */
    fedexMonth: { exportRoutes: string[]; exportCovers: string | null; exportGaps: string[]; noData: string[] } | null;
  } | null;
  /** The partner's daily report uploaded with the statement. */
  dailyFile: { path: string; name: string } | null;
  /** The partner's own reader, when it has one. */
  reader: ReaderKey | null;
  routes: StatementRoute[];
};
/** A driver to assign to a route; partnerIds lists every partner they are placed with. */
export type StatementDriver = { id: string; name: string; partnerIds: string[]; status: string; archived?: boolean };
export type StatementsData = {
  list: StatementSummary[];
  selected: StatementDetail | null;
  drivers: StatementDriver[];
  /** Partners to choose from when uploading; `reader` when the partner has its own. */
  partners: { id: string; name: string; reader: ReaderKey | null }[];
  /** Invoicing "Edit": may set the drivers. */
  canEdit: boolean;
};

// ── Helpers ───────────────────────────────────────────────────────────────

const BUCKET = "partner-statements";
const MAX_BYTES = 20 * 1024 * 1024;
/** Most Excel files in one FedEx import (as in actions.ts). */
const MAX_FILES = 70;
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** A day of a route driven by the route's own driver. */
const SAME = "route";
/** Scan codes of packages not delivered: a stop where every package has one is not paid (see lib/statements/fedex.ts). */
const NOT_PAID = ["DEX08", "DEX03", "DEX01"];

const money = (v: number) => eur(v, 2);
/** "32,5%": part of a whole, one decimal; "—" when there is no whole. */
const pct = (part: number, whole: number) => (whole ? `${fmtNum((part * 100) / whole, 1)}%` : "—");
const firstName = (name: string) => name.split(/\s+/)[0] || name;
const near = (a: number, b: number) => Math.abs(a - b) < 0.005;

/** Unit prices keep extra decimals when they have them (e.g. €0.125). */
const unitPrice = (v: number) => eur(v, Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? 4 : 2);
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

export function StatementsTab({ list, selected, drivers, partners, canEdit }: StatementsData) {
  const router = useRouter();
  const [navPending, startNav] = useTransition();
  const toast = useToast();
  const go = (id: string | null) => startNav(() => router.push(id ? `/invoicing?statement=${id}` : "/invoicing", { scroll: false }));

  return (
    <div className="contents">
      {selected ? (
        <StatementReview
          key={selected.id}
          s={selected}
          drivers={drivers}
          canEdit={canEdit}
          onBack={() => go(null)}
          toast={toast.show}
          pending={navPending}
        />
      ) : (
        <>
          <Uploader partners={partners} onImported={(id) => go(id)} toast={toast.show} />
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
  | { kind: "reading"; name: string; started: number; excel: boolean; matching: boolean }
  | { kind: "error"; msg: string };

type UploadPartner = StatementsData["partners"][number];
/** The choice for a statement from a partner that is not in the list. */
const OTHER = "other";

const isPdf = (f: File) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");
const isXlsx = (f: File) => f.type === XLSX || f.name.toLowerCase().endsWith(".xlsx");

/**
 * Importing a statement starts with the partner it is from: a partner with a
 * reader of its own (DPD) asks for its daily report next to the invoice and
 * matches the drivers from it; any other partner's file is read as before.
 */
function Uploader({
  partners,
  onImported,
  toast,
}: {
  partners: UploadPartner[];
  onImported: (id: string) => void;
  toast: (m: string, e?: boolean) => void;
}) {
  const t = useT("invoicing").statements;
  const [choice, setChoice] = useState<string | null>(null);
  const [pdf, setPdf] = useState<File | null>(null);
  const [report, setReport] = useState<File | null>(null);
  /** FedEx: its package export and Stop Activity Reports, read together. */
  const [files, setFiles] = useState<File[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [now, setNow] = useState(0);
  const busy = phase.kind === "uploading" || phase.kind === "reading";
  const partner = partners.find((p) => p.id === choice) ?? null;
  const reader = partner?.reader ?? null;
  const withDaily = !!reader && READERS[reader].daily;
  const many = !!reader && READERS[reader].many;

  useEffect(() => {
    if (phase.kind !== "reading") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase.kind]);

  function choose(id: string | null) {
    if (busy) return;
    setChoice(id);
    setPdf(null);
    setReport(null);
    setFiles([]);
    setPhase({ kind: "idle" });
  }

  function addFiles(list: File[]) {
    const xlsx = list.filter(isXlsx);
    setPhase(xlsx.length < list.length ? { kind: "error", msg: t.onlyXlsxHere } : { kind: "idle" });
    setFiles((had) => {
      const seen = new Set(had.map((f) => `${f.name}|${f.size}`));
      return [...had, ...xlsx.filter((f) => !seen.has(`${f.name}|${f.size}`))].slice(0, MAX_FILES);
    });
  }

  /** FedEx: every file goes up, the first is the statement's file and the rest are read with it. */
  async function runMany(list: File[]) {
    if (busy || !list.length) return;
    if (list.some((f) => f.size > MAX_BYTES)) return setPhase({ kind: "error", msg: t.tooLarge });
    setPhase({ kind: "uploading", name: t.filesChosen(list.length) });
    const paths = await Promise.all(list.map((f) => store(f, true)));
    if (paths.some((p) => !p)) return setPhase({ kind: "error", msg: t.uploadFailed });
    const started = Date.now();
    setNow(started);
    setPhase({ kind: "reading", name: t.filesChosen(list.length), started, excel: true, matching: false });
    const res = await importStatement(paths[0]!, list[0].name, {
      partnerId: partner?.id ?? null,
      extraPaths: paths.slice(1) as string[],
      extraNames: list.slice(1).map((f) => f.name),
    }).catch(() => ({ ok: false as const, error: t.connectionLost }));
    if (!res.ok) return setPhase({ kind: "error", msg: res.error });
    setPhase({ kind: "idle" });
    setFiles([]);
    toast(t.imported);
    onImported(res.id);
  }

  async function store(file: File, excel: boolean) {
    const path = `${new Date().getFullYear()}/${crypto.randomUUID()}.${excel ? "xlsx" : "pdf"}`;
    const { error } = await createClient()
      .storage.from(BUCKET)
      .upload(path, file, { contentType: excel ? XLSX : "application/pdf" });
    return error ? null : path;
  }

  async function run(main: File, daily: File | null) {
    if (busy) return;
    const excel = isXlsx(main);
    if (!excel && !isPdf(main)) return setPhase({ kind: "error", msg: t.onlyPdf });
    if (main.size > MAX_BYTES || (daily && daily.size > MAX_BYTES)) return setPhase({ kind: "error", msg: t.tooLarge });

    setPhase({ kind: "uploading", name: main.name });
    const path = await store(main, excel);
    const dailyPath = daily ? await store(daily, true) : null;
    if (!path || (daily && !dailyPath)) return setPhase({ kind: "error", msg: t.uploadFailed });

    const started = Date.now();
    setNow(started);
    setPhase({ kind: "reading", name: main.name, started, excel, matching: !!daily });
    const res = await importStatement(path, main.name, {
      partnerId: partner?.id ?? null,
      dailyPath,
      dailyName: daily?.name ?? null,
    }).catch(() => ({ ok: false as const, error: t.connectionLost }));
    if (!res.ok) return setPhase({ kind: "error", msg: res.error });
    setPhase({ kind: "idle" });
    setPdf(null);
    setReport(null);
    toast(t.imported);
    onImported(res.id);
  }

  const secs = phase.kind === "reading" ? Math.max(0, Math.round((now - phase.started) / 1000)) : 0;
  const status =
    phase.kind === "uploading" ? (
      <>
        <div style={{ fontWeight: 600 }}>{t.uploading(phase.name)}</div>
        <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.storing}</div>
      </>
    ) : phase.kind === "reading" ? (
      <>
        <div style={{ fontWeight: 600 }}>{t.reading(phase.name, secs)}</div>
        <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
          {phase.excel ? t.readingExport : phase.matching ? t.readingMatching : t.readingNote}
        </div>
      </>
    ) : null;

  return (
    <section className="glass" style={{ borderRadius: 24, padding: 20 }}>
      <div style={{ marginBottom: 14 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t.importTitle}</h2>
        <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>{choice === null ? t.choosePartnerHint : t.importIntro}</div>
      </div>

      {choice === null ? (
        <div
          role="group"
          aria-label={t.choosePartner}
          style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 10 }}
        >
          {partners.map((p) => (
            <button key={p.id} type="button" className="btn2" onClick={() => choose(p.id)} style={{ ...partnerBtn }}>
              <PartnerLogo id={p.id} name={p.name} size={32} />
              <span style={{ minWidth: 0, textAlign: "left" }}>
                <span style={{ display: "block", fontWeight: 600 }}>{p.name}</span>
                <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{p.reader ? t.ownReader : t.generalReader}</span>
              </span>
            </button>
          ))}
          <button type="button" className="btn2" onClick={() => choose(OTHER)} style={{ ...partnerBtn }}>
            <span
              aria-hidden="true"
              style={{
                width: 32,
                height: 32,
                borderRadius: 10,
                display: "grid",
                placeItems: "center",
                background: "var(--chip)",
                color: "var(--text2)",
              }}
            >
              <Icon d="M12 5v14M5 12h14" size={16} />
            </span>
            <span style={{ minWidth: 0, textAlign: "left" }}>
              <span style={{ display: "block", fontWeight: 600 }}>{t.otherPartner}</span>
              <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{t.otherPartnerHint}</span>
            </span>
          </button>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
            {partner ? <PartnerLogo id={partner.id} name={partner.name} size={28} /> : null}
            <b>{partner?.name ?? t.otherPartner}</b>
            <Chip tone="plain">{reader ? t.ownReader : t.generalReader}</Chip>
            <button
              type="button"
              className="btn2"
              onClick={() => choose(null)}
              disabled={busy}
              style={{ ...btnGhost, height: 30, marginLeft: "auto" }}
            >
              {t.changePartner}
            </button>
          </div>

          {many && reader ? (
            <>
              <div
                role="note"
                style={{
                  padding: "10px 14px",
                  borderRadius: 14,
                  background: "var(--chip)",
                  color: "var(--text2)",
                  fontSize: 13,
                  marginBottom: 12,
                }}
              >
                {t.readerHelp[reader]}
              </div>
              <DropZone
                big
                multiple
                label={files.length ? t.addFiles : t.dropFilesOr}
                link={files.length ? undefined : t.chooseFiles}
                hint={files.length ? t.filesChosen(files.length) : t.fedexFilesHint}
                accept={`${XLSX},.xlsx`}
                file={null}
                busy={busy}
                status={status}
                onFile={(f) => addFiles([f])}
                onFiles={addFiles}
              />
              {files.length > 0 && (
                <ul
                  aria-label={t.fedexFiles}
                  style={{
                    listStyle: "none",
                    margin: "10px 0 0",
                    padding: 0,
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 6,
                    maxHeight: 132,
                    overflow: "auto",
                  }}
                >
                  {files.map((f) => (
                    <li
                      key={`${f.name}|${f.size}`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "3px 4px 3px 10px",
                        borderRadius: 10,
                        background: "var(--chip)",
                        fontSize: 12,
                        color: "var(--text2)",
                      }}
                    >
                      <span style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
                      {!busy && (
                        <button
                          type="button"
                          aria-label={t.removeFile(f.name)}
                          onClick={() => setFiles((had) => had.filter((x) => x !== f))}
                          style={{ ...btnGhost, width: 22, height: 22, padding: 0, justifyContent: "center", border: 0 }}
                        >
                          <Icon d="M6 6l12 12M18 6L6 18" size={12} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btnl"
                  disabled={!files.length || busy}
                  onClick={() => void runMany(files)}
                  style={{ ...btnPrimary, height: 40, opacity: !files.length || busy ? 0.6 : 1 }}
                >
                  {busy ? <span className={styles.spin} style={{ ...spinner, width: 14, height: 14 }} /> : null}{" "}
                  {files.length ? t.readFiles(files.length) : t.readStatement}
                </button>
                {files.length > 0 && !busy && (
                  <button type="button" className="btn2" onClick={() => setFiles([])} style={{ ...btnGhost, height: 40 }}>
                    {t.clearFiles}
                  </button>
                )}
                {phase.kind === "error" && (
                  <div role="alert" style={{ fontSize: 13, color: "var(--crit)", minWidth: 0, flex: 1 }}>
                    {phase.msg}
                  </div>
                )}
              </div>
            </>
          ) : withDaily && reader ? (
            <>
              <div
                role="note"
                style={{
                  padding: "10px 14px",
                  borderRadius: 14,
                  background: "var(--chip)",
                  color: "var(--text2)",
                  fontSize: 13,
                  marginBottom: 12,
                }}
              >
                {t.readerHelp[reader]}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
                <DropZone
                  label={t.invoiceFile}
                  hint={t.invoiceHint}
                  accept="application/pdf,.pdf"
                  file={pdf}
                  busy={busy}
                  onFile={(f) => (isPdf(f) ? (setPdf(f), setPhase({ kind: "idle" })) : setPhase({ kind: "error", msg: t.onlyPdfHere }))}
                  onClear={() => setPdf(null)}
                />
                <DropZone
                  label={t.dailyFile}
                  hint={t.dailyHint}
                  accept={`${XLSX},.xlsx`}
                  file={report}
                  busy={busy}
                  optional={t.optional}
                  onFile={(f) =>
                    isXlsx(f) ? (setReport(f), setPhase({ kind: "idle" })) : setPhase({ kind: "error", msg: t.onlyXlsxHere })
                  }
                  onClear={() => setReport(null)}
                />
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 14, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btnl"
                  disabled={!pdf || busy}
                  onClick={() => pdf && void run(pdf, report)}
                  style={{ ...btnPrimary, height: 40, opacity: !pdf || busy ? 0.6 : 1 }}
                >
                  {busy ? <span className={styles.spin} style={{ ...spinner, width: 14, height: 14 }} /> : null} {t.readStatement}
                </button>
                <div style={{ minWidth: 0, flex: 1 }} aria-live="polite">
                  {status ??
                    (phase.kind === "error" ? (
                      <div role="alert" style={{ fontSize: 13, color: "var(--crit)" }}>
                        {phase.msg}
                      </div>
                    ) : (
                      <div style={{ fontSize: 13, color: "var(--muted)" }}>{pdf && !report ? t.noDailyNote : t.readHint}</div>
                    ))}
                </div>
              </div>
            </>
          ) : (
            <DropZone
              big
              label={t.dropOr}
              link={t.chooseFile}
              hint={phase.kind === "error" ? phase.msg : t.dropHint}
              error={phase.kind === "error"}
              accept={`application/pdf,.pdf,${XLSX},.xlsx`}
              file={null}
              busy={busy}
              status={status}
              onFile={(f) => void run(f, null)}
            />
          )}
        </>
      )}
    </section>
  );
}

const partnerBtn: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "10px 12px",
  borderRadius: 16,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  cursor: "pointer",
  font: "inherit",
  fontSize: 14,
};

/** A place to drop or choose one file; shows the file once chosen. */
function DropZone({
  label,
  link,
  hint,
  accept,
  file,
  busy,
  onFile,
  onClear,
  optional,
  error,
  big,
  status,
  multiple,
  onFiles,
}: {
  label: string;
  link?: string;
  hint: string;
  accept: string;
  file: File | null;
  busy: boolean;
  onFile: (f: File) => void;
  onClear?: () => void;
  optional?: string;
  error?: boolean;
  big?: boolean;
  status?: ReactNode;
  /** Takes several files at once (onFiles gets them all). */
  multiple?: boolean;
  onFiles?: (fs: File[]) => void;
}) {
  const t = useT("invoicing").statements;
  const input = useRef<HTMLInputElement>(null);
  const take = (list: FileList | null | undefined) => {
    const all = Array.from(list ?? []);
    if (!all.length || busy) return;
    if (multiple && onFiles) onFiles(all);
    else onFile(all[0]);
  };
  const [over, setOver] = useState(false);
  const open = () => !busy && input.current?.click();
  return (
    <div
      role="button"
      tabIndex={busy ? -1 : 0}
      aria-disabled={busy}
      aria-label={label}
      onClick={open}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), open())}
      onDragOver={(e) => {
        e.preventDefault();
        if (!busy) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e: DragEvent) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
      style={{
        position: "relative",
        overflow: "hidden",
        borderRadius: 18,
        border: `1.5px ${file ? "solid" : "dashed"} ${over ? "var(--green)" : error ? "var(--crit-line)" : file ? "var(--line)" : "var(--line-strong)"}`,
        background: over ? "var(--tint)" : "var(--field)",
        padding: big ? "26px 20px" : "16px 16px",
        display: "flex",
        alignItems: "center",
        gap: 14,
        cursor: busy ? "progress" : "pointer",
        transition: "border-color .2s, background-color .2s",
      }}
    >
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(e) => {
          take(e.target.files);
          e.target.value = "";
        }}
      />
      <div
        aria-hidden="true"
        style={{
          width: big ? 48 : 40,
          height: big ? 48 : 40,
          flex: "none",
          borderRadius: 14,
          display: "grid",
          placeItems: "center",
          background: busy || file ? "var(--tint)" : "var(--chip)",
          color: "var(--green)",
        }}
      >
        {busy && big ? (
          <span className={styles.spin} style={spinner} />
        ) : file ? (
          <Icon d="M5 12l5 5L20 7" size={18} />
        ) : (
          <Icon d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" size={big ? 22 : 18} />
        )}
      </div>
      <div style={{ minWidth: 0, flex: 1 }} aria-live="polite">
        {status ?? (
          <>
            <div style={{ fontWeight: 600, display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
              <span>
                {label} {link && <span style={{ color: "var(--green)" }}>{link}</span>}
              </span>
              {optional && !file && <span style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)" }}>{optional}</span>}
            </div>
            <div
              style={{
                fontSize: 13,
                color: error ? "var(--crit)" : file ? "var(--text2)" : "var(--muted)",
                marginTop: 2,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              role={error ? "alert" : undefined}
            >
              {file ? file.name : hint}
            </div>
          </>
        )}
      </div>
      {file && onClear && !busy && (
        <button
          type="button"
          aria-label={t.removeFile(file.name)}
          onClick={(e) => {
            e.stopPropagation();
            onClear();
          }}
          style={{ ...btnGhost, width: 30, height: 30, padding: 0, justifyContent: "center" }}
        >
          <Icon d="M6 6l12 12M18 6L6 18" size={14} />
        </button>
      )}
      {busy && big && (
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
    bulk: {
      csv: [
        { label: ti.partner, value: (s) => s.partner },
        { label: ti.colInvoice, value: (s) => (s.number === "—" ? null : s.number) },
        { label: ti.colPeriod, value: (s) => s.period },
        { label: t.colTotalExcl, value: (s) => s.total },
        { label: t.colDrivers, value: (s) => t.routesAssigned(s.assigned, s.routes) },
        { label: t.colImported, value: (s) => s.imported },
      ],
    },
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
      {kit.bulk.bar(shown)}
      <div style={{ overflowX: "auto" }}>
        <table className="mt" style={{ width: "100%", minWidth: 760, borderCollapse: "collapse", fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: "left", fontSize: 12, color: "var(--muted)", background: "var(--head)" }}>
              {kit.bulk.headCell(pageList)}
              <th style={{ ...th, padding: kit.bulk.on ? "10px 8px" : "10px 16px" }}>{ti.partner}</th>
              <th style={th}>{ti.colInvoice}</th>
              <th style={th}>{ti.colPeriod}</th>
              <th style={{ ...th, textAlign: "right" }}>{t.colTotalExcl}</th>
              <th style={th}>{t.colDrivers}</th>
              <th style={th}>{t.colImported}</th>
              <th style={{ ...th, width: 46, padding: "10px 12px 10px 4px" }}>
                <span className="sr-only-tc">{tc.actions}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <EmptyRow colSpan={7 + kit.bulk.cols} icon={ICONS.invoicing} title={t.noneImported}>
                {t.noneImportedText}
              </EmptyRow>
            )}
            {list.length > 0 && shown.length === 0 && (
              <EmptyRow
                colSpan={7 + kit.bulk.cols}
                icon={ICONS.invoicing}
                title={q.trim() ? t.noStatementsMatch(q.trim()) : t.noStatementsForPartner}
              >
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
                  {kit.bulk.cell(s)}
                  <td className="mt-main" style={{ padding: kit.bulk.on ? "12px 8px" : "12px 16px", fontWeight: 600 }}>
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
                  <td className="mt-full" data-label={t.colDrivers} style={td}>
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

/** The route's driver ("" for none) and, per day, who drove it (SAME: the route's driver). */
/** A route's driver, its days' drivers, and (matched from a daily report) the driver behind each name, by name. */
type Edit = { driverId: string; days: Record<string, string>; people: Record<string, string> };

/** A day's driver as stored: the route's own driver is SAME. */
const dayValue = (e: Edit, date: string) => (e.days[date] === e.driverId ? SAME : (e.days[date] ?? SAME));
/** Who drove a day ("" for no one). */
const dayDriver = (e: Edit, date: string) => (dayValue(e, date) === SAME ? e.driverId : e.days[date]);
const editOf = (r: StatementRoute): Edit => ({
  driverId: r.driverId ?? "",
  days: Object.fromEntries(r.days.map((d) => [d.date, d.driverId ?? SAME])),
  people: Object.fromEntries((r.matching?.people ?? []).map((p) => [p.name, p.driver_id ?? ""])),
});

/**
 * One statement: check it against the printed totals and set who drove each
 * route. Each route's pay follows from its lines and the driver's own rates;
 * View details opens a driver's check.
 */
function StatementReview({
  s,
  drivers,
  canEdit,
  onBack,
  toast,
  pending,
}: {
  s: StatementDetail;
  drivers: StatementDriver[];
  canEdit: boolean;
  onBack: () => void;
  toast: (m: string, e?: boolean) => void;
  pending: boolean;
}) {
  const router = useRouter();
  const t = useT("invoicing").statements;
  const tc = useT("common");
  const saved = useMemo(() => Object.fromEntries(s.routes.map((r) => [r.id, editOf(r)])), [s.routes]);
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
  // Archived drivers are not offered, unless this statement already has them.
  const onStatement = new Set(Object.values(edits).flatMap((e) => [e.driverId, ...Object.values(e.days)]));
  const offered = drivers.filter((d) => !d.archived || onStatement.has(d.id));
  const own = offered.filter(worksHere);
  const otherDrivers = offered.filter((d) => !worksHere(d));
  const driverOptions = [
    { value: "", label: t.noDriver },
    ...own.map((d) => ({ value: d.id, label: d.name, group: t.partnerDrivers(s.partner) })),
    ...otherDrivers.map((d) => ({ value: d.id, label: d.name, group: own.length ? t.otherDrivers : t.drivers })),
  ];

  const rows = s.routes.map((r) => {
    const e = edits[r.id];
    const daysChanged = r.days.filter((d) => dayValue(e, d.date) !== dayValue(saved[r.id], d.date));
    // Days someone other than the route's driver drove.
    const others = r.days.filter((d) => dayValue(e, d.date) !== SAME);
    const people = r.matching?.people ?? [];
    const peopleChanged = people.filter((p) => e.people[p.name] !== saved[r.id].people[p.name]).map((p) => p.name);
    // Every day has a driver: the route's, or one of its own; matched from a daily report, someone on it is a driver.
    const set = people.length
      ? people.some((p) => !!e.people[p.name])
      : !!e.driverId || (r.days.length > 0 && r.days.every((d) => !!dayDriver(e, d.date)));
    return {
      r,
      e,
      set,
      others,
      daysChanged,
      peopleChanged,
      changed: e.driverId !== saved[r.id].driverId || daysChanged.length > 0 || peopleChanged.length > 0,
    };
  });
  // Statements read from a partner's Excel export count stops; they carry no amounts.
  const fromExport = s.routes.some((r) => r.details);

  // Search and filter. Rows with unsaved changes stay visible, so a route does not vanish while you edit it.
  const [routeQ, setRouteQ] = useState("");
  const [routeFilter, setRouteFilter] = useState<"all" | "unassigned" | "assigned" | "changed" | "mismatch">("all");
  const driverName = new Map(drivers.map((d) => [d.id, d.name]));
  const shownRows = rows.filter(
    (x) =>
      (routeFilter === "all" ||
        (routeFilter === "unassigned" && (!x.set || x.changed)) ||
        (routeFilter === "assigned" && (x.set || x.changed)) ||
        (routeFilter === "changed" && x.changed) ||
        (routeFilter === "mismatch" && x.r.printedSubtotal !== null && !near(x.r.printedSubtotal, x.r.amount))) &&
      matches(
        routeQ,
        x.r.code,
        x.r.label,
        x.e.driverId ? driverName.get(x.e.driverId) : null,
        ...x.others.map((d) => driverName.get(dayDriver(x.e, d.date)) ?? null),
        ...(x.r.matching?.people ?? []).flatMap((p) => [p.name, driverName.get(x.e.people[p.name]) ?? null]),
        ...x.r.lines.map((l) => l.description),
      ),
  );
  // Totals below the table cover the whole statement; the table shows one page of the routes that match.
  const { rows: pageRows, bar } = usePagination(shownRows, {
    storageKey: "statement-routes",
    resetKey: `${s.id}|${routeFilter}|${routeQ}`,
  });
  const billed = s.routes.reduce((t, r) => t + r.amount, 0);
  const assigned = rows.filter((x) => x.set).length;
  const stopTotals = s.routes.reduce(
    (t, r) => ({ stops: t.stops + (r.details?.stops ?? 0), payable: t.payable + (r.details?.payable ?? 0) }),
    { stops: 0, payable: 0 },
  );
  const changes = rows.filter((x) => x.changed);
  const subtotalIssues = rows.filter((x) => x.r.printedSubtotal !== null && !near(x.r.printedSubtotal, x.r.amount));
  const totalOk = s.totalExcl === null ? null : near(s.totalExcl, billed);
  const vatOk = s.totalExcl === null || s.vat === null || s.totalIncl === null ? null : near(s.totalExcl + s.vat, s.totalIncl);

  const set = (id: string, patch: Partial<Edit>) => setEdits((m) => ({ ...m, [id]: { ...m[id], ...patch } }));
  const setPerson = (id: string, name: string, v: string) =>
    setEdits((m) => ({ ...m, [id]: { ...m[id], people: { ...m[id].people, [name]: v } } }));
  const setDay = (id: string, date: string, v: string) =>
    setEdits((m) => ({ ...m, [id]: { ...m[id], days: { ...m[id].days, [date]: v } } }));
  /** Every day back to the route's driver. */
  const resetDays = (id: string) =>
    setEdits((m) => ({ ...m, [id]: { ...m[id], days: Object.fromEntries(Object.keys(m[id].days).map((d) => [d, SAME])) } }));
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function save() {
    if (!canEdit || changes.length === 0) return;
    const driverRows: DriverAssignment[] = changes
      .filter((x) => x.e.driverId !== saved[x.r.id].driverId)
      .map((x) => ({ routeId: x.r.id, driverId: x.e.driverId || null }));
    const personRows: PersonAssignment[] = changes.flatMap((x) =>
      x.peopleChanged.map((name) => ({ routeId: x.r.id, name, driverId: x.e.people[name] || null })),
    );
    const dayRows: DayAssignment[] = changes.flatMap((x) =>
      x.daysChanged.map((d) => {
        const v = dayValue(x.e, d.date);
        return { routeId: x.r.id, date: d.date, driverId: v === SAME ? null : v };
      }),
    );
    startSave(async () => {
      const res = await saveStatement(s.id, driverRows, dayRows, personRows);
      if (res.ok) toast(t.driversSaved(changes.length));
      else toast(res.error, true);
    });
  }

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [opening, startOpen] = useTransition();
  const openDriver = (driverId: string) =>
    startOpen(() => router.push(`/invoicing?statement=${s.id}&driver=${driverId}`, { scroll: false }));
  const driverIds = [...new Set(s.routes.flatMap((r) => r.drivers))];
  const checkedCount = driverIds.filter((id) => s.checked.includes(id)).length;
  // Each driver's deductions come off once, on their first route, as on their check.
  const offOn = new Map<string, number>();
  for (const id of driverIds) {
    const first = s.routes.find((r) => r.drivers.includes(id));
    if (first) offOn.set(first.id, (offOn.get(first.id) ?? 0) + (s.deductions[id] ?? 0));
  }
  const toPay =
    Math.round((s.routes.reduce((t, r) => t + (r.pay ?? 0), 0) - driverIds.reduce((t, id) => t + (s.deductions[id] ?? 0), 0)) * 100) / 100;
  // The company's margin: what the partner pays for a route minus its drivers' pay, before deductions.
  // Only routes with a driver and a rate count, so an unset route doesn't look like pure profit.
  const priced = s.routes.filter((r) => r.pay !== null && r.drivers.length);
  const pricedBilled = priced.reduce((t, r) => t + r.amount, 0);
  const margin = Math.round(priced.reduce((t, r) => t + r.amount - (r.pay ?? 0), 0) * 100) / 100;
  const showMargin = !fromExport;
  const cols = showMargin ? 8 : 7;

  function remove() {
    setConfirmDelete(false);
    startDelete(async () => {
      const res = await deleteStatement(s.id);
      if (res.ok) {
        toast(t.deleted);
        router.push("/invoicing", { scroll: false });
      } else toast(res.error, true);
    });
  }

  const viewPdf = () => openFile(s.filePath, s.fileName);
  async function openFile(path: string, fileName: string) {
    const w = window.open("", "_blank");
    const sb = createClient();
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 300);
    if (error || !data) {
      w?.close();
      toast(t.pdfFailed, true);
      return;
    }
    void logEvent(sb, "opened_file", [s.printedPartner, s.number].filter(Boolean).join(" "), {
      table: "partner_statements",
      record: s.id,
      file: fileName,
    });
    if (w) w.location.href = data.signedUrl;
    else window.location.href = data.signedUrl;
  }

  const exportTiles = [
    {
      key: "payable",
      value: fmtNum(stopTotals.payable, 0),
      label: t.payableStops,
      badge: <Chip tone="plain">{t.ofStops(fmtNum(stopTotals.stops, 0))}</Chip>,
    },
    {
      key: "nonPayable",
      value: fmtNum(stopTotals.stops - stopTotals.payable, 0),
      label: t.nonPayableStops,
      badge: (
        <Chip tone="plain" title={t.nonPayableRule}>
          {t.notDelivered}
        </Chip>
      ),
    },
  ];
  const moneyTiles = [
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
      key: "incl",
      value: s.totalIncl !== null ? money(s.totalIncl) : "—",
      label: t.totalIncl,
      badge: vatOk === null ? null : vatOk ? <Chip tone="ok">{t.vatAddsUp}</Chip> : <Chip tone="crit">{t.vatDiffers}</Chip>,
    },
  ];
  const tiles = [
    ...(fromExport ? exportTiles : moneyTiles),
    {
      key: "drivers",
      value: `${assigned}/${rows.length}`,
      label: t.unitsWithDriver(unitsWord),
      badge: (
        <Chip tone={assigned === rows.length ? "ok" : "warn"}>{assigned === rows.length ? t.allSet : t.toSet(rows.length - assigned)}</Chip>
      ),
    },
    ...(showMargin
      ? [
          {
            key: "margin",
            value: priced.length ? money(margin) : "—",
            label: t.marginTile,
            badge: priced.length ? (
              <Chip tone={margin < 0 ? "crit" : "plain"} title={t.marginTitle}>
                {t.marginOfBilled(pct(margin, pricedBilled))}
              </Chip>
            ) : null,
          },
        ]
      : []),
    {
      key: "pay",
      value: money(toPay),
      label: t.driverPayTile,
      badge: driverIds.length ? (
        <Chip tone={checkedCount === driverIds.length ? "ok" : "plain"}>{t.checkedOf(checkedCount, driverIds.length)}</Chip>
      ) : null,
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
            <Icon d={ICONS.invoicing} size={14} /> {/\.xlsx$/i.test(s.filePath) ? t.downloadExcel : t.viewPdf}
          </button>
          {s.dailyFile && (
            <button
              type="button"
              className="btn2"
              onClick={() => openFile(s.dailyFile!.path, s.dailyFile!.name)}
              style={btnGhost}
              title={s.dailyFile.name}
            >
              <Icon d={ICONS.invoicing} size={14} /> {t.dailyReport}
            </button>
          )}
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

      <div className="tiles" style={{ display: "grid", gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))`, gap: 16 }}>
        {tiles.map((t) => (
          <div key={t.key} className="glass lift" style={{ borderRadius: 22, padding: "14px 18px" }}>
            <div
              className="tile-v"
              style={{ font: `700 24px ${F.display}`, letterSpacing: "-.03em", color: "var(--text)", fontVariantNumeric: "tabular-nums" }}
            >
              {t.value === "—" || !t.value.startsWith("€") ? t.value : <CountUp value={t.value} />}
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
          <b>{t.checkThis}</b>{" "}
          {subtotalIssues.length > 0 && (
            <>{t.subtotalIssues(subtotalIssues.length, unitWord, unitsWord, subtotalIssues.map((x) => x.r.code).join(", "))} </>
          )}
          {vatOk === false && <>{t.vatMismatch} </>}
          {s.notes && t.readerNote(s.notes)}
        </div>
      )}

      <MatchReview s={s} drivers={drivers} driverOptions={driverOptions} canEdit={canEdit} blocked={changes.length > 0} toast={toast} />

      <div role="note" style={{ padding: "12px 16px", borderRadius: 16, background: "var(--chip)", color: "var(--text2)", fontSize: 13 }}>
        {s.routes.some((r) => r.matching?.source === "excel") ? t.payFromReport : t.payFromRates}
      </div>

      <section className="glass" style={{ borderRadius: 24, overflow: "hidden", opacity: opening ? 0.6 : 1 }}>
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
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t.unitsAndDrivers(unitsWord)}</h2>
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
          <table className="mt" style={{ width: "100%", minWidth: 980, borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: "left", fontSize: 12, color: "var(--muted)", background: "var(--head)" }}>
                <th style={{ ...th, padding: "10px 8px 10px 16px", width: 40 }} aria-label={t.colDetails} />
                <th style={th}>{unit}</th>
                <th style={th}>{t.colServices}</th>
                <th style={{ ...th, textAlign: "right" }}>{fromExport ? t.payableStops : t.colBilled}</th>
                <th style={th}>{t.colDriver}</th>
                <th style={{ ...th, textAlign: "right" }}>{t.colDriverPay}</th>
                {showMargin && (
                  <th style={{ ...th, textAlign: "right" }} title={t.marginTitle}>
                    {t.colMargin}
                  </th>
                )}
                <th style={{ ...th, padding: "10px 16px 10px 8px" }} aria-label={t.colActions} />
              </tr>
            </thead>
            <tbody>
              {shownRows.length === 0 && (
                <EmptyRow
                  colSpan={cols}
                  icon={ICONS.invoicing}
                  title={routeQ.trim() ? t.noUnitsMatch(unitsWord, routeQ.trim()) : t.noUnitsWithFilter(unitsWord)}
                >
                  {t.tryAnotherUnit(unitWord, unitsWord)}
                </EmptyRow>
              )}
              {pageRows.map(({ r, e, changed, others }) => {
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
                        {r.details ? (
                          <>
                            {t.exportSummary(r.details.days.length, fmtNum(r.details.stops, 0), fmtNum(r.details.non_payable, 0))}
                            {r.details.pickups ? <> · {t.pickups(fmtNum(r.details.pickups, 0))}</> : null}
                          </>
                        ) : (
                          <>
                            {t.lineCount(r.lines.length)}
                            {typeof stops === "number" && <> · {t.stops(qty(stops))}</>}
                          </>
                        )}
                      </td>
                      {r.details ? (
                        <td data-label={t.payableStops} style={{ ...td, ...num, fontWeight: 600 }}>
                          {fmtNum(r.details.payable, 0)}
                        </td>
                      ) : (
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
                      )}
                      <td data-label={t.colDriver} style={td}>
                        {r.matching?.people.length ? (
                          <div style={{ display: "grid", gap: 8 }}>
                            {r.matching.people.map((p) => {
                              const chosen = e.people[p.name] ?? "";
                              const differs = !chosen || nameKey(driverName.get(chosen) ?? "") !== nameKey(p.name);
                              const unsure = (p.how === "similar" || p.how === "none") && chosen === (p.driver_id ?? "");
                              return (
                                <div key={p.name}>
                                  {(r.matching!.people.length > 1 || differs) && (
                                    <div
                                      style={{
                                        fontSize: 12,
                                        color: "var(--muted)",
                                        marginBottom: 3,
                                        display: "flex",
                                        gap: 6,
                                        alignItems: "center",
                                        flexWrap: "wrap",
                                      }}
                                    >
                                      <span>{t.inReport(p.name)}</span>
                                      {r.matching!.people.length > 1 && <span>· {t.personDays(p.days.length, p.saturdays)}</span>}
                                      {unsure && (
                                        <Chip tone="warn" title={p.how === "none" ? t.notInDriversTitle : t.similarTitle}>
                                          {p.how === "none" ? t.notInDrivers : t.checkName}
                                        </Chip>
                                      )}
                                    </div>
                                  )}
                                  <Select
                                    ariaLabel={t.driverForName(p.name, unitWord, r.code)}
                                    height={36}
                                    width={220}
                                    placeholder={t.chooseDriver}
                                    value={chosen}
                                    disabled={!canEdit}
                                    onChange={(v) => setPerson(r.id, p.name, v)}
                                    options={driverOptions}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <Select
                            ariaLabel={t.driverFor(unitWord, r.code)}
                            height={36}
                            width={220}
                            placeholder={t.chooseDriver}
                            value={e.driverId}
                            disabled={!canEdit}
                            onChange={(v) => set(r.id, { driverId: v })}
                            options={driverOptions}
                          />
                        )}
                        {(r.matching?.source === "planning" || r.matching?.source === "previous") &&
                          e.driverId === saved[r.id].driverId && (
                            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                              {r.matching.source === "planning" ? t.fromPlanning : t.fromPrevious}
                            </div>
                          )}
                        {others.length > 0 && (
                          <button
                            type="button"
                            onClick={() => !isOpen && toggle(r.id)}
                            style={{
                              display: "block",
                              marginTop: 4,
                              padding: 0,
                              border: 0,
                              background: "none",
                              cursor: "pointer",
                              fontSize: 12,
                              color: "var(--text2)",
                            }}
                          >
                            {t.daysByOthers(others.length, r.days.length)}
                          </button>
                        )}
                      </td>
                      <td data-label={t.colDriverPay} style={{ ...td, ...num, fontWeight: 600 }}>
                        {!e.driverId || changed ? (
                          <span style={{ color: "var(--muted)", fontWeight: 400 }}>—</span>
                        ) : r.pay === null ? (
                          <Chip tone="warn" title={t.noRatesTitle}>
                            {t.noRates}
                          </Chip>
                        ) : (
                          <>
                            {money(Math.round((r.pay - (offOn.get(r.id) ?? 0)) * 100) / 100)}
                            {!!offOn.get(r.id) && (
                              <span
                                title={t.offTitle}
                                style={{ display: "block", fontSize: 12, fontWeight: 400, color: "var(--muted)", whiteSpace: "nowrap" }}
                              >
                                {t.payLessOff(money(r.pay), money(offOn.get(r.id)!))}
                              </span>
                            )}
                            {r.payBy.length > 1 && (
                              <span title={t.payByTitle} style={{ display: "grid", gap: 1, marginTop: 4, fontSize: 12, fontWeight: 400 }}>
                                {r.payBy.map((x) => (
                                  <span
                                    key={x.driverId}
                                    style={{ display: "flex", justifyContent: "flex-end", gap: 6, whiteSpace: "nowrap" }}
                                  >
                                    <span style={{ color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 110 }}>
                                      {firstName(driverName.get(x.driverId) ?? "—")}
                                    </span>
                                    <span>{x.pay === null ? t.noRates : money(x.pay)}</span>
                                    {x.pay !== null && r.pay ? (
                                      <span style={{ color: "var(--muted)", minWidth: 34 }}>{pct(x.pay, r.pay)}</span>
                                    ) : null}
                                  </span>
                                ))}
                              </span>
                            )}
                          </>
                        )}
                      </td>
                      {showMargin && (
                        <td data-label={t.colMargin} style={{ ...td, ...num, fontWeight: 600 }}>
                          {!e.driverId || changed || r.pay === null ? (
                            <span style={{ color: "var(--muted)", fontWeight: 400 }}>—</span>
                          ) : (
                            <>
                              <span style={{ color: r.amount - r.pay < 0 ? "var(--crit)" : undefined }}>
                                {money(Math.round((r.amount - r.pay) * 100) / 100)}
                              </span>
                              <span
                                style={{ display: "block", fontSize: 12, fontWeight: 400, color: "var(--muted)", whiteSpace: "nowrap" }}
                              >
                                {t.marginOfBilled(pct(r.amount - r.pay, r.amount))}
                              </span>
                            </>
                          )}
                        </td>
                      )}
                      <td className="mt-act" style={{ ...td, padding: "10px 16px 10px 8px", textAlign: "right", whiteSpace: "nowrap" }}>
                        {r.drivers.length === 1 && !changed && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                            {s.checked.includes(r.drivers[0]) && <Chip tone="ok">{t.checkedShort}</Chip>}
                            <button
                              type="button"
                              className="btn2"
                              style={btnGhost}
                              disabled={opening}
                              onClick={() => openDriver(r.drivers[0])}
                              aria-label={t.viewDetailsFor(driverName.get(r.drivers[0]) ?? "", r.code)}
                            >
                              {t.viewDetails}
                            </button>
                          </span>
                        )}
                        {r.drivers.length > 1 && !changed && (
                          <Select
                            variant="pill"
                            ariaLabel={t.viewDetailsOf(unitWord, r.code)}
                            placeholder={t.viewDetails}
                            height={36}
                            width={150}
                            value=""
                            disabled={opening}
                            onChange={(v) => v && openDriver(v)}
                            options={r.drivers.map((id) => ({
                              value: id,
                              label: `${driverName.get(id) ?? "—"}${s.checked.includes(id) ? ` · ${t.checkedShort}` : ""}`,
                            }))}
                            style={{ background: "transparent" }}
                          />
                        )}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr style={{ background: "var(--head)", animation: "none" }}>
                        <td className="mt-hide" />
                        <td colSpan={cols - 1} style={{ padding: "4px 16px 14px 8px" }}>
                          {(r.details || r.days.length > 1) && (
                            <DaysTable
                              route={r}
                              edit={e}
                              saved={saved[r.id]}
                              canEdit={canEdit}
                              driverOptions={driverOptions.filter((o) => o.value !== "")}
                              driverName={driverName}
                              onDay={(date, v) => setDay(r.id, date, v === e.driverId ? SAME : v)}
                              onReset={() => resetDays(r.id)}
                            />
                          )}
                          {!!r.matching?.people.length && <PeopleTable route={r} driverName={driverName} edit={e} />}
                          {!r.details && <LinesTable route={r} unit={unitWord} />}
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
                <td data-label={fromExport ? t.payableStops : t.colBilled} style={{ ...td, ...num, padding: "14px 8px" }}>
                  {fromExport ? fmtNum(stopTotals.payable, 0) : money(billed)}
                </td>
                <td data-label={t.colDriver} style={{ ...td, color: "var(--muted)", fontWeight: 500, fontSize: 13, padding: "14px 8px" }}>
                  {t.assigned(assigned, rows.length)}
                </td>
                <td data-label={t.colDriverPay} style={{ ...td, ...num, padding: "14px 8px" }}>
                  {money(toPay)}
                </td>
                {showMargin && (
                  <td data-label={t.colMargin} title={t.marginTitle} style={{ ...td, ...num, padding: "14px 8px" }}>
                    {priced.length ? (
                      <>
                        <span style={{ color: margin < 0 ? "var(--crit)" : undefined }}>{money(margin)}</span>
                        <span style={{ display: "block", fontSize: 12, fontWeight: 500, color: "var(--muted)" }}>
                          {t.marginOfBilled(pct(margin, pricedBilled))}
                        </span>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                )}
                <td className="mt-hide" />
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
                  <td className="mt-hide" colSpan={cols - 4} />
                </tr>
              )}
            </tfoot>
          </table>
        </div>
        {shownRows.length > 0 && <Pagination {...bar} noun={{ one: unitWord, many: unitsWord }} />}
      </section>

      {canEdit && changes.length > 0 && (
        <div
          className="confirm-in save-bar"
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
          <span style={{ fontWeight: 600 }}>{t.unsaved(changes.length)}</span>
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
            disabled={saving}
            style={{ ...btnPrimary, height: 36, background: "var(--primary)", color: "var(--on-primary)" }}
          >
            {saving ? tc.saving : t.saveDrivers}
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

type Option = { value: string; label: string; group?: string };

/**
 * What to check after the drivers were matched from the partner's daily
 * report: names matched by a close name or not found in Drivers (fixed here
 * for every route the name is on, and remembered for next month), routes the
 * report does not have, and tours it has that the statement does not bill.
 */
function MatchReview({
  s,
  drivers,
  driverOptions,
  canEdit,
  blocked,
  toast,
}: {
  s: StatementDetail;
  drivers: StatementDriver[];
  driverOptions: Option[];
  canEdit: boolean;
  /** Unsaved changes in the table: a fix here would reload the statement over them. */
  blocked: boolean;
  toast: (m: string, e?: boolean) => void;
}) {
  const t = useT("invoicing").statements;
  const router = useRouter();
  const [busy, startBusy] = useTransition();
  const driverName = new Map(drivers.map((d) => [d.id, d.name]));

  type NameItem = { name: string; how: MatchHow; driverId: string | null; candidates: string[]; routes: string[]; days: number };
  const names = new Map<string, NameItem>();
  for (const r of s.routes)
    for (const p of r.matching?.people ?? []) {
      const k = nameKey(p.name);
      const unsure = p.how === "similar" || p.how === "none";
      const x = names.get(k);
      if (!x)
        names.set(k, { name: p.name, how: p.how, driverId: p.driver_id, candidates: p.candidates, routes: [r.code], days: p.days.length });
      else {
        if (!x.routes.includes(r.code)) x.routes.push(r.code);
        x.days += p.days.length;
        // Unsure on any route: still to check.
        if (unsure && x.how !== "none") Object.assign(x, { how: p.how, driverId: p.driver_id });
      }
    }
  const toCheck = [...names.values()].filter((x) => x.how === "similar" || x.how === "none");
  const fallback = s.routes.filter((r) => (r.matching?.source === "planning" || r.matching?.source === "previous") && r.driverId);
  // Only for a statement that was matched: an older one keeps its plain table.
  const matched = s.review != null || s.routes.some((r) => r.matching);
  // A route whose days have their own drivers has someone, even without a route driver.
  const noDriver = matched ? s.routes.filter((r) => !r.matching?.people.length && !r.driverId && !r.days.some((d) => d.driverId)) : [];
  const notBilled = s.review?.toursNotBilled ?? [];
  const fx = s.review?.fedex ?? null;
  const fxNames = fx?.names ?? [];
  const fxUnnamed = fx?.unnamed ?? [];
  // Routes missing the same days go on one line: "220, 221 … on 1 Dec – 4 Dec".
  const byDates = new Map<string, string[]>();
  for (const m of fx?.missing ?? []) {
    const k = m.dates.join(", ");
    byDates.set(k, [...(byDates.get(k) ?? []), m.code]);
  }
  const fxMissing = [...byDates].map(([dates, codes]) => `${codes.join(", ")} (${dates})`);
  const fm = s.review?.fedexMonth ?? null;
  const fmGaps = fm && fm.exportGaps.length ? fm : null;
  const fmNoData = fm?.noData ?? [];
  if (
    !fmGaps &&
    !fmNoData.length &&
    !toCheck.length &&
    !fallback.length &&
    !noDriver.length &&
    !notBilled.length &&
    !fxNames.length &&
    !fxUnnamed.length &&
    !fxMissing.length
  )
    return null;

  const apply = (name: string, driverId: string | null) =>
    startBusy(async () => {
      const res = await setReportName(s.id, name, driverId);
      if (!res.ok) return toast(res.error, true);
      toast(driverId ? t.nameSaved(name, driverName.get(driverId) ?? "") : t.nameCleared(name));
      router.refresh();
    });
  const optionsFor = (x: NameItem): Option[] => [
    { value: "", label: t.noOne },
    ...x.candidates.filter((id) => driverName.has(id)).map((id) => ({ value: id, label: driverName.get(id)!, group: t.closeNames })),
    ...driverOptions.filter((o) => o.value && !x.candidates.includes(o.value)),
  ];
  const locked = !canEdit || busy || blocked;
  const item: CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
    padding: "10px 0",
    borderTop: "1px solid var(--row-line)",
    fontSize: 13,
  };

  return (
    <section className="glass" style={{ borderRadius: 24, padding: "14px 18px", opacity: busy ? 0.7 : 1 }} aria-busy={busy}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 6 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
            {t.checkMatches}
            {toCheck.length > 0 && <Chip tone="warn">{t.toCheck(toCheck.length)}</Chip>}
          </h2>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
            {fx && s.review?.daily
              ? t.fedexCheckSub(s.review.daily, s.review.period)
              : s.review?.period
                ? t.checkMatchesSub(s.review.period)
                : t.checkMatchesSubNoPeriod}
          </div>
        </div>
        {blocked && canEdit && <span style={{ fontSize: 12, color: "var(--warn)" }}>{t.saveFirst}</span>}
      </div>

      {toCheck.map((x) => (
        <div key={x.name} style={item}>
          <span
            aria-hidden="true"
            style={{ width: 8, height: 8, borderRadius: 99, background: x.how === "none" ? "var(--crit)" : "var(--warn)", flex: "none" }}
          />
          <span style={{ flex: "1 1 320px", minWidth: 0 }}>
            {x.how === "none" ? (
              <>
                <b>“{x.name}”</b> {t.notFoundLine(x.days, x.routes.join(", "))}
              </>
            ) : (
              <>
                <b>“{x.name}”</b> {t.similarLine(driverName.get(x.driverId ?? "") ?? "—", x.routes.join(", "))}
              </>
            )}
          </span>
          <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {x.how === "similar" && x.driverId && (
              <button type="button" className="btn2" disabled={locked} onClick={() => apply(x.name, x.driverId)} style={btnGhost}>
                <Icon d="M5 12l5 5L20 7" size={14} /> {t.thatsRight}
              </button>
            )}
            <Select
              variant="pill"
              ariaLabel={t.driverForName(x.name, "", x.routes.join(", "))}
              placeholder={x.how === "none" ? t.chooseDriver : t.otherDriver}
              height={34}
              width={210}
              value=""
              disabled={locked}
              onChange={(v) => apply(x.name, v || null)}
              options={optionsFor(x)}
            />
            {x.how === "none" && (
              <Link href="/drivers" className="btn2" style={{ ...btnGhost, textDecoration: "none" }}>
                {t.addDriver}
              </Link>
            )}
          </span>
        </div>
      ))}

      {fxNames.map((x) => (
        <div key={`fx-${x.name}`} style={item}>
          <span
            aria-hidden="true"
            style={{ width: 8, height: 8, borderRadius: 99, background: x.driverId ? "var(--warn)" : "var(--crit)", flex: "none" }}
          />
          <span>
            {x.driverId
              ? t.fedexSimilar(x.name, driverName.get(x.driverId) ?? "—", x.days, x.routes.join(", "))
              : t.fedexNotFound(x.name, x.days, x.routes.join(", "))}
          </span>
        </div>
      ))}
      {fxUnnamed.length > 0 && (
        <div style={item}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: "var(--warn)", flex: "none" }} />
          <span>{t.fedexUnnamed(fxUnnamed.map((u) => `${u.code} ${u.date}`).join(", "))}</span>
        </div>
      )}
      {fxMissing.length > 0 && (
        <div style={item}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: "var(--muted)", flex: "none" }} />
          <span>{t.fedexMissing(fxMissing.join("; "))}</span>
        </div>
      )}
      {fmGaps && (
        <div style={item}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: "var(--warn)", flex: "none" }} />
          <span>{t.fedexExportGap(fmGaps.exportRoutes.join(", "), fmGaps.exportCovers ?? "—", fmGaps.exportGaps)}</span>
        </div>
      )}
      {fmNoData.length > 0 && (
        <div style={item}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: "var(--warn)", flex: "none" }} />
          <span>{t.fedexNoData(fmNoData.join(", "))}</span>
        </div>
      )}
      {noDriver.length > 0 && (
        <div style={item}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: "var(--warn)", flex: "none" }} />
          <span>{t.noDriverRoutes(noDriver.map((r) => r.code).join(", "))}</span>
        </div>
      )}
      {fallback.map((r) => (
        <div key={r.id} style={item}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: "var(--muted)", flex: "none" }} />
          <span>
            {r.matching?.source === "planning"
              ? t.fromPlanningLine(r.code, driverName.get(r.driverId ?? "") ?? "—")
              : t.fromPreviousLine(r.code, driverName.get(r.driverId ?? "") ?? "—")}
          </span>
        </div>
      ))}
      {notBilled.map((x) => (
        <div key={x.code} style={item}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: "var(--muted)", flex: "none" }} />
          <span>{t.notBilledLine(x.code, x.days, x.names.join(", "))}</span>
        </div>
      ))}
    </section>
  );
}

/** Who drove a route according to the daily report, what each did, and their share of it. */
function PeopleTable({ route, driverName, edit }: { route: StatementRoute; driverName: Map<string, string>; edit: Edit }) {
  const t = useT("invoicing").statements;
  const people = route.matching?.people ?? [];
  const sum = (k: "stops" | "parcels" | "pickups") => people.reduce((n, p) => n + p.work[k], 0);
  const stops = sum("stops");
  const cell: CSSProperties = { padding: "6px 8px" };
  return (
    <div style={{ margin: "8px 0 12px" }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text2)", margin: "4px 0 6px" }}>{t.whoDrove}</div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: "left", fontSize: 12, color: "var(--muted)" }}>
            <th style={{ ...cell, fontWeight: 500 }}>{t.colInReport}</th>
            <th style={{ ...cell, fontWeight: 500 }}>{t.colDriver}</th>
            <th style={{ ...cell, ...num, fontWeight: 500 }}>{t.colDays}</th>
            <th style={{ ...cell, ...num, fontWeight: 500 }}>{t.colSaturdays}</th>
            <th style={{ ...cell, ...num, fontWeight: 500 }}>{t.colStops}</th>
            <th style={{ ...cell, ...num, fontWeight: 500 }}>{t.colParcels}</th>
            <th style={{ ...cell, ...num, fontWeight: 500 }}>{t.colPickups}</th>
            <th style={{ ...cell, ...num, fontWeight: 500 }}>{t.colShare}</th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => {
            const id = edit.people[p.name];
            return (
              <tr key={p.name} style={{ borderTop: "1px solid var(--row-line)" }}>
                <td style={cell}>{p.name}</td>
                <td style={{ ...cell, color: id ? "var(--text)" : "var(--crit)" }}>{id ? (driverName.get(id) ?? "—") : t.noOne}</td>
                <td style={{ ...cell, ...num }}>{p.days.length}</td>
                <td style={{ ...cell, ...num }}>{p.saturdays || "—"}</td>
                <td style={{ ...cell, ...num }}>{fmtNum(p.work.stops, 0)}</td>
                <td style={{ ...cell, ...num }}>{fmtNum(p.work.parcels, 0)}</td>
                <td style={{ ...cell, ...num }}>{fmtNum(p.work.pickups, 0)}</td>
                <td style={{ ...cell, ...num }}>{stops ? `${fmtNum((p.work.stops * 100) / stops, 0)}%` : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>{people.length > 1 ? t.splitNote : t.reportNote}</div>
    </div>
  );
}

/**
 * A route's days and who drove each: the route's driver unless another is
 * set for that day. With an Excel export's details: packages and stops per day.
 */
function DaysTable({
  route,
  edit,
  saved,
  canEdit,
  driverOptions,
  driverName,
  onDay,
  onReset,
}: {
  route: StatementRoute;
  edit: Edit;
  saved: Edit;
  canEdit: boolean;
  driverOptions: { value: string; label: string; group?: string }[];
  driverName: Map<string, string>;
  onDay: (date: string, driverId: string) => void;
  onReset: () => void;
}) {
  const t = useT("invoicing").statements;
  const counts = new Map((route.details?.days ?? []).map((d) => [d.date, d]));
  const others = route.days.filter((d) => dayValue(edit, d.date) !== SAME).length;
  const options = [
    { value: SAME, label: edit.driverId ? t.sameAsRoute(driverName.get(edit.driverId) ?? "—") : t.sameAsRouteNone },
    ...driverOptions.filter((o) => o.value !== edit.driverId),
  ];
  const cell: CSSProperties = { padding: "6px 8px", ...num };
  const head: CSSProperties = { ...th, fontWeight: 600, padding: "8px" };
  // Most scanned first (the database keeps its own key order).
  const codes = Object.entries(route.details?.codes ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <div style={{ marginBottom: route.details ? 0 : 12 }}>
      <div
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "6px 8px" }}
      >
        <span style={{ fontSize: 13, color: "var(--text2)" }}>{t.daysIntro}</span>
        {canEdit && others > 0 && (
          <button type="button" className="btn2" style={{ ...btnGhost, height: 30 }} onClick={onReset}>
            {t.allDaysRouteDriver}
          </button>
        )}
      </div>
      <table className="mt" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: "left", fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: ".04em" }}>
            <th style={head}>{t.colDay}</th>
            {route.details ? (
              <>
                <th style={{ ...head, textAlign: "right" }}>{t.colPackages}</th>
                <th style={{ ...head, textAlign: "right" }}>{t.colStops}</th>
                <th style={{ ...head, textAlign: "right" }}>{t.colPayable}</th>
                <th style={{ ...head, textAlign: "right" }}>{t.colNonPayable}</th>
              </>
            ) : (
              <>
                <th style={{ ...head, textAlign: "right" }}>{t.colLines}</th>
                <th style={{ ...head, textAlign: "right" }}>{t.colAmount}</th>
              </>
            )}
            <th style={head}>{t.colDriver}</th>
          </tr>
        </thead>
        <tbody>
          {route.days.map((d) => {
            const c = counts.get(d.date);
            const value = dayValue(edit, d.date);
            const changed = value !== dayValue(saved, d.date);
            const notPaid = c
              ? Object.entries(c.codes)
                  .filter(([k]) => NOT_PAID.includes(k))
                  .sort((a, b) => b[1] - a[1])
              : [];
            return (
              <tr
                key={d.date}
                style={{
                  borderTop: "1px solid var(--row-line)",
                  animation: "none",
                  background: changed ? "var(--tint)" : value !== SAME ? "var(--chip)" : undefined,
                }}
              >
                <td className="mt-main" style={{ padding: "6px 8px", whiteSpace: "nowrap", color: "var(--text2)" }}>
                  {d.label}
                </td>
                {c ? (
                  <>
                    <td data-label={t.colPackages} style={cell}>
                      {fmtNum(c.packages, 0)}
                    </td>
                    <td data-label={t.colStops} style={cell}>
                      {fmtNum(c.stops, 0)}
                    </td>
                    <td data-label={t.colPayable} style={{ ...cell, fontWeight: 600 }}>
                      {fmtNum(c.payable, 0)}
                    </td>
                    <td
                      data-label={t.colNonPayable}
                      style={{ ...cell, color: c.non_payable ? "var(--warn)" : "var(--muted)" }}
                      title={notPaid.length ? notPaid.map(([k, n]) => `${k}: ${n}`).join(" · ") : undefined}
                    >
                      {fmtNum(c.non_payable, 0)}
                    </td>
                  </>
                ) : route.details ? (
                  <td colSpan={4} />
                ) : (
                  <>
                    <td data-label={t.colLines} style={cell}>
                      {d.lines}
                    </td>
                    <td data-label={t.colAmount} style={{ ...cell, fontWeight: 600 }}>
                      {money(d.amount)}
                    </td>
                  </>
                )}
                <td data-label={t.colDriver} style={{ padding: "4px 8px" }}>
                  <Select
                    ariaLabel={t.dayDriverFor(route.code, d.label)}
                    height={32}
                    width={240}
                    value={value}
                    disabled={!canEdit}
                    onChange={(v) => onDay(d.date, v)}
                    options={options}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {route.details && (
        <div style={{ padding: "10px 8px 0", fontSize: 12, color: "var(--muted)", lineHeight: 1.6 }}>
          {codes.length > 0 && (
            <div>
              <b style={{ color: "var(--text2)", fontWeight: 600 }}>{t.scanCodes}</b>{" "}
              {codes.map(([k, n]) => `${k} ${fmtNum(n, 0)}`).join(" · ")}
            </div>
          )}
          <div>{route.details.source === "stop-activity" ? t.nonPayableRuleStops : t.nonPayableRule}</div>
        </div>
      )}
    </div>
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
