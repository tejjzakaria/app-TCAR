"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { DriverPhoto } from "@/components/DriverPhoto";
import { Chip } from "@/components/ListKit";
import { CountUp } from "@/components/CountUp";
import { Topbar } from "@/components/Topbar";
import { initials } from "@/lib/dates";
import { EmptyAction, EmptyRow, EmptyState } from "@/components/EmptyState";
import { PartnerLogo } from "@/components/PartnerLogo";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { matches } from "@/lib/search";
import { Select } from "@/components/Select";
import { ARCHIVE_ICON, RESTORE_ICON, useArchive } from "@/components/table/useArchive";
import { useRowKit } from "@/components/table/useRowKit";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { useShell } from "@/lib/shell-store";
import { TABLES } from "@/lib/tables/registry";
import { canEdit, type FieldValue } from "@/lib/tables/types";
import { resolveFlag } from "./actions";
import { MessageDriversDialog } from "./message-dialog";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type Status = "Working" | "Starting" | "Available" | "On leave";
type TabId = "all" | Status;
/** The most urgent document. problem: expired or missing (else expiring soon). */
export type Expiry = { doc: string; left: string; level: "crit" | "warn"; problem: boolean };
export type DocLevel = "ok" | "crit" | "warn" | "expired" | "missing";
export type DriverDoc = { type: string; note: string; level: DocLevel };
/** One partner a driver works for (one open placement). */
export type DriverPartner = {
  partnerId: string;
  partner: string;
  depot: string;
  route: string | null;
  /** Start date, when the placement has not started yet. */
  startsOn: string | null;
};
/** Something the spreadsheet import was not sure about, to be checked by HR. */
export type FlagKind = "Guessed match" | "Worked out" | "Approximate date" | "Merged" | "Left out";
export type DriverFlag = { id: string; kind: FlagKind; source: string; message: string };
export type Driver = {
  id: string;
  name: string;
  phone: string;
  /** Every partner the driver works for; a driver can be placed with several. */
  partners: DriverPartner[];
  lic: string;
  status: Status;
  since: string;
  lang: string;
  exp: Expiry | null;
  docs: DriverDoc[];
  /** Open review flags from the spreadsheet import. */
  flags: DriverFlag[];
  /** Their driver app login: when they last opened it and how many phones get notifications. Null without the app. */
  app: { lastSeen: string | null; phones: number } | null;
  /** Stored values of the editable columns, for editing. */
  raw: Record<string, FieldValue>;
  /** When they were archived (hidden from the list and the pickers); null when current. */
  archivedAt: string | null;
  archivedReason: string | null;
  /** Their accepted selfie (profile photo), or null. */
  photo: string | null;
};
export type DriversData = {
  drivers: Driver[];
  counts: Record<TabId, number>;
  startingTomorrow: number;
  /** Partner names for the filter. */
  partnerNames: string[];
  /** People who can edit and delete in Drivers can mark review flags as checked. */
  canResolveFlags: boolean;
  /** Whether they may message drivers through the app (Drivers "edit", or Planning "edit" over every depot). */
  canMessage: boolean;
  /** Every depot, for the message dialog. */
  depots: { id: string; label: string }[];
};

type AppFilter = "all" | "has" | "none" | "noPush";

const PHONE_ICON = "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2";
const CHAT_ICON = "M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z";

/** The partner filter's value for "All partners". */
const ALL_PARTNERS = "*all*";

type DocFilter = "all" | "problem" | "expiring" | "complete";

/** Which documents group a driver falls in, from their most urgent document. */
function docGroup(d: Driver): Exclude<DocFilter, "all"> {
  if (!d.exp) return "complete";
  return d.exp.problem ? "problem" : "expiring";
}

const ST: Record<Status, { bg: string; fg: string }> = {
  Working: { bg: "var(--ok-bg)", fg: "var(--ok)" },
  Starting: { bg: "var(--info-bg)", fg: "var(--info)" },
  Available: { bg: "var(--chip)", fg: "var(--text2)" },
  "On leave": { bg: "var(--warn-bg)", fg: "var(--warn)" },
};

/** The status tabs. Statuses are stored values, so they keep their English names. */
const TABS: TabId[] = ["all", "Working", "Starting", "Available", "On leave"];

const CUBE = (
  <svg viewBox="0 0 28 28" aria-hidden="true" style={{ width: 28, height: 28, flex: "none" }}>
    <path d="M14 2L26 9L14 16L2 9Z" fill="#37B34A" />
    <path d="M2 9L14 16V27L2 20Z" fill="#006838" />
    <path d="M26 9L14 16V27L26 20Z" fill="#009345" />
  </svg>
);

const panelGlass: CSSProperties = {
  borderRadius: 24,
  background: "var(--glass)",
  border: "1px solid var(--glass-line)",
  backdropFilter: "blur(28px) saturate(1.6)",
  WebkitBackdropFilter: "blur(28px) saturate(1.6)",
  boxShadow: "var(--glass-sh)",
};

const btn2: CSSProperties = {
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  cursor: "pointer",
};

const FLAG_TONE: Record<FlagKind, { bg: string; fg: string }> = {
  "Guessed match": { bg: "var(--warn-bg)", fg: "var(--warn)" },
  "Worked out": { bg: "var(--info-bg)", fg: "var(--info)" },
  "Approximate date": { bg: "var(--chip)", fg: "var(--text2)" },
  Merged: { bg: "var(--info-bg)", fg: "var(--info)" },
  "Left out": { bg: "var(--crit-bg)", fg: "var(--crit)" },
};

// ── View ──────────────────────────────────────────────────────────────────

const DOC_TONE: Record<DocLevel, { icon: string; bg: string; fg: string; noteFg: string }> = {
  ok: {
    icon: "✓",
    bg: "var(--ok-bg)",
    fg: "var(--ok)",
    noteFg: "var(--muted)",
  },
  warn: {
    icon: "!",
    bg: "var(--warn-bg)",
    fg: "var(--warn)",
    noteFg: "var(--warn)",
  },
  crit: {
    icon: "!",
    bg: "var(--crit-bg)",
    fg: "var(--crit)",
    noteFg: "var(--crit)",
  },
  expired: {
    icon: "×",
    bg: "var(--crit-bg)",
    fg: "var(--crit)",
    noteFg: "var(--crit)",
  },
  missing: {
    icon: "?",
    bg: "var(--chip)",
    fg: "var(--text2)",
    noteFg: "var(--muted)",
  },
};

export function DriversView({ drivers, counts, startingTomorrow, partnerNames, canResolveFlags, canMessage, depots }: DriversData) {
  const t = useT("drivers");
  const tc = useT("common");
  const tp = useT("pages").app.drivers;
  const docFilters: { value: DocFilter; label: string }[] = [
    { value: "all", label: tc.all },
    { value: "problem", label: t.docFilters.problem },
    { value: "expiring", label: t.docFilters.expiring },
    { value: "complete", label: t.docFilters.complete },
  ];
  const [tab, setTab] = useState<TabId>("all");
  const [partner, setPartner] = useState(ALL_PARTNERS);
  const [selIdx, setSelIdx] = useState(0);
  const [review, setReview] = useState(false);
  const [q, setQ] = useState("");
  const [docFilter, setDocFilter] = useState<DocFilter>("all");
  const [appFilter, setAppFilter] = useState<AppFilter>("all");
  const [messaging, setMessaging] = useState(false);
  const f = useFormat();
  // Flags marked as checked here: hidden at once, before the page reloads its data.
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const [busyFlag, setBusyFlag] = useState<string | null>(null);
  const [flagError, setFlagError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();
  const tt = useT("table");
  const ta = tt.archive;
  const [archived, setArchived] = useState(false);
  const arch = useArchive<Driver>({ kind: "drivers", noun: tt.nouns.driver, id: (d) => d.id });
  const mayArchive = canEdit(useShell()?.user, TABLES.drivers);
  const kit = useRowKit<Driver>({
    table: "drivers",
    id: (d) => d.id,
    name: (d) => d.name,
    values: (d) => d.raw,
    bulk: mayArchive
      ? {
          actions: [
            { label: ta.archive, icon: ARCHIVE_ICON, writes: true, only: (d: Driver) => !d.archivedAt, run: (ds: Driver[]) => arch.archive(ds) },
            { label: ta.restore, icon: RESTORE_ICON, writes: true, only: (d: Driver) => !!d.archivedAt, run: (ds: Driver[]) => arch.restore(ds) },
          ],
        }
      : undefined,
    actions: (d) => [
      { label: t.openProfile, icon: ICONS.user, onSelect: () => router.push(`/drivers/${d.id}`) },
      {
        label: t.call,
        disabled: d.phone === "—",
        onSelect: () => {
          if (d.phone !== "—") window.location.href = `tel:${d.phone.replace(/[^\d+]/g, "")}`;
        },
      },
      ...(mayArchive
        ? [
            d.archivedAt
              ? { label: ta.restore, icon: RESTORE_ICON, separated: true, onSelect: () => void arch.restore([d]) }
              : { label: ta.archive, icon: ARCHIVE_ICON, separated: true, onSelect: () => arch.archive([d]) },
          ]
        : []),
    ],
  });
  const archivedCount = drivers.filter((d) => d.archivedAt).length;
  const showArchived = archived && archivedCount > 0;
  const openFlags = (d: Driver) => d.flags.filter((f) => !checked.has(f.id));
  const needsReview = drivers.filter((d) => !d.archivedAt && openFlags(d).length > 0).length;

  const markChecked = (id: string) => {
    setBusyFlag(id);
    setFlagError(null);
    startTransition(async () => {
      const res = await resolveFlag(id);
      if (res.ok) setChecked((prev) => new Set(prev).add(id));
      else setFlagError(res.error);
      setBusyFlag(null);
    });
  };

  const tiles: { value: string; label: ReactNode }[] = [
    { value: String(counts.all), label: t.tiles.total },
    { value: String(counts.Working), label: "Working" },
    {
      value: String(counts.Starting),
      label: (
        <>
          Starting{" "}
          {startingTomorrow > 0 && (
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
              {t.tiles.tomorrow(startingTomorrow)}
            </span>
          )}
        </>
      ),
    },
    { value: String(counts.Available), label: "Available" },
    { value: String(counts["On leave"]), label: "On leave" },
  ];

  const list = kit
    .visible(drivers)
    .filter(
      (d) =>
        Boolean(d.archivedAt) === showArchived &&
        (tab === "all" || d.status === tab) &&
        (partner === ALL_PARTNERS || d.partners.some((x) => x.partner === partner)) &&
        (!review || openFlags(d).length > 0) &&
        (docFilter === "all" || docGroup(d) === docFilter) &&
        (appFilter === "all" ||
          (appFilter === "has" && d.app !== null) ||
          (appFilter === "none" && d.app === null) ||
          (appFilter === "noPush" && d.app !== null && d.app.phones === 0)) &&
        matches(q, d.name, d.phone, d.lic, d.status, ...d.partners.flatMap((x) => [x.partner, x.depot, x.route])),
    );
  const filtering =
    q.trim() !== "" || docFilter !== "all" || appFilter !== "all" || review || partner !== ALL_PARTNERS || tab !== "all" || showArchived;
  const clearAll = () => {
    setTab("all");
    setArchived(false);
    setPartner(ALL_PARTNERS);
    setReview(false);
    setQ("");
    setDocFilter("all");
    setAppFilter("all");
    setSelIdx(0);
  };
  const {
    rows: pageRows,
    offset,
    bar,
  } = usePagination(list, {
    storageKey: "drivers",
    resetKey: `${tab}|${partner}|${review}|${docFilter}|${appFilter}|${q}|${showArchived}`,
    onPageChange: (first) => setSelIdx(first),
  });
  const sel = Math.max(0, Math.min(selIdx, list.length - 1));
  const p: Driver | undefined = list[sel];
  const pSt = ST[p?.status ?? "Available"];
  const docs = (p?.docs ?? []).map((d) => ({ ...d, ...DOC_TONE[d.level] }));
  const pFlags = p ? openFlags(p) : [];

  return (
    <>
      <Topbar eyebrow={tp.eyebrow} heading={tp.heading} />
      {messaging && <MessageDriversDialog depots={depots} onClose={() => setMessaging(false)} />}

      <div
        className="tiles"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {tiles.map((t, i) => (
          <div
            key={i}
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

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div
          role="tablist"
          aria-label={t.statusTabs}
          style={{
            display: "flex",
            gap: 4,
            padding: 4,
            borderRadius: 14,
            background: "var(--chip)",
          }}
        >
          {TABS.map((id) => {
            const on = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => {
                  setTab(id);
                  setSelIdx(0);
                }}
                style={{
                  height: 36,
                  padding: "0 14px",
                  border: 0,
                  borderRadius: 10,
                  cursor: "pointer",
                  font: `600 13px ${F.body}`,
                  color: "var(--text)",
                  background: on ? "var(--sel)" : "transparent",
                  boxShadow: on ? "0 1px 3px rgba(0,0,0,.1)" : "none",
                }}
              >
                {id === "all" ? tc.all : id} <span style={{ color: "var(--muted)", fontWeight: 500 }}>{counts[id]}</span>
              </button>
            );
          })}
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <SearchBox
            label={t.searchLabel}
            placeholder={t.searchPlaceholder}
            value={q}
            onChange={(v) => {
              setQ(v);
              setSelIdx(0);
            }}
          />
          <Select
            variant="pill"
            label={t.documents}
            value={docFilter}
            onChange={(v) => {
              setDocFilter(v as DocFilter);
              setSelIdx(0);
            }}
            options={docFilters}
          />
          {(needsReview > 0 || review) && (
            <button
              type="button"
              className="btn2"
              aria-pressed={review}
              title={t.needsReviewTitle}
              onClick={() => {
                setReview((v) => !v);
                setSelIdx(0);
              }}
              style={{
                ...btn2,
                height: 44,
                padding: "0 16px",
                borderRadius: 12,
                font: `600 13px ${F.body}`,
                display: "flex",
                alignItems: "center",
                gap: 8,
                ...(review ? { background: "var(--warn-bg)", color: "var(--warn)", borderColor: "transparent" } : null),
              }}
            >
              <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--warn)" }} />
              {t.needsReview} <span style={{ fontWeight: 500, opacity: 0.8 }}>{needsReview}</span>
            </button>
          )}
          <Select
            variant="pill"
            label={t.partner}
            value={partner}
            onChange={(v) => {
              setPartner(v);
              setSelIdx(0);
            }}
            options={[{ value: ALL_PARTNERS, label: t.allPartners }, ...partnerNames.map((p) => ({ value: p, label: p }))]}
          />
          <Select
            variant="pill"
            label={t.app.filter}
            value={appFilter}
            onChange={(v) => {
              setAppFilter(v as AppFilter);
              setSelIdx(0);
            }}
            options={[
              { value: "all", label: t.app.all },
              { value: "has", label: t.app.has },
              { value: "none", label: t.app.none },
              { value: "noPush", label: t.app.noPush },
            ]}
          />
          {archivedCount > 0 && (
            <button
              type="button"
              className="btn2"
              aria-pressed={showArchived}
              onClick={() => {
                setArchived(!showArchived);
                setSelIdx(0);
              }}
              style={{
                ...btn2,
                height: 44,
                padding: "0 16px",
                borderRadius: 12,
                font: `600 13px ${F.body}`,
                display: "flex",
                alignItems: "center",
                gap: 8,
                ...(showArchived ? { background: "var(--tint)", color: "var(--green)" } : null),
              }}
            >
              <Icon d={ARCHIVE_ICON} size={16} />
              {ta.show(archivedCount)}
            </button>
          )}
          {canMessage && (
            <button
              type="button"
              className="btn2"
              onClick={() => setMessaging(true)}
              style={{
                ...btn2,
                height: 44,
                padding: "0 16px",
                borderRadius: 12,
                font: `600 13px ${F.body}`,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Icon d={CHAT_ICON} size={16} />
              {t.message.button}
            </button>
          )}
          <button
            type="button"
            className="btn2"
            style={{
              ...btn2,
              height: 44,
              padding: "0 16px",
              borderRadius: 12,
              font: `600 13px ${F.body}`,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Icon d="M12 3v12M7 10l5 5 5-5M5 21h14" size={16} />
            {t.export}
          </button>
        </div>
      </div>

      <div className="wrap" style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <section style={{ ...panelGlass, flex: 1, width: "100%", minWidth: 0, overflow: "hidden" }}>
          {kit.bulk.bar(list)}
          <div style={{ overflowX: "auto" }}>
            <table
              className="mt"
              style={{
                width: "100%",
                minWidth: 700,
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
                  {kit.bulk.headCell(pageRows)}
                  <th style={{ fontWeight: 500, padding: kit.bulk.on ? "12px 8px" : "12px 16px" }}>{t.cols.driver}</th>
                  <th style={{ fontWeight: 500, padding: "12px 8px" }}>{t.cols.partners}</th>
                  <th style={{ fontWeight: 500, padding: "12px 8px" }}>{t.cols.licence}</th>
                  <th style={{ fontWeight: 500, padding: "12px 8px" }}>{t.cols.documents}</th>
                  <th style={{ fontWeight: 500, padding: "12px 8px" }}>{t.cols.status}</th>
                  <th style={{ width: 46 }}>
                    <span className="sr-only-tc">{tc.actions}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.length === 0 && (
                  <EmptyRow
                    colSpan={6 + kit.bulk.cols}
                    icon={ICONS.drivers}
                    title={
                      q.trim()
                        ? t.empty.noMatch(q.trim())
                        : docFilter !== "all"
                          ? t.empty.noDocGroup
                          : review
                            ? t.empty.allChecked
                            : partner !== ALL_PARTNERS
                              ? t.empty.noPartner(partner)
                              : tab === "all"
                                ? t.empty.noneYet
                                : t.empty.noStatus(tab)
                    }
                    action={filtering ? <EmptyAction onClick={clearAll}>{t.empty.clear}</EmptyAction> : undefined}
                  >
                    {q.trim() || docFilter !== "all"
                      ? t.empty.noMatchBody
                      : review
                        ? t.empty.allCheckedBody
                        : partner !== ALL_PARTNERS
                          ? t.empty.noPartnerBody
                          : tab === "all"
                            ? t.empty.noneYetBody
                            : t.empty.noStatusBody}
                  </EmptyRow>
                )}
                {pageRows.map((r, n) => {
                  const i = offset + n;
                  const on = i === sel;
                  const st = ST[r.status];
                  const crit = r.exp?.level === "crit";
                  const docFg = r.exp ? (crit ? "var(--crit)" : "var(--warn)") : "var(--ok)";
                  return (
                    <tr
                      key={r.id}
                      {...kit.rowProps(r)}
                      style={{
                        borderTop: "1px solid var(--row-line)",
                        background: on ? "var(--sel-row)" : "transparent",
                      }}
                    >
                      {kit.bulk.cell(r)}
                      <td className="mt-main" style={{ padding: kit.bulk.on ? "9px 8px" : "9px 16px" }}>
                        <button
                          type="button"
                          onClick={() => {
                            // Phones have no room for the preview beside the list: open the profile.
                            if (window.matchMedia("(max-width: 900px)").matches) router.push(`/drivers/${r.id}`);
                            else setSelIdx(i);
                          }}
                          aria-pressed={on}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 12,
                            border: 0,
                            background: "transparent",
                            padding: 0,
                            cursor: "pointer",
                            textAlign: "left",
                            font: "inherit",
                            color: "inherit",
                          }}
                        >
                          <span
                            aria-hidden="true"
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: "50%",
                              flex: "none",
                              display: "grid",
                              placeItems: "center",
                              background: on ? "var(--btn)" : "var(--chip)",
                              color: on ? "#FFFFFF" : "var(--text)",
                              font: `600 12px ${F.body}`,
                              overflow: "hidden",
                            }}
                          >
                            <DriverPhoto driverId={r.id} file={r.photo}>
                              {initials(r.name)}
                            </DriverPhoto>
                          </span>
                          <span>
                            <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                              {r.name}
                              {r.archivedAt && (
                                <span title={r.archivedReason ?? undefined}>
                                  <Chip tone="neutral">{ta.chip}</Chip>
                                </span>
                              )}
                              {r.app && (
                                <span
                                  role="img"
                                  aria-label={t.app.title(r.app.lastSeen ? t.app.opened(f.ago(r.app.lastSeen)) : t.app.neverOpened, r.app.phones > 0)}
                                  title={t.app.title(r.app.lastSeen ? t.app.opened(f.ago(r.app.lastSeen)) : t.app.neverOpened, r.app.phones > 0)}
                                  style={{ display: "inline-flex", color: r.app.phones > 0 ? "var(--ok)" : "var(--muted)" }}
                                >
                                  <Icon d={PHONE_ICON} size={14} />
                                </span>
                              )}
                            </span>
                            <span
                              style={{
                                display: "block",
                                fontSize: 12,
                                color: "var(--muted)",
                              }}
                            >
                              {r.phone}
                              {openFlags(r).length > 0 && (
                                <span style={{ color: "var(--warn)", fontWeight: 600 }}> · {t.toCheck(openFlags(r).length)}</span>
                              )}
                            </span>
                          </span>
                        </button>
                      </td>
                      <td data-label={t.cols.partners} style={{ padding: "9px 8px", color: "var(--text2)" }}>
                        <PartnerList partners={r.partners} />
                      </td>
                      <td data-label={t.cols.licence} style={{ padding: "9px 8px" }}>
                        {kit.cell(
                          r,
                          "licences",
                          <span
                            style={{
                              font: `500 12px ${F.mono}`,
                              padding: "3px 8px",
                              borderRadius: 6,
                              background: "var(--chip)",
                            }}
                          >
                            {r.lic}
                          </span>,
                        )}
                      </td>
                      <td data-label={t.cols.documents} style={{ padding: "9px 8px" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: 13,
                            fontWeight: 500,
                            color: docFg,
                          }}
                        >
                          <span aria-hidden="true">{r.exp ? "!" : "✓"}</span>
                          {r.exp ? `${r.exp.doc} · ${r.exp.left}` : t.docsComplete}
                        </span>
                      </td>
                      <td data-label={t.cols.status} style={{ padding: "9px 8px" }}>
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
                              background: st.bg,
                              color: st.fg,
                            }}
                          >
                            <span
                              aria-hidden="true"
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: "50%",
                                background: "currentColor",
                              }}
                            />
                            {r.status}
                          </span>,
                        )}
                      </td>
                      <td className="mt-act" style={{ textAlign: "right", padding: "9px 12px 9px 4px" }}>
                        {kit.menu(r)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {list.length > 0 && <Pagination {...bar} noun={t.noun} />}
          {kit.dialogs}
          {arch.dialogs}
        </section>

        <aside
          className="panel"
          aria-label={t.preview}
          style={{
            ...panelGlass,
            width: 330,
            maxWidth: "100%",
            flex: "none",
            padding: 22,
            display: "flex",
            flexDirection: "column",
            gap: 18,
          }}
        >
          {!p ? (
            <div style={{ margin: "auto" }}>
              <EmptyState compact icon={ICONS.drivers} title={t.noneSelected}>
                {t.noneSelectedBody}
              </EmptyState>
            </div>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 18,
                    display: "grid",
                    placeItems: "center",
                    background: "var(--brand)",
                    color: "#FFFFFF",
                    font: `700 18px ${F.display}`,
                    overflow: "hidden",
                  }}
                >
                  <DriverPhoto driverId={p.id} file={p.photo}>
                    {initials(p.name)}
                  </DriverPhoto>
                </span>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      font: `700 17px ${F.display}`,
                      letterSpacing: "-.01em",
                    }}
                  >
                    {p.name}
                  </div>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      marginTop: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      padding: "3px 9px",
                      borderRadius: 99,
                      background: pSt.bg,
                      color: pSt.fg,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: "50%",
                        background: "currentColor",
                      }}
                    />
                    {p.status}
                  </span>
                </div>
              </div>

              <dl
                style={{
                  margin: 0,
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: "12px 14px",
                  fontSize: 13,
                }}
              >
                {[
                  [t.facts.licence, p.lic],
                  [t.facts.since, p.since],
                  [t.facts.phone, p.phone],
                  [t.facts.languages, p.lang],
                ].map(([dt, dd]) => (
                  <div key={dt}>
                    <dt style={{ color: "var(--muted)" }}>{dt}</dt>
                    <dd style={{ margin: "2px 0 0", fontWeight: 600 }}>{dd}</dd>
                  </div>
                ))}
              </dl>

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--faint)" }}>
                  {t.partnersHeading}
                  {p.partners.length > 0 ? ` · ${p.partners.length}` : ""}
                </div>
                {p.partners.length === 0 && (
                  <div style={{ fontSize: 13, color: "var(--muted)", padding: "8px 10px", borderRadius: 10, background: "var(--head)" }}>
                    {t.notPlacedWithPartner}
                  </div>
                )}
                {p.partners.map((x, i) => (
                  <div
                    key={`${x.partnerId}-${x.depot}-${i}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      fontSize: 13,
                      padding: "6px 10px",
                      borderRadius: 10,
                      background: "var(--head)",
                    }}
                  >
                    <PartnerLogo id={x.partnerId} name={x.partner} size={22} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ fontWeight: 600 }}>{x.partner}</span>
                      <span style={{ color: "var(--muted)" }}> · {x.depot}</span>
                    </span>
                    {x.startsOn && <span style={{ fontSize: 12, color: "var(--info)" }}>{t.from(x.startsOn)}</span>}
                    {x.route && <RouteChip route={x.route} />}
                  </div>
                ))}
              </div>

              {pFlags.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--warn)" }}>
                    {t.toCheckHeading} · {pFlags.length}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.flagsIntro}</div>
                  {flagError && (
                    <div role="alert" style={{ fontSize: 12, color: "var(--crit)" }}>
                      {flagError}
                    </div>
                  )}
                  {pFlags.map((f) => {
                    const tone = FLAG_TONE[f.kind];
                    return (
                      <div
                        key={f.id}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          fontSize: 13,
                          padding: "9px 10px",
                          borderRadius: 10,
                          background: "var(--head)",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              padding: "2px 8px",
                              borderRadius: 99,
                              background: tone.bg,
                              color: tone.fg,
                            }}
                          >
                            {t.flagKinds[f.kind] ?? f.kind}
                          </span>
                          <span style={{ fontSize: 12, color: "var(--muted)", flex: 1, minWidth: 0 }}>{f.source}</span>
                        </div>
                        <div style={{ lineHeight: 1.4, color: "var(--text2)" }}>{f.message}</div>
                        {canResolveFlags && (
                          <button
                            type="button"
                            className="btn2"
                            disabled={busyFlag === f.id}
                            onClick={() => markChecked(f.id)}
                            style={{
                              ...btn2,
                              alignSelf: "flex-start",
                              height: 30,
                              padding: "0 12px",
                              borderRadius: 8,
                              font: `600 12px ${F.body}`,
                              opacity: busyFlag === f.id ? 0.6 : 1,
                            }}
                          >
                            {busyFlag === f.id ? tc.saving : t.markChecked}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div
                  style={{
                    font: `500 11px ${F.mono}`,
                    letterSpacing: ".14em",
                    color: "var(--faint)",
                  }}
                >
                  {t.documentsHeading}
                </div>
                {docs.map((d) => (
                  <div
                    key={d.type}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      fontSize: 13,
                      padding: "8px 10px",
                      borderRadius: 10,
                      background: "var(--head)",
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: "50%",
                        flex: "none",
                        display: "grid",
                        placeItems: "center",
                        fontSize: 11,
                        fontWeight: 700,
                        background: d.bg,
                        color: d.fg,
                      }}
                    >
                      {d.icon}
                    </span>
                    <span style={{ flex: 1, fontWeight: 500 }}>{d.type}</span>
                    <span style={{ color: d.noteFg, fontWeight: 500 }}>{d.note}</span>
                  </div>
                ))}
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: 8,
                  marginTop: "auto",
                }}
              >
                <a
                  href={p.phone !== "—" ? `tel:${p.phone.replace(/[^\d+]/g, "")}` : undefined}
                  aria-disabled={p.phone === "—"}
                  className="btn2"
                  style={{
                    ...btn2,
                    height: 44,
                    borderRadius: 12,
                    font: `600 14px ${F.body}`,
                    display: "grid",
                    placeItems: "center",
                    textDecoration: "none",
                    opacity: p.phone === "—" ? 0.5 : 1,
                  }}
                >
                  {t.call}
                </a>
                <Link
                  href={`/drivers/${p.id}`}
                  className="btn1"
                  style={{
                    height: 44,
                    borderRadius: 12,
                    border: 0,
                    background: "var(--btn)",
                    font: `600 14px ${F.body}`,
                    color: "#FFFFFF",
                    cursor: "pointer",
                    display: "grid",
                    placeItems: "center",
                    textDecoration: "none",
                  }}
                >
                  {t.openProfile}
                </Link>
              </div>
            </>
          )}
        </aside>
      </div>
    </>
  );
}

function RouteChip({ route }: { route: string }) {
  const t = useT("drivers");
  return (
    <span
      title={t.route}
      style={{ font: `500 11px ${F.mono}`, padding: "2px 6px", borderRadius: 6, background: "var(--chip)", color: "var(--text2)" }}
    >
      {route}
    </span>
  );
}

/** A driver's partners in the table: one line each, at most two, then "+N more". */
function PartnerList({ partners }: { partners: DriverPartner[] }) {
  const t = useT("drivers");
  if (partners.length === 0) return <span style={{ color: "var(--muted)" }}>{t.notPlaced}</span>;
  const shown = partners.slice(0, 2);
  const more = partners.length - shown.length;
  return (
    <span className="mt-col" style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      {shown.map((x, i) => (
        <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
          <span>
            {x.partner} <span style={{ color: "var(--muted)" }}>· {x.depot}</span>
          </span>
          {x.route && <RouteChip route={x.route} />}
          {x.startsOn && <span style={{ fontSize: 12, color: "var(--info)" }}>{t.fromLower(x.startsOn)}</span>}
        </span>
      ))}
      {more > 0 && (
        <span
          title={partners
            .slice(2)
            .map((x) => `${x.partner} · ${x.depot}`)
            .join(", ")}
          style={{ fontSize: 12, color: "var(--muted)" }}
        >
          {t.more(more)}
        </span>
      )}
    </span>
  );
}
