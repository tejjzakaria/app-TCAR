"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRef, useState, useTransition, type MouseEvent, type ReactNode } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { Chip, DataTable, Mono, StatTiles, panelGlass, type Tone } from "@/components/ListKit";
import { Pagination, usePagination } from "@/components/Pagination";
import { PartnerLogo } from "@/components/PartnerLogo";
import { Select } from "@/components/Select";
import { useRowKit } from "@/components/table/useRowKit";
import { Topbar } from "@/components/Topbar";
import { eur, fmtDate, initials } from "@/lib/dates";
import { F } from "@/lib/fonts";
import type { FieldValue } from "@/lib/tables/types";
import { resolveFlag, revealPrivateField, type PrivateField } from "../actions";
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
  amount: number;
  paid: number;
  /** Still to deduct; 0 when settled or waived. */
  open: number;
  status: string;
  description: string | null;
  location: string | null;
  plate: string | null;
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
  phone: string | null;
  email: string | null;
  status: Status;
  employment: string;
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
    partnerId: string | null;
    partner: string;
    depot: string;
    route: string | null;
    partnerRef: string | null;
    contract: string;
    startsOn: string;
    endsOn: string | null;
    state: "starting" | "current" | "ended";
    raw: Record<string, FieldValue>;
  }[];
  docs: { id: string; type: string; note: string; level: DocLevel; last4: string | null; raw: Record<string, FieldValue> }[];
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
export type ProfileData = { profile: Profile; canSeePrivate: boolean; canResolveFlags: boolean; today: string };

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
const CHARGE_TONE: Record<string, Tone> = { Open: "warn", Deducting: "info", Settled: "ok", Waived: "neutral", Disputed: "crit" };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const hrs = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 1 })} h`;
const range = (from: string | null, to: string | null) =>
  from ? `${fmtDate(from)} – ${to ? fmtDate(to) : "now"}` : to ? `until ${fmtDate(to)}` : "Dates not on file";

/** A card on the profile with a small monospace heading. */
function Card({
  title,
  count,
  children,
  tone,
  wide,
}: {
  title: string;
  count?: number;
  children: ReactNode;
  tone?: "warn";
  wide?: boolean;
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
      <h2
        style={{ margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: tone === "warn" ? "var(--warn)" : "var(--faint)" }}
      >
        {title.toUpperCase()}
        {count !== undefined && count > 0 ? ` · ${count}` : ""}
      </h2>
      {children}
    </section>
  );
}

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
        gap: 10,
        fontSize: 13,
        padding: "8px 10px",
        borderRadius: 10,
        background: "var(--head)",
        opacity: faded ? 0.7 : 1,
      }}
    >
      {lead}
      <div style={{ flex: 1, minWidth: 0 }}>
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
      {rows.map(([dt, dd]) => (
        <div key={dt} style={{ minWidth: 0 }}>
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
type Item = Profile["items"][number];
type ExternalId = Profile["externalIds"][number];
type Money = NonNullable<Profile["money"]>;

const cardName = (c: FuelCardRow) => `${c.provider ?? "Fuel card"}${c.last4 ? ` ···· ${c.last4}` : ""}`;
const itemName = (i: Item) => `${i.quantity > 1 ? `${i.quantity} × ` : ""}${i.item}${i.size ? ` · ${i.size}` : ""}`;
const dash = <span style={{ color: "var(--muted)", fontWeight: 400 }}>—</span>;

export function ProfileView({ profile: p, canSeePrivate, canResolveFlags, today }: ProfileData) {
  const placementKit = useRowKit<Placement>({
    table: "placements",
    id: (x) => x.id,
    name: (x) => `${x.partner} · ${x.depot}`,
    values: (x) => x.raw,
  });
  const docKit = useRowKit<Doc>({ table: "driver_documents", id: (d) => d.id, name: (d) => d.type, values: (d) => d.raw });
  const vehicleKit = useRowKit<VehicleRow>({
    table: "vehicle_assignments",
    id: (v) => v.id,
    name: (v) => v.plate,
    values: (v) => v.raw,
  });
  const cardKit = useRowKit<FuelCardRow>({ table: "fuel_cards", id: (c) => c.id, name: cardName, values: (c) => c.raw });
  const itemKit = useRowKit<Item>({ table: "driver_items", id: (i) => i.id, name: itemName, values: (i) => i.raw });
  const placements = placementKit.visible(p.placements);
  const docs = docKit.visible(p.docs);
  const vehicles = vehicleKit.visible(p.vehicles);
  const fuelCards = cardKit.visible(p.fuelCards);
  const items = itemKit.visible(p.items);

  const year = +today.slice(0, 4);
  const currentPartners = p.placements.filter((x) => x.state !== "ended");
  const docProblems = p.docs.filter((d) => d.level !== "ok").length;
  const openCharges = p.money?.charges.reduce((t, c) => t + c.open, 0) ?? 0;
  const holiday = p.money?.leave.find((l) => l.kind === "Holiday" && l.year === year) ?? p.money?.leave.find((l) => l.kind === "Holiday");

  const tiles = [
    { label: "Hours, last 4 weeks", value: hrs(p.recentHours) },
    { label: "Shifts on file", value: p.shiftTotal },
    p.money?.see.charges
      ? { label: "Fines and damage open", value: eur(openCharges), tone: openCharges > 0 ? ("warn" as Tone) : undefined }
      : { label: "Partners now", value: currentPartners.length },
    p.money?.see.leave
      ? { label: holiday ? `Holiday left, ${holiday.year}` : "Holiday left", value: holiday ? hrs(holiday.balance) : "—" }
      : { label: "Documents to fix", value: docProblems, tone: docProblems > 0 ? ("crit" as Tone) : undefined },
  ];

  return (
    <>
      <Topbar eyebrow="PEOPLE · DRIVERS" heading={p.name} />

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
          All drivers
        </Link>
      </div>

      <Header p={p} />

      <StatTiles tiles={tiles} />

      <div className="wrap" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 16, alignItems: "start" }}>
        {p.flags.length > 0 && <FlagsCard driverFlags={p.flags} checked={p.checkedFlags} canResolve={canResolveFlags} />}

        <Card title="Partners and placements" count={placements.length}>
          {placementKit.dialogs}
          {placements.length === 0 && <Nothing>Not placed with a partner yet.</Nothing>}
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
                  {x.partnerRef ? ` · Partner ID ${x.partnerRef}` : ""}
                </>
              }
              side={
                <>
                  {x.route && placementKit.cell(x, "route", <Mono>{x.route}</Mono>)}
                  <Chip tone={x.state === "current" ? "ok" : x.state === "starting" ? "info" : "neutral"}>
                    {x.state === "current" ? "Now" : x.state === "starting" ? "Starting" : "Ended"}
                  </Chip>
                </>
              }
            />
          ))}
        </Card>

        <Card title="Documents" count={docs.length}>
          {docKit.dialogs}
          {docs.length === 0 && <Nothing>No documents on file.</Nothing>}
          {docs.map((d) => (
            <Line
              key={d.id}
              menu={docKit.menu(d)}
              rowProps={docKit.rowProps(d)}
              main={d.type}
              sub={d.last4 ? `Number ends in ${d.last4}` : undefined}
              side={docKit.cell(d, "expires_on", <Chip tone={DOC_TONE[d.level]}>{d.note}</Chip>)}
            />
          ))}
        </Card>

        <Card title="Vehicle and fuel cards" count={vehicles.length + fuelCards.length}>
          {vehicleKit.dialogs}
          {cardKit.dialogs}
          {vehicles.length === 0 && fuelCards.length === 0 && <Nothing>No vehicle or fuel card on file.</Nothing>}
          {vehicles.map((v) => (
            <Line
              key={v.id}
              menu={vehicleKit.menu(v)}
              rowProps={vehicleKit.rowProps(v)}
              faded={!v.current}
              main={
                <>
                  <Mono>{v.plate}</Mono> {v.model ?? v.vehicleClass ?? ""}
                </>
              }
              sub={[range(v.startsOn, v.endsOn), v.depot, v.route && `route ${v.route}`].filter(Boolean).join(" · ")}
              side={<Chip tone={v.current ? "ok" : "neutral"}>{v.current ? "Driving now" : "Before"}</Chip>}
            />
          ))}
          {fuelCards.map((c) => (
            <Line
              key={c.id}
              menu={cardKit.menu(c)}
              rowProps={cardKit.rowProps(c)}
              faded={c.status === "Returned"}
              main={cardName(c)}
              sub={[
                c.plate && `For ${c.plate}`,
                c.issuedOn && `Issued ${fmtDate(c.issuedOn)}`,
                c.returnedOn && `returned ${fmtDate(c.returnedOn)}`,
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
        </Card>

        <Card title="Uniform and equipment" count={items.length}>
          {itemKit.dialogs}
          {items.length === 0 && <Nothing>Nothing handed out on file.</Nothing>}
          {items.map((i) => (
            <Line
              key={i.id}
              menu={itemKit.menu(i)}
              rowProps={itemKit.rowProps(i)}
              faded={!!i.returnedOn}
              main={itemName(i)}
              sub={
                [
                  i.issuedOn && `Issued ${fmtDate(i.issuedOn)}`,
                  i.deposit ? `deposit ${eur(i.deposit, 2)}` : null,
                  i.charged ? `charged ${eur(i.charged, 2)}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || undefined
              }
              side={itemKit.cell(
                i,
                "returned_on",
                <Chip tone={i.returnedOn ? "neutral" : "info"}>{i.returnedOn ? `Returned ${fmtDate(i.returnedOn)}` : "With driver"}</Chip>,
              )}
            />
          ))}
        </Card>

        {p.money ? (
          <MoneyCards money={p.money} year={year} />
        ) : (
          <Card title="Contracts, pay and private details" wide>
            <Nothing>You are not allowed to see contracts, housing, fines and damage or leave.</Nothing>
          </Card>
        )}

        {canSeePrivate && <PrivateCard driverId={p.id} priv={p.private} />}
      </div>

      <ShiftsTable shifts={p.shifts} total={p.shiftTotal} />
    </>
  );
}

function Header({ p }: { p: Profile }) {
  // Deleting a driver is done from the Drivers list; this page would keep showing them.
  const kit = useRowKit<Profile>({ table: "drivers", id: (d) => d.id, name: (d) => d.name, values: (d) => d.raw, noDelete: true });
  const idKit = useRowKit<ExternalId>({
    table: "driver_external_ids",
    id: (x) => x.rowId,
    name: (x) => `${x.system} ID`,
    values: (x) => x.raw,
  });
  return (
    <section style={{ ...panelGlass, padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
      {kit.dialogs}
      {idKit.dialogs}
      <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <span
          aria-hidden="true"
          style={{
            width: 56,
            height: 56,
            borderRadius: "50%",
            flex: "none",
            display: "grid",
            placeItems: "center",
            background: "var(--tint)",
            color: "var(--green)",
            font: `700 18px ${F.display}`,
          }}
        >
          {initials(p.name)}
        </span>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ font: `700 20px ${F.display}`, letterSpacing: "-.01em" }}>{p.name}</div>
          <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
            {kit.cell(
              p,
              "status",
              <Chip tone={STATUS_TONE[p.status]} dot>
                {p.status}
              </Chip>,
            )}
            {p.employment !== "Active" && <Chip tone={p.employment === "Onboarding" ? "info" : "neutral"}>{p.employment}</Chip>}
            {p.flags.length > 0 && <Chip tone="warn">{p.flags.length} to check</Chip>}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {p.phone && (
            <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="btn2" style={actionBtn}>
              Call
            </a>
          )}
          {p.email && (
            <a href={`mailto:${p.email}`} className="btn2" style={actionBtn}>
              Email
            </a>
          )}
          {kit.menu(p)}
        </div>
      </div>
      <Facts
        rows={[
          ["Phone", kit.cell(p, "phone", p.phone ?? dash)],
          ["Work email", kit.cell(p, "email", p.email ?? dash)],
          ["Licence", kit.cell(p, "licences", p.licences + (p.automaticOnly ? " (automatic only)" : ""))],
          ["With us since", kit.cell(p, "started_on", p.startedOn ? fmtDate(p.startedOn) : dash)],
          ...(p.leftOn ? ([["Left", `${fmtDate(p.leftOn)}${p.leaveReason ? ` · ${p.leaveReason}` : ""}`]] as [string, ReactNode][]) : []),
          ["Languages", kit.cell(p, "languages", p.languages ?? dash)],
          ["Available", p.availableDays.length ? p.availableDays.map((d) => DAYS[d - 1]).join(" ") : null],
          ...idKit.visible(p.externalIds).map(
            (x) =>
              [
                `${x.system} ID`,
                <div key={x.rowId} {...idKit.rowProps(x)}>
                  {idKit.cell(x, "external_id", x.id)}
                </div>,
              ] as [string, ReactNode],
          ),
        ]}
      />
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
    <Card title="To check" count={shown.length} tone="warn" wide>
      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: -4 }}>
        From the spreadsheet import: links and facts it was not sure about.{checked > 0 ? ` ${checked} already checked.` : ""}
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
          lead={<Chip tone={FLAG_TONE[f.kind]}>{f.kind}</Chip>}
          side={
            canResolve && (
              <button
                type="button"
                className="btn2"
                disabled={busy === f.id}
                onClick={() => resolve(f.id)}
                style={{ ...actionBtn, height: 32, fontSize: 13, padding: "0 12px", cursor: "pointer" }}
              >
                {busy === f.id ? "Saving…" : "Mark as checked"}
              </button>
            )
          }
        />
      ))}
    </Card>
  );
}

function MoneyCards({ money, year }: { money: Money; year: number }) {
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
  const chargeKit = useRowKit<Charge>({
    table: "driver_charges",
    id: (c) => c.id,
    name: (c) => `${c.kind} ${eur(c.amount, 2)}`,
    values: (c) => c.raw,
  });
  const contracts = contractKit.visible(money.contracts);
  const housing = housingKit.visible(money.housing);
  const charges = chargeKit.visible(money.charges);
  const openTotal = charges.reduce((t, c) => t + c.open, 0);
  const years = [...new Set(money.leave.map((l) => l.year))];
  const leaveYear = years.includes(year) ? year : years[0];
  return (
    <>
      {money.see.contracts && (
        <>
          <Card title="Contracts" count={contracts.length}>
            {contractKit.dialogs}
            {contracts.length === 0 && <Nothing>No contracts on file.</Nothing>}
            {contracts.map((c) => (
              <Line
                key={c.id}
                menu={contractKit.menu(c)}
                rowProps={contractKit.rowProps(c)}
                faded={!c.current}
                main={`Contract ${c.number} · ${c.type}`}
                sub={[c.employer, range(c.startsOn, c.endsOn), c.hoursPerWeek !== null && `${c.hoursPerWeek} h a week`]
                  .filter(Boolean)
                  .join(" · ")}
                side={c.current ? <Chip tone="ok">Current</Chip> : undefined}
              />
            ))}
          </Card>

          <Card title="Housing" count={housing.length}>
            {housingKit.dialogs}
            {housing.length === 0 && <Nothing>No housing through Team Cargo.</Nothing>}
            {housing.map((h) => (
              <Line
                key={h.id}
                menu={housingKit.menu(h)}
                rowProps={housingKit.rowProps(h)}
                main={housingKit.cell(h, "location", h.location)}
                sub={range(h.startsOn, h.endsOn)}
                side={
                  h.weeklyCost !== null
                    ? housingKit.cell(h, "weekly_cost", <span style={{ fontWeight: 600 }}>{eur(h.weeklyCost, 2)} / week</span>, "right")
                    : undefined
                }
              />
            ))}
          </Card>
        </>
      )}

      {money.see.charges && (
        <Card title="Fines and damage" count={charges.length}>
          {chargeKit.dialogs}
          {charges.length === 0 ? (
            <Nothing>No fines or damage on file.</Nothing>
          ) : (
            <div style={{ fontSize: 13, color: "var(--muted)" }}>
              {openTotal > 0 ? (
                <>
                  <b style={{ color: "var(--warn)" }}>{eur(openTotal, 2)}</b> still to deduct
                </>
              ) : (
                "Nothing left to deduct"
              )}{" "}
              ·{" "}
              <Link href="/deductions" style={{ color: "var(--green)", fontWeight: 600, textDecoration: "none" }}>
                All deductions
              </Link>
            </div>
          )}
          {charges.slice(0, 8).map((c) => (
            <Line
              key={c.id}
              menu={chargeKit.menu(c)}
              rowProps={chargeKit.rowProps(c)}
              faded={c.open === 0}
              main={`${c.kind} · ${eur(c.amount, 2)}`}
              sub={[c.occurredOn && fmtDate(c.occurredOn), c.description, c.location, c.plate].filter(Boolean).join(" · ") || undefined}
              side={
                <>
                  {c.open > 0 && c.paid > 0 && <span style={{ fontSize: 12, color: "var(--muted)" }}>{eur(c.open, 2)} open</span>}
                  {chargeKit.cell(c, "status", <Chip tone={CHARGE_TONE[c.status] ?? "neutral"}>{c.status}</Chip>)}
                </>
              }
            />
          ))}
          {charges.length > 8 && <div style={{ fontSize: 12, color: "var(--muted)" }}>+{charges.length - 8} older</div>}
        </Card>
      )}

      {money.see.leave && (
        <Card title={leaveYear ? `Leave ${leaveYear}` : "Leave"}>
          {money.leave.length === 0 && <Nothing>No leave balance on file.</Nothing>}
          {money.leave
            .filter((l) => l.year === leaveYear)
            .map((l) => (
              <Line
                key={`${l.year}-${l.kind}`}
                main={l.kind === "ATV" ? "ATV (shorter working week)" : "Holiday"}
                sub={`${hrs(l.entitled)} entitled${l.carried ? ` + ${hrs(l.carried)} carried over` : ""}${l.adjustment ? ` ${l.adjustment > 0 ? "+" : "−"} ${hrs(Math.abs(l.adjustment))} adjusted` : ""} · ${hrs(l.taken)} taken`}
                side={
                  <span style={{ font: `700 15px ${F.display}`, color: l.balance < 0 ? "var(--crit)" : "var(--text)" }}>
                    {hrs(l.balance)} left
                  </span>
                }
              />
            ))}
          {years.length > 1 && <div style={{ fontSize: 12, color: "var(--muted)" }}>Other years on the Leave page.</div>}
        </Card>
      )}
    </>
  );
}

function PrivateCard({ driverId, priv }: { driverId: string; priv: Profile["private"] }) {
  return (
    <Card title="Private details" wide>
      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: -4 }}>
        Only people allowed to see private details see this. Showing a full number is written to the activity log.
      </div>
      {!priv ? (
        <Nothing>No private details on file.</Nothing>
      ) : (
        <Facts
          rows={[
            ["Date of birth", priv.dateOfBirth ? fmtDate(priv.dateOfBirth) : null],
            ["Nationality", priv.nationality ? `${priv.nationality}${priv.euCitizen === false ? " (outside the EU)" : ""}` : null],
            ["Address", priv.address],
            ["Private email", priv.privateEmail],
            ["BSN", priv.bsnLast4 ? <Reveal key="bsn" driverId={driverId} field="bsn" last4={priv.bsnLast4} /> : null],
            ["IBAN", priv.ibanLast4 ? <Reveal key="iban" driverId={driverId} field="iban" last4={priv.ibanLast4} /> : null],
            [priv.idType ?? "ID", priv.idLast4 ? <Reveal key="id" driverId={driverId} field="id_number" last4={priv.idLast4} /> : null],
            ["ID valid until", priv.idExpiresOn ? fmtDate(priv.idExpiresOn) : null],
            [
              "Work permit",
              priv.workPermit ? `${priv.workPermit}${priv.workPermitUntil ? ` until ${fmtDate(priv.workPermitUntil)}` : ""}` : null,
            ],
            ["RNI registration", priv.rni ? range(priv.rni.from, priv.rni.until) : null],
            ["Emergency contact", priv.emergency],
          ]}
        />
      )}
    </Card>
  );
}

/** "•••• 1234" with a Show button that fetches the full value (and logs the view). Hides again after a minute. */
function Reveal({ driverId, field, last4 }: { driverId: string; field: PrivateField; last4: string | null }) {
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
        {pending ? "Loading…" : value ? "Hide" : "Show"}
      </button>
      {error && <span style={{ fontSize: 12, fontWeight: 400, color: "var(--crit)" }}>{error}</span>}
    </span>
  );
}

function ShiftsTable({ shifts, total }: { shifts: Shift[]; total: number }) {
  const [source, setSource] = useState("all");
  const sources = [...new Set(shifts.map((s) => s.source))].sort();
  const rows = source === "all" ? shifts : shifts.filter((s) => s.source === source);
  const { rows: pageRows, bar } = usePagination(rows, { storageKey: "driver-shifts", resetKey: source });
  const shownHours = rows.reduce((t, s) => t + (s.hours ?? 0), 0);
  const kit = useRowKit<Shift>({
    table: "shifts",
    id: (s) => s.id,
    name: (s) => `${fmtDate(s.date)}${s.route ? ` · ${s.route}` : ""}`,
    values: (s) => s.raw,
  });

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, font: `600 17px ${F.display}` }}>
          Recent shifts{" "}
          <span style={{ fontSize: 13, fontWeight: 500, color: "var(--muted)" }}>
            {total > shifts.length ? `latest ${shifts.length} of ${total.toLocaleString("en-US")}` : ""}
            {rows.length > 0 ? `${total > shifts.length ? " · " : ""}${hrs(shownHours)}` : ""}
          </span>
        </h2>
        {sources.length > 1 && (
          <Select
            variant="pill"
            label="Source"
            height={40}
            value={source}
            onChange={setSource}
            options={[{ value: "all", label: "All sources" }, ...sources.map((s) => ({ value: s, label: s }))]}
          />
        )}
      </div>
      <DataTable
        minWidth={840}
        kit={kit}
        rows={pageRows}
        rowKey={(s) => s.id}
        empty={{ icon: ICONS.hours, title: "No shifts on file", text: "Shifts from Shiftbase, Kenjo and partners show up here." }}
        columns={[
          { label: "Date", field: "work_date", render: (s) => fmtDate(s.date), nowrap: true },
          {
            label: "Partner · depot",
            muted: true,
            render: (s) =>
              s.partner || s.depot ? [s.partner, s.depot].filter(Boolean).join(" · ") : <span style={{ color: "var(--muted)" }}>—</span>,
          },
          { label: "Route", field: "route", render: (s) => (s.route ? <Mono>{s.route}</Mono> : "—") },
          { label: "Time", muted: true, nowrap: true, render: (s) => (s.start && s.end ? `${s.start}–${s.end}` : "—") },
          {
            label: "Break",
            field: "break_minutes",
            align: "right",
            muted: true,
            render: (s) => (s.breakMinutes ? `${s.breakMinutes} min` : "—"),
          },
          { label: "Hours", field: "hours", align: "right", render: (s) => (s.hours === null ? "—" : s.hours.toFixed(2)) },
          { label: "Source", muted: true, render: (s) => s.source },
          { label: "Approved", render: (s) => (s.approved ? <Chip tone="ok">Approved</Chip> : <Chip>Not yet</Chip>) },
        ]}
        footer={<Pagination {...bar} noun="shifts" />}
      />
    </>
  );
}
