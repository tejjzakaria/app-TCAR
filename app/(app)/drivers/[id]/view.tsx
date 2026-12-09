"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, useTransition, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { DriverPhoto } from "@/components/DriverPhoto";
import { Icon, ICONS } from "@/components/Icon";
import { Chip, DataTable, Mono, StatTiles, panelGlass, type Tone } from "@/components/ListKit";
import { Pagination, usePagination } from "@/components/Pagination";
import { PartnerLogo } from "@/components/PartnerLogo";
import { ReadDocumentDialog, canRead } from "@/components/ReadDocumentDialog";
import { Select } from "@/components/Select";
import { ARCHIVE_ICON, RESTORE_ICON, useArchive } from "@/components/table/useArchive";
import { useRowKit } from "@/components/table/useRowKit";
import { Topbar } from "@/components/Topbar";
import { UploadDocumentsDialog } from "@/components/UploadDocumentsDialog";
import { eur, initials, num } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { Formatters } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { may } from "@/lib/access";
import { useShell } from "@/lib/shell-store";
import { TABLES } from "@/lib/tables/registry";
import { canEdit, type FieldValue } from "@/lib/tables/types";
import { toast } from "@/lib/toast";
import { assignFuelCard } from "../../fleet/actions";
import { saveRow } from "../../rows";
import { PlacementDialog, type PlacementTarget } from "../../placements/PlacementDialog";
import { resolveFlag, revealPrivateField, type PrivateField } from "../actions";
import { AddDriverRowDialog, type DriverTable } from "./AddDriverRowDialog";
import { AppAccess, type AppAccessState } from "./app-access";
import { VoormanAccess, type VoormanState } from "./voorman-access";
import { FinesTab } from "./FinesTab";
import { GiveDialog, type CardOption, type GiveTarget, type VanOption } from "./GiveDialog";
import { IbanDialog } from "./iban-dialog";
import type { DocLevel, DriverFlag, FlagKind, Status } from "../view";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type Shift = {
  id: string;
  date: string;
  partnerId: string | null;
  partner: string | null;
  depot: string | null;
  route: string | null;
  start: string | null;
  end: string | null;
  breakMinutes: number;
  hours: number | null;
  source: string;
  approved: boolean;
  raw: Record<string, FieldValue>;
};
export type Charge = {
  id: string;
  kind: string;
  occurredOn: string | null;
  /** The amount on the fine (or of the charge). */
  amount: number;
  /** The company's administration fee on it, VAT excluded (0 when none). */
  adminFee: number;
  /** What the driver pays: amount + adminFee. */
  total: number;
  paid: number;
  /** Still to deduct; 0 when settled or waived. */
  open: number;
  status: string;
  description: string | null;
  location: string | null;
  plate: string | null;
  /** The decision number (CJIB) and dates on the fine. */
  reference: string | null;
  recordedOn: string | null;
  settledOn: string | null;
  /** The last day to pay it; null when not on file. */
  dueOn: string | null;
  /** Time of the offence, HH:MM; null when not on file. */
  occurredAt: string | null;
  /** The fine's PDF is kept with it (from Quick add → Upload document). */
  hasFile: boolean;
  /** The driver disputed it in the app: when and why. Null when never disputed. */
  dispute: { at: string; reason: string } | null;
  /**
   * Who had the van on the day, from the van history: this driver, another
   * driver, no one on file, or a plate not in the fleet. Null when there is no
   * plate or day, or the person may not see the fleet.
   */
  van: { state: "this" } | { state: "other"; who: string | null } | { state: "nobody" } | { state: "unknown" } | null;
  raw: Record<string, FieldValue>;
};
export type LeaveRow = {
  year: number;
  kind: "Holiday" | "ATV";
  entitled: number;
  carried: number;
  adjustment: number;
  taken: number;
  balance: number;
};

export type Profile = {
  id: string;
  name: string;
  /** Their accepted selfie (profile photo), or null. */
  photo: string | null;
  phone: string | null;
  email: string | null;
  status: Status;
  employment: string;
  /** When they were archived; null when current. */
  archivedAt: string | null;
  archivedReason: string | null;
  licences: string;
  automaticOnly: boolean;
  startedOn: string | null;
  leftOn: string | null;
  leaveReason: string | null;
  languages: string | null;
  /** ISO weekdays, 1 = Monday. */
  availableDays: number[];
  externalIds: { rowId: string; system: string; id: string; raw: Record<string, FieldValue> }[];
  placements: {
    id: string;
    depotId: string;
    partnerId: string | null;
    partner: string;
    depot: string;
    route: string | null;
    partnerRef: string | null;
    contract: string;
    startsOn: string;
    endsOn: string | null;
    state: "starting" | "current" | "ended";
    /** Why the placement started (e.g. a move from another depot). */
    note: string | null;
    raw: Record<string, FieldValue>;
  }[];
  docs: {
    id: string;
    type: string;
    note: string;
    level: DocLevel;
    last4: string | null;
    /** As stored ("Partner badge"); type is as shown ("FedEx badge"). */
    storedType: string;
    partner: string | null;
    /** A file or photos are kept, so it can be read with AI. */
    hasFile: boolean;
    raw: Record<string, FieldValue>;
  }[];
  flags: DriverFlag[];
  checkedFlags: number;
  vehicles: {
    id: string;
    plate: string;
    model: string | null;
    vehicleClass: string | null;
    route: string | null;
    depot: string | null;
    startsOn: string;
    endsOn: string | null;
    current: boolean;
    raw: Record<string, FieldValue>;
  }[];
  fuelCards: {
    id: string;
    provider: string | null;
    last4: string | null;
    plate: string | null;
    issuedOn: string | null;
    returnedOn: string | null;
    status: string;
    raw: Record<string, FieldValue>;
  }[];
  /** Who had which fuel card when (fuel_card_assignments), newest first; null while the database has no such table yet. */
  cardPeriods:
    | {
        id: string;
        cardId: string | null;
        name: string;
        startsOn: string;
        endsOn: string | null;
        current: boolean;
        raw: Record<string, FieldValue>;
      }[]
    | null;
  /** Recent fill-ups charged to the driver, each checked against the card and van history; null for those who may not see fuel. */
  fillUps:
    | {
        id: string;
        on: string;
        at: string | null;
        station: string | null;
        product: string | null;
        volume: number | null;
        amount: number;
        card: string | null;
        plate: string | null;
        /** Had this card on the day (fuel card history); null when unknown. */
        cardHeld: boolean | null;
        /** Had this van on the day (van history); null when the fill-up has no van. */
        vanHeld: boolean | null;
      }[]
    | null;
  fillUpTotal: number;
  /** A self-employed driver's company; null when none or not allowed. */
  business: { company: string; kvk: string | null; vat: string | null; agency: string | null } | null;
  /** The NIWO certificate on file. */
  niwo: { last4: string | null; expiresOn: string | null } | null;
  /** The driver's own rates, newest first; null when not allowed. */
  rates:
    | {
        id: string;
        validFrom: string;
        current: boolean;
        stop: number | null;
        hourly: number | null;
        deliveryNormal: number | null;
        deliverySmall: number | null;
        collectionNormal: number | null;
        collectionSmall: number | null;
        pickupNormal: number | null;
        pickupSmall: number | null;
        commission: number | null;
        note: string | null;
      }[]
    | null;
  items: {
    id: string;
    item: string;
    size: string | null;
    quantity: number;
    issuedOn: string | null;
    returnedOn: string | null;
    deposit: number | null;
    charged: number | null;
    raw: Record<string, FieldValue>;
  }[];
  /** The most recent shifts (up to 200). */
  shifts: Shift[];
  /** All shifts on file for the driver. */
  shiftTotal: number;
  /** Hours worked in the last 28 days. */
  recentHours: number;
  /** Only the parts the person may see (see); null when none. */
  money: null | {
    see: { contracts: boolean; charges: boolean; leave: boolean };
    contracts: {
      id: string;
      number: number;
      employer: string;
      type: string;
      hoursPerWeek: number | null;
      startsOn: string;
      endsOn: string | null;
      current: boolean;
      raw: Record<string, FieldValue>;
    }[];
    housing: {
      id: string;
      location: string;
      startsOn: string | null;
      endsOn: string | null;
      weeklyCost: number | null;
      raw: Record<string, FieldValue>;
    }[];
    charges: Charge[];
    leave: LeaveRow[];
  };
  /** For those who may see private details; null when nothing is on file or not allowed. */
  private: null | {
    dateOfBirth: string | null;
    nationality: string | null;
    euCitizen: boolean | null;
    address: string | null;
    privateEmail: string | null;
    bsnLast4: string | null;
    ibanLast4: string | null;
    idType: string | null;
    idLast4: string | null;
    idExpiresOn: string | null;
    workPermit: string | null;
    workPermitUntil: string | null;
    emergency: string | null;
    rni: { from: string; until: string | null } | null;
  };
  /** Stored values of the driver's editable columns, for editing. */
  raw: Record<string, FieldValue>;
};
export type ProfileData = {
  profile: Profile;
  canSeePrivate: boolean;
  canResolveFlags: boolean;
  canEditDrivers: boolean;
  /** The driver app: null when the driver was never invited. */
  app: AppAccessState;
  /** Team leader (voorman): the depots they lead and the depots to pick from; null before migration 20261209070000. */
  voorman: VoormanState;
  today: string;
  /** Vans and fuel cards that can be given to the driver; null for those who may not change the fleet. */
  pick: {
    /** Every van, free ones first; inUse = not archived, returned or sold; holder = who has it today. */
    vans: VanOption[];
    /** Every fuel card, free ones first; holder = who has it now. */
    cards: CardOption[];
  } | null;
};

// ── Look ──────────────────────────────────────────────────────────────────

const STATUS_TONE: Record<Status, Tone> = { Working: "ok", Starting: "info", Available: "neutral", "On leave": "warn" };
const DOC_TONE: Record<DocLevel, Tone> = { ok: "ok", warn: "warn", crit: "crit", expired: "crit", missing: "crit" };
const FLAG_TONE: Record<FlagKind, Tone> = {
  "Guessed match": "warn",
  "Worked out": "info",
  "Approximate date": "neutral",
  Merged: "info",
  "Left out": "crit",
};

type T = Messages<"driver">;

/** "3 Mar 2024 – 1 Jan 2025", "3 Mar 2024 – now", "until 1 Jan 2025". */
const makeRange = (t: T, f: Formatters) => (from: string | null, to: string | null) =>
  from ? (to ? `${f.date(from)} – ${f.date(to)}` : t.range.open(f.date(from))) : to ? t.range.until(f.date(to)) : t.range.none;

/** A card on the profile with a small monospace heading. */
function Card({
  title,
  count,
  children,
  tone,
  wide,
  action,
}: {
  title: string;
  count?: number;
  children: ReactNode;
  tone?: "warn";
  wide?: boolean;
  /** A button on the right of the title. */
  action?: ReactNode;
}) {
  return (
    <section
      style={{
        ...panelGlass,
        padding: 18,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        gridColumn: wide ? "1 / -1" : undefined,
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <h2
          style={{ margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: tone === "warn" ? "var(--warn)" : "var(--faint)" }}
        >
          {title.toUpperCase()}
          {count !== undefined && count > 0 ? ` · ${count}` : ""}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A small green "+ Add" at the top right of a card. */
function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: 0,
        border: 0,
        background: "transparent",
        color: "var(--green)",
        font: `600 12px ${F.body}`,
        whiteSpace: "nowrap",
        flex: "none",
        cursor: "pointer",
      }}
    >
      <Icon d={ICONS.plus} size={13} />
      {label}
    </button>
  );
}

/** A small heading inside a card, with buttons on the right. */
function SubHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
      <h3 style={{ margin: 0, font: `600 14px ${F.display}` }}>{title}</h3>
      {children && <span style={{ display: "inline-flex", gap: 14, flexWrap: "wrap" }}>{children}</span>}
    </div>
  );
}

/** Who had what when: a small table of periods, the current one marked, with each row's ⋯ menu. */
function PeriodTable({
  title = "",
  actions,
  head,
  cols,
  rows,
  empty,
}: {
  title?: string;
  actions?: ReactNode;
  head: string[];
  /** grid-template-columns for the cells (the menu gets its own column). */
  cols: string;
  rows: {
    key: string;
    cells: ReactNode[];
    current: boolean;
    faded?: boolean;
    title?: string;
    menu?: ReactNode;
    rowProps?: { onContextMenu?: (e: MouseEvent) => void };
  }[];
  empty: string;
}) {
  const grid: CSSProperties = { display: "grid", gridTemplateColumns: `${cols} 28px`, gap: 10, alignItems: "center" };
  return (
    <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
      {(title || actions) && <SubHead title={title}>{actions}</SubHead>}
      {rows.length === 0 ? (
        <Nothing>{empty}</Nothing>
      ) : (
        <div role="table" style={{ borderRadius: 10, background: "var(--head)", overflow: "hidden", fontSize: 13 }}>
          <div role="row" style={{ ...grid, padding: "7px 10px", fontSize: 11, color: "var(--faint)", borderBottom: "1px solid var(--row-line)" }}>
            {head.map((h) => (
              <span key={h} role="columnheader">
                {h}
              </span>
            ))}
            <span />
          </div>
          {rows.map((r) => (
            <div
              key={r.key}
              role="row"
              title={r.title}
              {...r.rowProps}
              style={{
                ...grid,
                padding: "6px 10px",
                borderTop: "1px solid var(--row-line)",
                opacity: r.faded ? 0.7 : 1,
                boxShadow: r.current ? "inset 3px 0 0 var(--green)" : undefined,
              }}
            >
              {r.cells.map((c, i) => (
                <span key={i} role="cell" style={{ minWidth: 0, overflowWrap: "anywhere", fontWeight: i === 0 ? 600 : 400 }}>
                  {c}
                </span>
              ))}
              <span style={{ justifySelf: "end" }}>{r.menu}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** The profile's tabs, kept in the address (?tab=fines) so a link can open one. */
const TAB_KEYS = ["overview", "vehicles", "files", "pay", "work", "fines"] as const;
type TabKey = (typeof TAB_KEYS)[number];

function useTab(): [TabKey, (t: TabKey) => void] {
  const params = useSearchParams();
  const path = usePathname();
  const asked = params.get("tab");
  const [tab, setTabState] = useState<TabKey>(TAB_KEYS.includes(asked as TabKey) ? (asked as TabKey) : "overview");
  const setTab = (next: TabKey) => {
    setTabState(next);
    // Only the address changes: no new request for the page's data.
    window.history.replaceState(null, "", next === "overview" ? path : `${path}?tab=${next}`);
  };
  return [tab, setTab];
}

function Tabs({ tab, onChange }: { tab: TabKey; onChange: (t: TabKey) => void }) {
  const t = useT("driver").tabs;
  return (
    <nav
      role="tablist"
      aria-label={t.overview}
      style={{
        ...panelGlass,
        padding: 6,
        display: "flex",
        gap: 4,
        overflowX: "auto",
        scrollbarWidth: "none",
      }}
    >
      {TAB_KEYS.map((k) => {
        const on = k === tab;
        return (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(k)}
            style={{
              flex: "1 0 auto",
              height: 40,
              padding: "0 16px",
              borderRadius: 12,
              border: 0,
              background: on ? "var(--btn)" : "transparent",
              color: on ? "#FFFFFF" : "var(--text)",
              font: `${on ? 700 : 500} 14px ${F.body}`,
              whiteSpace: "nowrap",
              cursor: "pointer",
            }}
          >
            {t[k]}
          </button>
        );
      })}
    </nav>
  );
}

const GRID: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 16, alignItems: "start" };
const masked = (last4: string | null) => (last4 ? `•••• ${last4}` : null);

/** A self-employed driver's company and their NIWO certificate. */
function CompanyCard({ business, niwo }: { business: Profile["business"]; niwo: Profile["niwo"] }) {
  const t = useT("driver").overview;
  const f = useFormat();
  const rows: [string, ReactNode][] = [];
  if (business) {
    rows.push([t.companyName, business.company]);
    if (business.kvk) rows.push([t.kvk, masked(business.kvk.slice(-4))]);
    if (business.vat) rows.push([t.vat, business.vat]);
    if (business.agency) rows.push([t.agency, business.agency]);
  }
  if (niwo) {
    rows.push([t.niwo, masked(niwo.last4) ?? dash]);
    rows.push([t.validUntil, niwo.expiresOn ? f.date(niwo.expiresOn) : dash]);
  }
  return (
    <Card title={t.company}>
      <Facts rows={rows} />
    </Card>
  );
}

/** Open fines in one line on the Overview, with the next deadline and a way to the Fines tab. */
function FinesBanner({ charges, onView }: { charges: Charge[]; onView: () => void }) {
  const t = useT("driver").overview;
  const f = useFormat();
  const open = charges.filter((c) => c.open > 0);
  const total = open.reduce((s, c) => s + c.open, 0);
  const next = open
    .map((c) => c.dueOn)
    .filter((d): d is string => !!d)
    .sort()[0];
  const any = open.length > 0;
  return (
    <section
      style={{
        ...panelGlass,
        gridColumn: "1 / -1",
        padding: "16px 20px",
        display: "flex",
        alignItems: "center",
        gap: 18,
        flexWrap: "wrap",
        boxShadow: any ? "inset 0 0 0 1.5px var(--warn)" : undefined,
      }}
    >
      <span style={{ color: any ? "var(--warn)" : "var(--green)" }}>
        <Icon d={ICONS.deductions} size={30} />
      </span>
      <div style={{ display: "grid", gap: 6 }}>
        <div style={{ font: `700 18px ${F.display}` }}>{t.fines}</div>
        {any ? <Chip tone="warn">{t.openFines(open.length)}</Chip> : <span style={{ fontSize: 13, color: "var(--muted)" }}>{t.noOpen}</span>}
      </div>
      {any && (
        <>
          <div style={{ font: `700 26px ${F.display}`, color: "var(--warn)" }}>{eur(total, 2)}</div>
          <div style={{ fontSize: 13, color: "var(--text2)", lineHeight: 1.4 }}>
            {t.nextDeadline}
            <br />
            <b>{next ? f.date(next) : t.noDeadline}</b>
          </div>
        </>
      )}
      <button
        type="button"
        onClick={onView}
        className="btnl"
        style={{
          marginLeft: "auto",
          height: 40,
          padding: "0 16px",
          borderRadius: 12,
          border: 0,
          background: any ? "var(--warn)" : "var(--btn)",
          color: "#FFFFFF",
          font: `700 14px ${F.body}`,
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          cursor: "pointer",
        }}
      >
        {t.viewFines}
        <Icon d={ICONS.chevronRight} size={14} />
      </button>
    </section>
  );
}

/** Fill-ups charged to the driver, each checked against who had the card and the van that day. */
function FillUpsCard({ fillUps, total }: { fillUps: Profile["fillUps"]; total: number }) {
  const t = useT("driver").fillUps;
  const f = useFormat();
  if (!fillUps) return null;
  const cols = "minmax(0, .9fr) minmax(0, 1.2fr) minmax(0, .9fr) minmax(0, 1.3fr) minmax(0, .8fr) minmax(0, 1.4fr)";
  const grid: CSSProperties = { display: "grid", gridTemplateColumns: cols, gap: 10, alignItems: "center" };
  return (
    <Card title={t.title} count={total} wide>
      {fillUps.length === 0 ? (
        <Nothing>{t.none}</Nothing>
      ) : (
        <div role="table" style={{ borderRadius: 10, background: "var(--head)", overflowX: "auto", fontSize: 13 }}>
          <div style={{ minWidth: 640 }}>
            <div role="row" style={{ ...grid, padding: "7px 10px", fontSize: 11, color: "var(--faint)" }}>
              {[t.date, t.card, t.plate, t.station, t.amount, t.check].map((h) => (
                <span key={h} role="columnheader">
                  {h}
                </span>
              ))}
            </div>
            {fillUps.map((x) => {
              const bad = x.cardHeld === false ? t.cardNotHeld : x.vanHeld === false ? t.vanNotHeld : null;
              const good = x.cardHeld ? (x.vanHeld ? t.cardHeld : t.cardOnly) : null;
              return (
                <div key={x.id} role="row" style={{ ...grid, padding: "6px 10px", borderTop: "1px solid var(--row-line)" }}>
                  <span role="cell">
                    {f.date(x.on)}
                    {x.at ? <span style={{ color: "var(--muted)" }}> {x.at}</span> : null}
                  </span>
                  <span role="cell" style={{ overflowWrap: "anywhere" }}>
                    {x.card ?? "—"}
                  </span>
                  <span role="cell">{x.plate ? <Mono>{x.plate}</Mono> : "—"}</span>
                  <span role="cell" style={{ overflowWrap: "anywhere", color: "var(--text2)" }}>
                    {[x.station, x.product].filter(Boolean).join(" · ") || "—"}
                  </span>
                  <span role="cell" style={{ fontWeight: 600 }}>
                    {eur(x.amount, 2)}
                  </span>
                  <span role="cell">{bad ? <Chip tone="warn">{bad}</Chip> : good ? <Chip tone="ok">{good}</Chip> : null}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {total > fillUps.length && <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.latest(fillUps.length, total)}</div>}
    </Card>
  );
}

/** A self-employed driver's own rates, the current ones first. */
function RatesCard({ rates }: { rates: Profile["rates"] }) {
  const t = useT("driver").rates;
  const f = useFormat();
  if (!rates) return null;
  const money = (v: number | null, digits = 3) => (v === null ? "—" : eur(v, digits));
  const pair = (a: number | null, b: number | null) => (a === null && b === null ? null : `${money(a)} / ${money(b)}`);
  return (
    <Card title={t.title} count={rates.length} wide>
      {rates.length === 0 && <Nothing>{t.none}</Nothing>}
      {rates.map((r) => (
        <div key={r.id} style={{ padding: "10px 12px", borderRadius: 10, background: "var(--head)", opacity: r.current ? 1 : 0.75 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <b style={{ fontSize: 13 }}>{t.from(f.date(r.validFrom))}</b>
            {r.current && <Chip tone="ok">{t.current}</Chip>}
          </div>
          <Facts
            rows={(
              [
                [t.stop, r.stop === null ? null : money(r.stop)],
                [t.hourly, r.hourly === null ? null : money(r.hourly, 2)],
                [t.delivery, pair(r.deliveryNormal, r.deliverySmall)],
                [t.collection, pair(r.collectionNormal, r.collectionSmall)],
                [t.pickup, pair(r.pickupNormal, r.pickupSmall)],
                [t.commission, r.commission === null ? t.agencyOwn : money(r.commission, 2)],
              ] as [string, ReactNode][]
            ).filter(([, v]) => v !== null)}
          />
          {r.note && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>{r.note}</div>}
        </div>
      ))}
    </Card>
  );
}

/** A new row in one of the driver's tables, as the profile opens it. */
type Adding = { table: DriverTable; title: string; initial: Record<string, FieldValue> } | null;

/** One line in a card: what it is on the left, details under it, a status on the right, then the row's ⋯ menu. */
function Line({
  main,
  sub,
  side,
  lead,
  faded,
  menu,
  rowProps,
}: {
  main: ReactNode;
  sub?: ReactNode;
  side?: ReactNode;
  lead?: ReactNode;
  faded?: boolean;
  menu?: ReactNode;
  /** From the row kit: right-click opens the row's menu. */
  rowProps?: { onContextMenu?: (e: MouseEvent) => void };
}) {
  return (
    <div
      {...rowProps}
      style={{
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 10,
        fontSize: 13,
        padding: "8px 10px",
        borderRadius: 10,
        background: "var(--head)",
        opacity: faded ? 0.7 : 1,
      }}
    >
      {lead}
      {/* Wraps under the lead on narrow screens instead of squeezing to a sliver. */}
      <div style={{ flex: "1 1 180px", minWidth: 0 }}>
        <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{main}</div>
        {sub && (
          <div
            title={typeof sub === "string" && sub.length > 120 ? sub : undefined}
            style={{
              color: "var(--muted)",
              marginTop: 2,
              overflowWrap: "anywhere",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {sub}
          </div>
        )}
      </div>
      {(side || menu) && (
        <div style={{ flex: "none", display: "flex", alignItems: "center", gap: 6 }}>
          {side}
          {menu}
        </div>
      )}
    </div>
  );
}

function Nothing({ children }: { children: ReactNode }) {
  return (
    <div style={{ fontSize: 13, color: "var(--muted)", padding: "8px 10px", borderRadius: 10, background: "var(--head)" }}>{children}</div>
  );
}

/** Label / value pairs in two columns. */
function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl
      style={{ margin: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "12px 18px", fontSize: 13 }}
    >
      {/* A label can repeat (two ADP IDs on file), so the position is part of the key. */}
      {rows.map(([dt, dd], i) => (
        <div key={`${i}-${dt}`} style={{ minWidth: 0 }}>
          <dt style={{ color: "var(--muted)" }}>{dt}</dt>
          <dd style={{ margin: "2px 0 0", fontWeight: 600, overflowWrap: "anywhere" }}>
            {dd ?? <span style={{ color: "var(--muted)", fontWeight: 400 }}>—</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

// ── View ──────────────────────────────────────────────────────────────────

type Placement = Profile["placements"][number];
type Doc = Profile["docs"][number];
type VehicleRow = Profile["vehicles"][number];
type FuelCardRow = Profile["fuelCards"][number];
type CardPeriod = NonNullable<Profile["cardPeriods"]>[number];
type Item = Profile["items"][number];
type ExternalId = Profile["externalIds"][number];
type Money = NonNullable<Profile["money"]>;

const cardName = (c: FuelCardRow, t: T) => `${c.provider ?? t.vehicles.fuelCard}${c.last4 ? ` ···· ${c.last4}` : ""}`;
const itemName = (i: Item) => `${i.quantity > 1 ? `${i.quantity} × ` : ""}${i.item}${i.size ? ` · ${i.size}` : ""}`;
const dash = <span style={{ color: "var(--muted)", fontWeight: 400 }}>—</span>;

/** `slots`: the driver app panel with sick reports (Work tab) and payslips (Files tab), streamed in by the page. */
export function ProfileView({
  profile: p,
  canSeePrivate,
  canResolveFlags,
  canEditDrivers,
  app,
  voorman,
  today,
  pick,
  slots,
}: ProfileData & { slots?: { app: ReactNode; payslips: ReactNode } }) {
  const t = useT("driver");
  const tm = t.manage;
  const [tab, setTab] = useTab();
  const tf = useT("fleet").cards.assign;
  const f = useFormat();
  const router = useRouter();
  const range = makeRange(t, f);
  const tp = useT("placements");
  const tdoc = useT("documents");
  const user = useShell()?.user;
  const mayPlace = may(user, "placements", 2);
  const mayFleet = may(user, "fleet", 2);
  const mayItems = canEdit(user, TABLES.driver_items);
  const mayDocs = canEdit(user, TABLES.driver_documents);
  const [placing, setPlacing] = useState<PlacementTarget>(null);
  const [giving, setGiving] = useState<GiveTarget>(null);
  const [adding, setAdding] = useState<Adding>(null);
  const [uploading, setUploading] = useState(false);

  /** Ends a van assignment today (or on its first day, when it has not started yet). */
  async function handBack(v: VehicleRow) {
    const endsOn = v.startsOn > today ? v.startsOn : today;
    const res = await saveRow("vehicle_assignments", v.id, { ends_on: endsOn }).catch(() => ({ ok: false as const, error: tm.couldNotSave }));
    if (!res.ok) return toast({ text: res.error, tone: "crit" });
    toast({ text: tm.vanReturned(v.plate, f.date(endsOn)) });
    router.refresh();
  }
  /** Takes a fuel card off the driver today; its fill-ups stay with them. */
  async function takeBack(cardId: string, name: string) {
    const res = await assignFuelCard({ cardId, driverId: null, movesFrom: null }).catch(() => ({
      ok: false as const,
      error: tm.couldNotSave,
    }));
    if (!res.ok) return toast({ text: res.error, tone: "crit" });
    toast({ text: tf.saved(name, null, 0) });
    router.refresh();
  }
  const placementKit = useRowKit<Placement>({
    table: "placements",
    id: (x) => x.id,
    name: (x) => `${x.partner} · ${x.depot}`,
    values: (x) => x.raw,
    actions: (x) =>
      mayPlace && x.state !== "ended"
        ? [
            {
              label: tp.actions.change,
              icon: ICONS.arrowRight,
              onSelect: () =>
                setPlacing({
                  mode: "change",
                  from: {
                    id: x.id,
                    driverId: p.id,
                    driverName: p.name,
                    depotId: x.depotId,
                    partnerId: x.partnerId,
                    place: `${x.partner} · ${x.depot}`,
                    startsOn: x.startsOn,
                    endsOn: x.endsOn,
                    contract: x.contract,
                    route: x.route,
                    partnerRef: x.partnerRef,
                  },
                }),
            },
          ]
        : [],
  });
  const [reading, setReading] = useState<Doc | null>(null);
  const docKit = useRowKit<Doc>({
    table: "driver_documents",
    id: (d) => d.id,
    name: (d) => d.type,
    values: (d) => d.raw,
    actions: (d) => (mayDocs && canRead(d.storedType, d.hasFile) ? [{ label: tdoc.onFile.action, icon: ICONS.eye, onSelect: () => setReading(d) }] : []),
  });
  const vehicleKit = useRowKit<VehicleRow>({
    table: "vehicle_assignments",
    id: (v) => v.id,
    name: (v) => v.plate,
    values: (v) => v.raw,
    actions: (v) =>
      mayFleet && (!v.endsOn || v.endsOn > today)
        ? [{ label: tm.returnVan, icon: ICONS.arrowRight, onSelect: () => void handBack(v) }]
        : [],
  });
  const cardKit = useRowKit<FuelCardRow>({
    table: "fuel_cards",
    id: (c) => c.id,
    name: (c) => cardName(c, t),
    values: (c) => c.raw,
    actions: (c) => (mayFleet ? [{ label: tm.takeBack, icon: ICONS.arrowRight, onSelect: () => void takeBack(c.id, cardName(c, t)) }] : []),
  });
  const periodKit = useRowKit<CardPeriod>({
    table: "fuel_card_assignments",
    id: (c) => c.id,
    name: (c) => c.name,
    values: (c) => c.raw,
    actions: (c) =>
      mayFleet && !c.endsOn && c.cardId
        ? [{ label: tm.takeBack, icon: ICONS.arrowRight, onSelect: () => void takeBack(c.cardId!, c.name) }]
        : [],
  });
  const itemKit = useRowKit<Item>({ table: "driver_items", id: (i) => i.id, name: itemName, values: (i) => i.raw });
  const placements = placementKit.visible(p.placements);
  const docs = docKit.visible(p.docs);
  const vehicles = vehicleKit.visible(p.vehicles);
  const fuelCards = cardKit.visible(p.fuelCards);
  const cardPeriods = p.cardPeriods ? periodKit.visible(p.cardPeriods) : null;
  const th = tm.history;
  const until = (to: string | null) => (to ? f.date(to) : <b style={{ fontWeight: 600 }}>{th.now}</b>);
  const items = itemKit.visible(p.items);

  const year = +today.slice(0, 4);
  const currentPartners = p.placements.filter((x) => x.state !== "ended");
  // "Driver · FedEx Amsterdam" under the name.
  const role = [t.overview.role, ...currentPartners.filter((x) => x.state === "current").map((x) => `${x.partner} ${x.depot}`)].join(" · ");
  const docProblems = p.docs.filter((d) => d.level !== "ok").length;
  const openCharges = p.money?.charges.reduce((t, c) => t + c.open, 0) ?? 0;
  const holiday = p.money?.leave.find((l) => l.kind === "Holiday" && l.year === year) ?? p.money?.leave.find((l) => l.kind === "Holiday");

  const tiles = [
    { label: t.tiles.hours, value: t.hours(p.recentHours) },
    { label: t.tiles.shifts, value: p.shiftTotal },
    p.money?.see.charges
      ? { label: t.tiles.finesOpen, value: eur(openCharges), tone: openCharges > 0 ? ("warn" as Tone) : undefined }
      : { label: t.tiles.partnersNow, value: currentPartners.length },
    p.money?.see.leave
      ? { label: holiday ? t.tiles.holidayLeftYear(holiday.year) : t.tiles.holidayLeft, value: holiday ? t.hours(holiday.balance) : "—" }
      : { label: t.tiles.docsToFix, value: docProblems, tone: docProblems > 0 ? ("crit" as Tone) : undefined },
  ];

  return (
    <>
      <Topbar eyebrow={t.eyebrow} heading={p.name} />

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginTop: -8 }}>
        <Link
          href="/drivers"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            fontWeight: 600,
            color: "var(--green)",
            textDecoration: "none",
          }}
        >
          <Icon d={ICONS.arrowRight} size={14} style={{ transform: "rotate(180deg)" }} />
          {t.allDrivers}
        </Link>
      </div>

      <Header p={p} app={app} voorman={voorman} canInvite={canEditDrivers} facts={tab === "overview"} role={role} />

      <Tabs tab={tab} onChange={setTab} />

      {adding && (
        <AddDriverRowDialog
          table={adding.table}
          driverId={p.id}
          title={adding.title}
          initial={adding.initial}
          onClose={() => setAdding(null)}
        />
      )}

      {tab === "overview" && (
        <>
          <StatTiles tiles={tiles} />
          <div className="wrap pair" style={GRID}>
            {p.flags.length > 0 && <FlagsCard driverFlags={p.flags} checked={p.checkedFlags} canResolve={canResolveFlags} />}
            {(p.business || p.niwo) && <CompanyCard business={p.business} niwo={p.niwo} />}
            <Card
              title={t.placements.title}
              count={placements.length}
              action={
                mayPlace ? (
                  <AddButton label={tp.actions.add} onClick={() => setPlacing({ mode: "add", driverId: p.id, driverName: p.name })} />
                ) : undefined
              }
            >
              {placementKit.dialogs}
              <PlacementDialog target={placing} onClose={() => setPlacing(null)} />
              {placements.length === 0 && <Nothing>{t.placements.none}</Nothing>}
              {placements.map((x) => (
                <Line
                  key={x.id}
                  menu={placementKit.menu(x)}
                  rowProps={placementKit.rowProps(x)}
                  faded={x.state === "ended"}
                  lead={<PartnerLogo id={x.partnerId} name={x.partner} size={24} />}
                  main={
                    <>
                      {x.partner} <span style={{ color: "var(--muted)", fontWeight: 400 }}>· {x.depot}</span>
                    </>
                  }
                  sub={
                    <>
                      {x.contract} · {range(x.startsOn, x.endsOn)}
                      {x.partnerRef ? ` · ${t.placements.partnerId(x.partnerRef)}` : ""}
                      {x.note && <span style={{ display: "block", color: "var(--muted)" }}>{x.note}</span>}
                    </>
                  }
                  side={
                    <>
                      {x.route && placementKit.cell(x, "route", <Mono>{x.route}</Mono>)}
                      <Chip tone={x.state === "current" ? "ok" : x.state === "starting" ? "info" : "neutral"}>
                        {x.state === "current" ? t.placements.now : x.state === "starting" ? t.placements.starting : t.placements.ended}
                      </Chip>
                    </>
                  }
                />
              ))}
            </Card>
            <Card title={t.overview.vans} action={<AddButton label={t.overview.allVehicles} onClick={() => setTab("vehicles")} />}>
              <PeriodTable
                head={[th.vehicle, th.plate, th.from, th.until]}
                cols="minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)"
                empty={th.noVans}
                rows={vehicles.slice(0, 3).map((v) => ({
                  key: v.id,
                  current: v.current,
                  faded: !!v.endsOn && v.endsOn < today,
                  cells: [v.model ?? v.vehicleClass ?? "—", <Mono key="p">{v.plate}</Mono>, f.date(v.startsOn), until(v.endsOn)],
                }))}
              />
            </Card>
            {p.money?.see.charges && <FinesBanner charges={p.money.charges} onView={() => setTab("fines")} />}
            {canSeePrivate && <PrivateCard driverId={p.id} priv={p.private} />}
          </div>
        </>
      )}

      {tab === "vehicles" && (
        <div className="wrap pair" style={GRID}>
          <Card title={t.vehicles.title} count={vehicles.length + (cardPeriods ?? fuelCards).length} wide>
            {vehicleKit.dialogs}
            {cardKit.dialogs}
            {periodKit.dialogs}
            {pick && (
              <GiveDialog target={giving} driverId={p.id} vans={pick.vans} cards={pick.cards} today={today} onClose={() => setGiving(null)} />
            )}
            <div style={{ display: "grid", gap: 18 }}>
              <PeriodTable
                title={th.vans}
                actions={
                  pick && (
                    <>
                      <AddButton label={tm.giveVan} onClick={() => setGiving({ kind: "van", mode: "give" })} />
                      <AddButton label={tm.van.earlier} onClick={() => setGiving({ kind: "van", mode: "earlier" })} />
                    </>
                  )
                }
                head={[th.vehicle, th.plate, th.from, th.until]}
                cols="minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)"
                empty={th.noVans}
                rows={vehicles.map((v) => ({
                  key: v.id,
                  current: v.current,
                  faded: !v.current && !!v.endsOn && v.endsOn < today,
                  title: [v.depot, v.route && t.vehicles.route(v.route)].filter(Boolean).join(" · ") || undefined,
                  menu: vehicleKit.menu(v),
                  rowProps: vehicleKit.rowProps(v),
                  cells: [
                    v.model ?? v.vehicleClass ?? "—",
                    <Mono key="p">{v.plate}</Mono>,
                    vehicleKit.cell(v, "starts_on", f.date(v.startsOn)),
                    vehicleKit.cell(v, "ends_on", until(v.endsOn)),
                  ],
                }))}
              />
              {cardPeriods ? (
                <PeriodTable
                  title={th.cards}
                  actions={
                    pick && (
                      <>
                        <AddButton label={tm.giveCard} onClick={() => setGiving({ kind: "card", mode: "give" })} />
                        <AddButton label={tm.card.earlier} onClick={() => setGiving({ kind: "card", mode: "earlier" })} />
                      </>
                    )
                  }
                  head={[th.card, th.from, th.until]}
                  cols="minmax(0, 1.6fr) minmax(0, 1fr) minmax(0, 1fr)"
                  empty={th.noCards}
                  rows={cardPeriods.map((c) => ({
                    key: c.id,
                    current: c.current,
                    faded: !!c.endsOn && c.endsOn < today,
                    menu: periodKit.menu(c),
                    rowProps: periodKit.rowProps(c),
                    cells: [c.name, periodKit.cell(c, "starts_on", f.date(c.startsOn)), periodKit.cell(c, "ends_on", until(c.endsOn))],
                  }))}
                />
              ) : (
                <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
                  <SubHead title={th.cards} />
                  {fuelCards.length === 0 && <Nothing>{th.noCards}</Nothing>}
                  {fuelCards.map((c) => (
                    <Line
                      key={c.id}
                      menu={cardKit.menu(c)}
                      rowProps={cardKit.rowProps(c)}
                      faded={c.status === "Returned"}
                      main={cardName(c, t)}
                      sub={[
                        c.plate && t.vehicles.forPlate(c.plate),
                        c.issuedOn && t.vehicles.issued(f.date(c.issuedOn)),
                        c.returnedOn && t.vehicles.returnedLower(f.date(c.returnedOn)),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      side={cardKit.cell(
                        c,
                        "status",
                        <Chip tone={c.status === "Active" ? "ok" : c.status === "Blocked" ? "crit" : "neutral"}>{c.status}</Chip>,
                      )}
                    />
                  ))}
                </div>
              )}
            </div>
          </Card>
          <FillUpsCard fillUps={p.fillUps} total={p.fillUpTotal} />
          <Card
            title={t.items.title}
            count={items.length}
            action={
              mayItems ? (
                <AddButton
                  label={tm.add}
                  onClick={() => setAdding({ table: "driver_items", title: tm.addItem, initial: { quantity: 1, issued_on: today } })}
                />
              ) : undefined
            }
          >
            {itemKit.dialogs}
            {items.length === 0 && <Nothing>{t.items.none}</Nothing>}
            {items.map((i) => (
              <Line
                key={i.id}
                menu={itemKit.menu(i)}
                rowProps={itemKit.rowProps(i)}
                faded={!!i.returnedOn}
                main={itemName(i)}
                sub={
                  [
                    i.issuedOn && t.items.issued(f.date(i.issuedOn)),
                    i.deposit ? t.items.deposit(eur(i.deposit, 2)) : null,
                    i.charged ? t.items.charged(eur(i.charged, 2)) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || undefined
                }
                side={itemKit.cell(
                  i,
                  "returned_on",
                  <Chip tone={i.returnedOn ? "neutral" : "info"}>
                    {i.returnedOn ? t.items.returned(f.date(i.returnedOn)) : t.items.withDriver}
                  </Chip>,
                )}
              />
            ))}
          </Card>
        </div>
      )}

      {tab === "files" && (
        <>
          <div className="wrap pair" style={GRID}>
            <Card
              title={t.docs.title}
              count={docs.length}
              action={mayDocs ? <AddButton label={tm.upload} onClick={() => setUploading(true)} /> : undefined}
            >
              {docKit.dialogs}
              {reading && (
                <ReadDocumentDialog
                  doc={{ id: reading.id, driverId: p.id, driver: p.name, label: reading.type, type: reading.storedType, partner: reading.partner }}
                  onClose={() => setReading(null)}
                />
              )}
              {mayDocs && (
                <UploadDocumentsDialog
                  open={uploading}
                  onClose={() => {
                    setUploading(false);
                    router.refresh();
                  }}
                />
              )}
              {docs.length === 0 && <Nothing>{t.docs.none}</Nothing>}
              {docs.map((d) => (
                <Line
                  key={d.id}
                  menu={docKit.menu(d)}
                  rowProps={docKit.rowProps(d)}
                  main={d.type}
                  sub={d.last4 ? t.docs.numberEndsIn(d.last4) : undefined}
                  side={docKit.cell(d, "expires_on", <Chip tone={DOC_TONE[d.level]}>{d.note}</Chip>)}
                />
              ))}
            </Card>
          </div>
          {slots?.payslips}
        </>
      )}

      {tab === "pay" && (
        <div className="wrap pair" style={GRID}>
          <RatesCard rates={p.rates} />
          {p.money ? (
            <MoneyCards money={p.money} year={year} today={today} onAdd={setAdding} />
          ) : (
            <Card title={t.noMoney.title} wide>
              <Nothing>{t.noMoney.body}</Nothing>
            </Card>
          )}
        </div>
      )}

      {tab === "work" && (
        <>
          {slots?.app}
          <ShiftsTable shifts={p.shifts} total={p.shiftTotal} />
        </>
      )}

      {tab === "fines" &&
        (p.money?.see.charges ? (
          <FinesTab
            charges={p.money.charges}
            onAdd={
              canEdit(user, TABLES.driver_charges)
                ? () =>
                    setAdding({
                      table: "driver_charges",
                      title: tm.addCharge,
                      initial: { kind: "Traffic fine", status: "Open", occurred_on: today, recorded_on: today },
                    })
                : null
            }
          />
        ) : (
          <Card title={t.noMoney.title} wide>
            <Nothing>{t.noMoney.body}</Nothing>
          </Card>
        ))}
    </>
  );
}

function Header({
  p,
  app,
  voorman,
  canInvite,
  facts,
  role,
}: {
  p: Profile;
  app: AppAccessState;
  voorman: VoormanState;
  canInvite: boolean;
  /** Show the details under the name (the Overview tab). */
  facts: boolean;
  role: string;
}) {
  const t = useT("driver");
  const td = useT("drivers");
  const f = useFormat();
  // Deleting a driver is done from the Drivers list; this page would keep showing them.
  const tt = useT("table");
  const arch = useArchive<Profile>({ kind: "drivers", noun: tt.nouns.driver, id: (d) => d.id });
  const mayArchive = canEdit(useShell()?.user, TABLES.drivers);
  const kit = useRowKit<Profile>({
    table: "drivers",
    id: (d) => d.id,
    name: (d) => d.name,
    values: (d) => d.raw,
    noDelete: true,
    actions: (d) =>
      mayArchive
        ? [
            d.archivedAt
              ? { label: tt.archive.restore, icon: RESTORE_ICON, onSelect: () => void arch.restore([d]) }
              : { label: tt.archive.archive, icon: ARCHIVE_ICON, onSelect: () => arch.archive([d]) },
          ]
        : [],
  });
  const idKit = useRowKit<ExternalId>({
    table: "driver_external_ids",
    id: (x) => x.rowId,
    name: (x) => t.header.externalId(x.system),
    values: (x) => x.raw,
  });
  return (
    <section style={{ ...panelGlass, padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
      {kit.dialogs}
      {idKit.dialogs}
      {arch.dialogs}
      <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <span
          aria-hidden="true"
          style={{
            width: 72,
            height: 72,
            borderRadius: 18,
            flex: "none",
            display: "grid",
            placeItems: "center",
            background: "var(--tint)",
            color: "var(--green)",
            font: `700 24px ${F.display}`,
            overflow: "hidden",
          }}
        >
          <DriverPhoto driverId={p.id} file={p.photo}>
            {initials(p.name)}
          </DriverPhoto>
        </span>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ font: `700 22px ${F.display}`, letterSpacing: "-.01em" }}>{p.name}</div>
          <div style={{ fontSize: 14, color: "var(--text2)", marginTop: 2 }}>{role}</div>
          <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
            {kit.cell(
              p,
              "status",
              <Chip tone={STATUS_TONE[p.status]} dot>
                {p.status}
              </Chip>,
            )}
            {p.employment !== "Active" && <Chip tone={p.employment === "Onboarding" ? "info" : "neutral"}>{p.employment}</Chip>}
            {p.archivedAt && (
              <span title={p.archivedReason ?? undefined}>
                <Chip tone="neutral">{tt.archive.chip}</Chip>
              </span>
            )}
            {p.flags.length > 0 && <Chip tone="warn">{td.toCheck(p.flags.length)}</Chip>}
            {voorman && voorman.depots.length > 0 && <Chip tone="info">{t.voorman.chip}</Chip>}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {p.phone && (
            <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="btn2" style={actionBtn}>
              {t.header.call}
            </a>
          )}
          {p.email && (
            <a href={`mailto:${p.email}`} className="btn2" style={actionBtn}>
              {t.header.email}
            </a>
          )}
          <AppAccess driverId={p.id} driverName={p.name} workEmail={p.email} employment={p.employment} app={app} canInvite={canInvite} style={actionBtn} />
          {voorman && (
            <VoormanAccess
              driverId={p.id}
              driverName={p.name}
              employment={p.employment}
              hasApp={Boolean(app)}
              state={voorman}
              canEdit={canInvite}
              style={actionBtn}
            />
          )}
          {kit.menu(p)}
        </div>
      </div>
      {facts && <Facts
        rows={[
          [t.header.phone, kit.cell(p, "phone", p.phone ?? dash)],
          [t.header.workEmail, kit.cell(p, "email", p.email ?? dash)],
          [t.header.licence, kit.cell(p, "licences", p.automaticOnly ? t.header.automaticOnly(p.licences) : p.licences)],
          [t.header.since, kit.cell(p, "started_on", p.startedOn ? f.date(p.startedOn) : dash)],
          ...(p.leftOn
            ? ([[t.header.left, `${f.date(p.leftOn)}${p.leaveReason ? ` · ${p.leaveReason}` : ""}`]] as [string, ReactNode][])
            : []),
          [t.header.languages, kit.cell(p, "languages", p.languages ?? dash)],
          // ISO weekdays (1 = Monday … 7 = Sunday); f.dayShort counts from 0 = Sunday.
          [t.header.available, p.availableDays.length ? p.availableDays.map((d) => f.dayShort(d % 7)).join(" ") : null],
          ...idKit.visible(p.externalIds).map(
            (x) =>
              [
                t.header.externalId(x.system),
                <div key={x.rowId} {...idKit.rowProps(x)}>
                  {idKit.cell(x, "external_id", x.id)}
                </div>,
              ] as [string, ReactNode],
          ),
        ]}
      />}
    </section>
  );
}

const actionBtn = {
  height: 40,
  padding: "0 16px",
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  font: `600 14px ${F.body}`,
  display: "inline-flex",
  alignItems: "center",
  textDecoration: "none",
} as const;

function FlagsCard({ driverFlags, checked, canResolve }: { driverFlags: DriverFlag[]; checked: number; canResolve: boolean }) {
  const t = useT("driver");
  const td = useT("drivers");
  const tc = useT("common");
  const [done, setDone] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const shown = driverFlags.filter((f) => !done.has(f.id));
  if (shown.length === 0) return null;

  const resolve = (id: string) => {
    setBusy(id);
    setError(null);
    startTransition(async () => {
      const res = await resolveFlag(id);
      setBusy(null);
      if (res.ok) setDone((s) => new Set(s).add(id));
      else setError(res.error);
    });
  };

  return (
    <Card title={t.flagsTitle} count={shown.length} tone="warn" wide>
      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: -4 }}>
        {td.flagsIntro}
        {checked > 0 ? ` ${t.alreadyChecked(checked)}` : ""}
      </div>
      {error && (
        <div role="alert" style={{ fontSize: 12, color: "var(--crit)" }}>
          {error}
        </div>
      )}
      {shown.map((f) => (
        <Line
          key={f.id}
          main={<span style={{ fontWeight: 400, color: "var(--text2)", lineHeight: 1.4 }}>{f.message}</span>}
          sub={f.source}
          lead={<Chip tone={FLAG_TONE[f.kind]}>{td.flagKinds[f.kind] ?? f.kind}</Chip>}
          side={
            canResolve && (
              <button
                type="button"
                className="btn2"
                disabled={busy === f.id}
                onClick={() => resolve(f.id)}
                style={{ ...actionBtn, height: 32, fontSize: 13, padding: "0 12px", cursor: "pointer" }}
              >
                {busy === f.id ? tc.saving : td.markChecked}
              </button>
            )
          }
        />
      ))}
    </Card>
  );
}

function MoneyCards({ money, year, today, onAdd }: { money: Money; year: number; today: string; onAdd: (a: Adding) => void }) {
  const tm = useT("driver").manage;
  const user = useShell()?.user;
  const mayContracts = canEdit(user, TABLES.driver_contracts);
  const t = useT("driver");
  const f = useFormat();
  const range = makeRange(t, f);
  const contractKit = useRowKit<Money["contracts"][number]>({
    table: "driver_contracts",
    id: (c) => c.id,
    name: (c) => `${c.number}`,
    values: (c) => c.raw,
  });
  const housingKit = useRowKit<Money["housing"][number]>({
    table: "driver_housing",
    id: (h) => h.id,
    name: (h) => h.location,
    values: (h) => h.raw,
  });
  const contracts = contractKit.visible(money.contracts);
  const housing = housingKit.visible(money.housing);
  const years = [...new Set(money.leave.map((l) => l.year))];
  const leaveYear = years.includes(year) ? year : years[0];
  return (
    <>
      {money.see.contracts && (
        <>
          <Card
            title={t.contracts.title}
            count={contracts.length}
            action={
              mayContracts ? (
                <AddButton
                  label={tm.add}
                  onClick={() =>
                    onAdd({
                      table: "driver_contracts",
                      title: tm.addContract,
                      initial: { employer: "Team Cargo", contract_type: "Fixed-term", starts_on: today },
                    })
                  }
                />
              ) : undefined
            }
          >
            {contractKit.dialogs}
            {contracts.length === 0 && <Nothing>{t.contracts.none}</Nothing>}
            {contracts.map((c) => (
              <Line
                key={c.id}
                menu={contractKit.menu(c)}
                rowProps={contractKit.rowProps(c)}
                faded={!c.current}
                main={t.contracts.contract(c.number, c.type)}
                sub={[c.employer, range(c.startsOn, c.endsOn), c.hoursPerWeek !== null && t.contracts.hoursPerWeek(c.hoursPerWeek)]
                  .filter(Boolean)
                  .join(" · ")}
                side={c.current ? <Chip tone="ok">{t.contracts.current}</Chip> : undefined}
              />
            ))}
          </Card>

          <Card
            title={t.housing.title}
            count={housing.length}
            action={
              mayContracts ? (
                <AddButton
                  label={tm.add}
                  onClick={() => onAdd({ table: "driver_housing", title: tm.addHousing, initial: { starts_on: today } })}
                />
              ) : undefined
            }
          >
            {housingKit.dialogs}
            {housing.length === 0 && <Nothing>{t.housing.none}</Nothing>}
            {housing.map((h) => (
              <Line
                key={h.id}
                menu={housingKit.menu(h)}
                rowProps={housingKit.rowProps(h)}
                main={housingKit.cell(h, "location", h.location)}
                sub={range(h.startsOn, h.endsOn)}
                side={
                  h.weeklyCost !== null
                    ? housingKit.cell(
                        h,
                        "weekly_cost",
                        <span style={{ fontWeight: 600 }}>{t.housing.perWeek(eur(h.weeklyCost, 2))}</span>,
                        "right",
                      )
                    : undefined
                }
              />
            ))}
          </Card>
        </>
      )}

      {money.see.leave && (
        <Card title={leaveYear ? t.leave.titleYear(leaveYear) : t.leave.title}>
          {money.leave.length === 0 && <Nothing>{t.leave.none}</Nothing>}
          {money.leave
            .filter((l) => l.year === leaveYear)
            .map((l) => (
              <Line
                key={`${l.year}-${l.kind}`}
                main={l.kind === "ATV" ? t.leave.atv : l.kind}
                sub={t.leave.detail({
                  entitled: t.hours(l.entitled),
                  carried: l.carried ? t.hours(l.carried) : null,
                  adjusted: l.adjustment ? { sign: l.adjustment > 0 ? "+" : "−", hours: t.hours(Math.abs(l.adjustment)) } : null,
                  taken: t.hours(l.taken),
                })}
                side={
                  <span style={{ font: `700 15px ${F.display}`, color: l.balance < 0 ? "var(--crit)" : "var(--text)" }}>
                    {t.leave.left(t.hours(l.balance))}
                  </span>
                }
              />
            ))}
          {years.length > 1 && <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.leave.otherYears}</div>}
        </Card>
      )}
    </>
  );
}

function PrivateCard({ driverId, priv }: { driverId: string; priv: Profile["private"] }) {
  const td = useT("driver");
  const t = td.private;
  const f = useFormat();
  const range = makeRange(td, f);
  const me = useShell()?.user;
  const canEditIban = !!me && may(me, "private", 2);
  const [ibanOpen, setIbanOpen] = useState(false);
  const linkBtn = { border: 0, padding: 0, background: "transparent", color: "var(--green)", font: `600 12px ${F.body}`, cursor: "pointer" } as const;
  const ibanCell = priv?.ibanLast4 ? (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <Reveal key={`iban-${priv.ibanLast4}`} driverId={driverId} field="iban" last4={priv.ibanLast4} />
      {canEditIban && (
        <button type="button" onClick={() => setIbanOpen(true)} style={linkBtn}>
          {t.changeIban}
        </button>
      )}
    </span>
  ) : canEditIban ? (
    <button type="button" onClick={() => setIbanOpen(true)} style={linkBtn}>
      {t.addIban}
    </button>
  ) : null;
  return (
    <Card title={t.title} wide>
      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: -4 }}>{t.intro}</div>
      {ibanOpen && <IbanDialog driverId={driverId} onClose={() => setIbanOpen(false)} />}
      {!priv ? (
        <>
          <Nothing>{t.none}</Nothing>
          {canEditIban && (
            <div>
              <button type="button" onClick={() => setIbanOpen(true)} style={{ ...linkBtn, fontSize: 13 }}>
                {t.addIban}
              </button>
            </div>
          )}
        </>
      ) : (
        <Facts
          rows={[
            [t.dateOfBirth, priv.dateOfBirth ? f.date(priv.dateOfBirth) : null],
            [t.nationality, priv.nationality ? (priv.euCitizen === false ? t.outsideEu(priv.nationality) : priv.nationality) : null],
            [t.address, priv.address],
            [t.privateEmail, priv.privateEmail],
            ["BSN", priv.bsnLast4 ? <Reveal key="bsn" driverId={driverId} field="bsn" last4={priv.bsnLast4} /> : null],
            ["IBAN", ibanCell],
            [priv.idType ?? t.id, priv.idLast4 ? <Reveal key="id" driverId={driverId} field="id_number" last4={priv.idLast4} /> : null],
            [t.idValidUntil, priv.idExpiresOn ? f.date(priv.idExpiresOn) : null],
            [
              t.workPermit,
              priv.workPermit
                ? priv.workPermitUntil
                  ? t.workPermitUntil(priv.workPermit, f.date(priv.workPermitUntil))
                  : priv.workPermit
                : null,
            ],
            [t.rni, priv.rni ? range(priv.rni.from, priv.rni.until) : null],
            [t.emergency, priv.emergency],
          ]}
        />
      )}
    </Card>
  );
}

/** "•••• 1234" with a Show button that fetches the full value (and logs the view). Hides again after a minute. */
function Reveal({ driverId, field, last4 }: { driverId: string; field: PrivateField; last4: string | null }) {
  const t = useT("driver").private;
  const tc = useT("common");
  const [value, setValue] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  if (!last4) return null;

  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    setValue(null);
  };
  const show = () => {
    setError(null);
    startTransition(async () => {
      const res = await revealPrivateField(driverId, field);
      if (!res.ok) return setError(res.error);
      setValue(res.value);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setValue(null), 60_000);
    });
  };

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <span style={{ font: `500 13px ${F.mono}` }}>{value ?? `•••• ${last4}`}</span>
      <button
        type="button"
        onClick={value ? hide : show}
        disabled={pending}
        style={{ border: 0, padding: 0, background: "transparent", color: "var(--green)", font: `600 12px ${F.body}`, cursor: "pointer" }}
      >
        {pending ? tc.loadingDots : value ? t.hide : t.show}
      </button>
      {error && <span style={{ fontSize: 12, fontWeight: 400, color: "var(--crit)" }}>{error}</span>}
    </span>
  );
}

function ShiftsTable({ shifts, total }: { shifts: Shift[]; total: number }) {
  const t = useT("driver");
  const ts = t.shifts;
  const f = useFormat();
  const [source, setSource] = useState("all");
  const sources = [...new Set(shifts.map((s) => s.source))].sort();
  const rows = source === "all" ? shifts : shifts.filter((s) => s.source === source);
  const { rows: pageRows, bar } = usePagination(rows, { storageKey: "driver-shifts", resetKey: source });
  const shownHours = rows.reduce((t, s) => t + (s.hours ?? 0), 0);
  const kit = useRowKit<Shift>({
    table: "shifts",
    id: (s) => s.id,
    name: (s) => `${f.date(s.date)}${s.route ? ` · ${s.route}` : ""}`,
    values: (s) => s.raw,
  });

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, font: `600 17px ${F.display}` }}>
          {ts.title}{" "}
          <span style={{ fontSize: 13, fontWeight: 500, color: "var(--muted)" }}>
            {total > shifts.length ? ts.latest(shifts.length, total) : ""}
            {rows.length > 0 ? `${total > shifts.length ? " · " : ""}${t.hours(shownHours)}` : ""}
          </span>
        </h2>
        {sources.length > 1 && (
          <Select
            variant="pill"
            label={ts.source}
            height={40}
            value={source}
            onChange={setSource}
            options={[{ value: "all", label: ts.allSources }, ...sources.map((s) => ({ value: s, label: s }))]}
          />
        )}
      </div>
      <DataTable
        minWidth={840}
        kit={kit}
        rows={pageRows}
        all={rows}
        rowKey={(s) => s.id}
        empty={{ icon: ICONS.hours, title: ts.emptyTitle, text: ts.emptyText }}
        columns={[
          { label: ts.cols.date, field: "work_date", render: (s) => f.date(s.date), nowrap: true },
          {
            label: ts.cols.partnerDepot,
            muted: true,
            render: (s) =>
              s.partner || s.depot ? [s.partner, s.depot].filter(Boolean).join(" · ") : <span style={{ color: "var(--muted)" }}>—</span>,
          },
          { label: ts.cols.route, field: "route", render: (s) => (s.route ? <Mono>{s.route}</Mono> : "—") },
          { label: ts.cols.time, muted: true, nowrap: true, render: (s) => (s.start && s.end ? `${s.start}–${s.end}` : "—") },
          {
            label: ts.cols.break,
            field: "break_minutes",
            align: "right",
            muted: true,
            render: (s) => (s.breakMinutes ? ts.breakMinutes(s.breakMinutes) : "—"),
          },
          { label: ts.cols.hours, field: "hours", align: "right", render: (s) => (s.hours === null ? "—" : num(s.hours, 2, 2)) },
          { label: ts.cols.source, muted: true, render: (s) => s.source },
          { label: ts.cols.approved, render: (s) => (s.approved ? <Chip tone="ok">{ts.approved}</Chip> : <Chip>{ts.notYet}</Chip>) },
        ]}
        footer={<Pagination {...bar} noun={ts.noun} />}
      />
    </>
  );
}
