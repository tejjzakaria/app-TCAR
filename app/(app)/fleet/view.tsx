"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { EmptyAction } from "@/components/EmptyState";
import { ICONS, Icon } from "@/components/Icon";
import {
  Chip,
  ClearButton,
  DataTable,
  DriverLink,
  Mono,
  StatTiles,
  Tabs,
  Toolbar,
  dateCell,
  type Column,
  type Tone,
} from "@/components/ListKit";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { useRowKit } from "@/components/table/useRowKit";
import { Topbar } from "@/components/Topbar";
import { eur } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { matches } from "@/lib/search";
import { useShell } from "@/lib/shell-store";
import { TABLES } from "@/lib/tables/registry";
import { toast } from "@/lib/toast";
import { canEdit, type FieldValue } from "@/lib/tables/types";
import { AssignCardDialog } from "./AssignCardDialog";
import { VanChecksTable, type Focus as CheckFocus, type VanCheck } from "./van-checks";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

/** Where a deadline stands: past, within 30 days, later, or no date. */
export type DateState = "expired" | "soon" | "ok" | "none";
export type Vehicle = {
  id: string;
  plate: string;
  model: string | null;
  vehicleClass: string | null;
  buildYear: number | null;
  apk: string | null;
  apkState: DateState;
  rvv: string | null;
  rvvState: DateState;
  ownership: string | null;
  provider: string | null;
  rentPerMonth: number | null;
  rentUntil: string | null;
  insurer: string | null;
  status: string;
  notes: string | null;
  /** Who drives it now. */
  drivers: { id: string; name: string }[];
  depot: string | null;
  route: string | null;
  /** Stored values, for editing. */
  raw: Record<string, FieldValue>;
};
export type Assignment = {
  id: string;
  plate: string;
  driverId: string | null;
  driver: string | null;
  depot: string | null;
  route: string | null;
  startsOn: string;
  endsOn: string | null;
  current: boolean;
  raw: Record<string, FieldValue>;
};
export type FuelCard = {
  id: string;
  provider: string | null;
  last4: string | null;
  driverId: string | null;
  driver: string | null;
  plate: string | null;
  issuedOn: string | null;
  returnedOn: string | null;
  status: string;
  notes: string | null;
  raw: Record<string, FieldValue>;
};
export type FleetData = {
  vehicles: Vehicle[];
  assignments: Assignment[];
  fuelCards: FuelCard[];
  vanChecks: VanCheck[];
  /** Everyone a fuel card can be given to. */
  drivers: { id: string; name: string }[];
};

type TabId = "vehicles" | "assignments" | "cards" | "checks";
const ALL = "all";
const STATUS_TONE: Record<string, Tone> = { Active: "ok", "Off road": "warn", Returned: "neutral", Sold: "neutral", Blocked: "crit" };
const DATE_TONE: Record<DateState, Tone> = { expired: "crit", soon: "warn", ok: "neutral", none: "neutral" };

/** A deadline with its warning colour: red when past, amber within 30 days. */
function Deadline({ iso, state }: { iso: string | null; state: DateState }) {
  const t = useT("fleet");
  if (!iso) return <span style={{ color: "var(--muted)" }}>—</span>;
  if (state === "ok" || state === "none") return <span style={{ color: "var(--text2)" }}>{dateCell(iso)}</span>;
  return (
    <Chip tone={DATE_TONE[state]}>
      {state === "expired" ? t.expired : t.due} {dateCell(iso)}
    </Chip>
  );
}

const options = (values: (string | null)[], all: string) => [
  { value: ALL, label: all },
  ...[...new Set(values.filter((v): v is string => !!v))].sort().map((v) => ({ value: v, label: v })),
];

// ── View ──────────────────────────────────────────────────────────────────

export function FleetView({
  vehicles,
  assignments,
  fuelCards,
  vanChecks,
  drivers,
  initialTab = "vehicles",
  initialFocus,
}: FleetData & { initialTab?: TabId; initialFocus?: CheckFocus }) {
  const t = useT("fleet");
  const page = useT("pages").app.fleet;
  const [tab, setTab] = useState<TabId>(initialTab);
  const active = vehicles.filter((v) => v.status === "Active");
  const deadlines = active.filter(
    (v) => v.apkState === "expired" || v.apkState === "soon" || v.rvvState === "expired" || v.rvvState === "soon",
  ).length;
  const idle = active.filter((v) => v.drivers.length === 0).length;
  const [vehicleFocus, setVehicleFocus] = useState<"all" | "deadlines" | "idle">("all");

  const focus = (f: typeof vehicleFocus) => {
    setTab("vehicles");
    setVehicleFocus((cur) => (cur === f ? "all" : f));
  };

  return (
    <>
      <Topbar eyebrow={page.eyebrow} heading={page.heading} />
      <StatTiles
        tiles={[
          { label: t.tiles.onRoad, value: active.length },
          {
            label: t.tiles.deadlines,
            value: deadlines,
            tone: deadlines ? "warn" : undefined,
            onClick: () => focus("deadlines"),
            active: tab === "vehicles" && vehicleFocus === "deadlines",
          },
          {
            label: t.tiles.idle,
            value: idle,
            onClick: () => focus("idle"),
            active: tab === "vehicles" && vehicleFocus === "idle",
          },
          { label: t.tiles.cards, value: fuelCards.filter((c) => c.status === "Active").length, onClick: () => setTab("cards") },
        ]}
      />
      <Tabs
        label={t.tabsLabel}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "vehicles", label: t.tabs.vehicles, count: vehicles.length },
          { id: "assignments", label: t.tabs.assignments, count: assignments.length },
          { id: "cards", label: t.tabs.cards, count: fuelCards.length },
          { id: "checks", label: t.tabs.checks, count: vanChecks.length },
        ]}
      />
      {tab === "vehicles" && <VehiclesTable vehicles={vehicles} focus={vehicleFocus} setFocus={setVehicleFocus} />}
      {tab === "assignments" && <AssignmentsTable assignments={assignments} />}
      {tab === "cards" && <CardsTable cards={fuelCards} drivers={drivers} />}
      {tab === "checks" && <VanChecksTable checks={vanChecks} initialFocus={initialFocus} />}
    </>
  );
}

function VehiclesTable({
  vehicles,
  focus,
  setFocus,
}: {
  vehicles: Vehicle[];
  focus: "all" | "deadlines" | "idle";
  setFocus: (f: "all" | "deadlines" | "idle") => void;
}) {
  const t = useT("fleet");
  const tc = useT("common");
  const tv = t.vehicles;
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("Active");
  const [ownership, setOwnership] = useState(ALL);
  const [vClass, setVClass] = useState(ALL);

  const rows = vehicles.filter(
    (v) =>
      (status === ALL || v.status === status) &&
      (ownership === ALL || v.ownership === ownership) &&
      (vClass === ALL || v.vehicleClass === vClass) &&
      (focus === "all" ||
        (focus === "deadlines" && v.status === "Active" && [v.apkState, v.rvvState].some((s) => s === "expired" || s === "soon")) ||
        (focus === "idle" && v.status === "Active" && v.drivers.length === 0)) &&
      matches(q, v.plate, v.model, v.vehicleClass, v.provider, v.insurer, v.depot, v.route, v.notes, ...v.drivers.map((d) => d.name)),
  );
  const narrowed = q.trim() !== "" || status !== "Active" || ownership !== ALL || vClass !== ALL || focus !== "all";
  const clear = () => {
    setQ("");
    setStatus("Active");
    setOwnership(ALL);
    setVClass(ALL);
    setFocus("all");
  };
  const { rows: pageRows, bar } = usePagination(rows, {
    storageKey: "fleet-vehicles",
    resetKey: `${q}|${status}|${ownership}|${vClass}|${focus}`,
  });
  // Windshield QR codes, made in the browser (the PDF code loads on first use).
  const [making, setMaking] = useState(false);
  const qrSigns = async (vans: Vehicle[]) => {
    if (making || vans.length === 0) return;
    setMaking(true);
    try {
      const { downloadQrSigns } = await import("@/lib/fleet/qr-sign");
      await downloadQrSigns(vans.map((v) => ({ plate: v.plate, model: v.model })));
    } catch {
      toast({ text: tv.qrFailed, tone: "crit" });
    } finally {
      setMaking(false);
    }
  };
  const inUse = rows.filter((v) => v.status === "Active" || v.status === "Off road");
  const kit = useRowKit<Vehicle>({
    table: "vehicles",
    id: (v) => v.id,
    name: (v) => v.plate,
    values: (v) => v.raw,
    actions: (v) => [{ label: tv.qrSign, icon: ICONS.qr, disabled: making, onSelect: () => void qrSigns([v]) }],
  });

  const columns: Column<Vehicle>[] = [
    {
      label: tv.cols.vehicle,
      field: "plate",
      render: (v) => (
        <span style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <span>
            <Mono>{v.plate}</Mono>
          </span>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>
            {[v.model, v.vehicleClass, v.buildYear].filter(Boolean).join(" · ") || "—"}
          </span>
        </span>
      ),
    },
    {
      label: tv.cols.driverNow,
      render: (v) =>
        v.drivers.length === 0 ? (
          <span style={{ color: "var(--muted)" }}>{tv.noOne}</span>
        ) : (
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {v.drivers.slice(0, 2).map((d) => (
              <DriverLink key={d.id} id={d.id} name={d.name} />
            ))}
            {v.drivers.length > 2 && <span style={{ fontSize: 12, color: "var(--muted)" }}>{tv.more(v.drivers.length - 2)}</span>}
          </span>
        ),
    },
    { label: tv.cols.depotRoute, muted: true, render: (v) => [v.depot, v.route].filter(Boolean).join(" · ") || "—" },
    {
      label: tv.cols.ownership,
      field: "ownership",
      muted: true,
      render: (v) => [v.ownership, v.provider].filter(Boolean).join(" · ") || "—",
    },
    {
      label: tv.cols.rent,
      field: "rent_per_month",
      align: "right",
      render: (v) => (v.rentPerMonth === null ? "—" : eur(v.rentPerMonth, 2)),
    },
    { label: tv.cols.apk, field: "apk_expires_on", nowrap: true, render: (v) => <Deadline iso={v.apk} state={v.apkState} /> },
    { label: tv.cols.rvv, field: "rvv_permit_until", nowrap: true, render: (v) => <Deadline iso={v.rvv} state={v.rvvState} /> },
    { label: tv.cols.insurer, field: "insurer", muted: true, render: (v) => v.insurer ?? "—" },
    { label: tv.cols.status, field: "status", render: (v) => <Chip tone={STATUS_TONE[v.status] ?? "neutral"}>{v.status}</Chip> },
  ];

  return (
    <>
      <Toolbar>
        <SearchBox label={tv.searchLabel} placeholder={tv.searchPlaceholder} height={40} width={230} value={q} onChange={setQ} />
        <Select
          variant="pill"
          label={t.status}
          height={40}
          value={status}
          onChange={setStatus}
          options={options(
            vehicles.map((v) => v.status),
            tc.all,
          )}
        />
        <Select
          variant="pill"
          label={tv.type}
          height={40}
          value={vClass}
          onChange={setVClass}
          options={options(
            vehicles.map((v) => v.vehicleClass),
            tc.all,
          )}
        />
        <Select
          variant="pill"
          label={tv.ownership}
          height={40}
          value={ownership}
          onChange={setOwnership}
          options={options(
            vehicles.map((v) => v.ownership),
            tc.all,
          )}
        />
        <Select
          variant="pill"
          label={tv.show}
          height={40}
          value={focus}
          onChange={(v) => setFocus(v as typeof focus)}
          options={[
            { value: "all", label: tv.focus.all },
            { value: "deadlines", label: tv.focus.deadlines },
            { value: "idle", label: tv.focus.idle },
          ]}
        />
        {narrowed && <ClearButton onClick={clear} />}
        <span style={{ flex: 1 }} />
        <button
          type="button"
          title={tv.qrSignsHint}
          disabled={making || inUse.length === 0}
          aria-busy={making || undefined}
          onClick={() => void qrSigns(inUse)}
          style={{
            height: 40,
            padding: "0 14px",
            borderRadius: 12,
            border: "1px solid var(--line)",
            background: "var(--field)",
            color: "var(--text)",
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            font: `600 14px ${F.body}`,
            cursor: making ? "progress" : "pointer",
            opacity: inUse.length === 0 ? 0.5 : 1,
          }}
        >
          <Icon d={ICONS.qr} size={16} />
          {tv.qrSigns(inUse.length)}
        </button>
      </Toolbar>
      <DataTable
        minWidth={1220}
        kit={kit}
        columns={columns}
        rows={pageRows}
        rowKey={(v) => v.id}
        empty={{
          icon: ICONS.fleet,
          title: vehicles.length === 0 ? tv.emptyTitle : tv.noMatchTitle,
          text: vehicles.length === 0 ? tv.emptyText : t.tryAnother,
          action: narrowed ? <EmptyAction onClick={clear}>{t.clearAll}</EmptyAction> : undefined,
        }}
        footer={<Pagination {...bar} noun={t.nouns.vehicles} />}
      />
    </>
  );
}

function AssignmentsTable({ assignments }: { assignments: Assignment[] }) {
  const t = useT("fleet");
  const ta = t.assignments;
  const [q, setQ] = useState("");
  const [when, setWhen] = useState<"all" | "current" | "past">("all");
  const rows = assignments.filter(
    (a) => (when === "all" || (when === "current" ? a.current : !a.current)) && matches(q, a.plate, a.driver, a.depot, a.route),
  );
  const narrowed = q.trim() !== "" || when !== "all";
  const clear = () => {
    setQ("");
    setWhen("all");
  };
  const { rows: pageRows, bar } = usePagination(rows, { storageKey: "fleet-assignments", resetKey: `${q}|${when}` });
  const kit = useRowKit<Assignment>({
    table: "vehicle_assignments",
    id: (a) => a.id,
    name: (a) => [a.plate, a.driver].filter(Boolean).join(" · "),
    values: (a) => a.raw,
  });

  return (
    <>
      <Toolbar>
        <SearchBox label={ta.searchLabel} placeholder={ta.searchPlaceholder} height={40} width={230} value={q} onChange={setQ} />
        <Select
          variant="pill"
          label={ta.when}
          height={40}
          value={when}
          onChange={(v) => setWhen(v as typeof when)}
          options={[
            { value: "all", label: ta.whenOpts.all },
            { value: "current", label: ta.whenOpts.current },
            { value: "past", label: ta.whenOpts.past },
          ]}
        />
        {narrowed && <ClearButton onClick={clear} />}
      </Toolbar>
      <DataTable
        minWidth={900}
        kit={kit}
        rows={pageRows}
        rowKey={(a) => a.id}
        columns={[
          { label: ta.cols.vehicle, render: (a) => <Mono>{a.plate}</Mono> },
          { label: ta.cols.driver, render: (a) => <DriverLink id={a.driverId} name={a.driver} /> },
          { label: ta.cols.depot, muted: true, render: (a) => a.depot ?? "—" },
          { label: ta.cols.route, field: "route", render: (a) => (a.route ? <Mono>{a.route}</Mono> : "—") },
          { label: ta.cols.from, field: "starts_on", nowrap: true, muted: true, render: (a) => dateCell(a.startsOn) },
          { label: ta.cols.until, field: "ends_on", nowrap: true, muted: true, render: (a) => (a.endsOn ? dateCell(a.endsOn) : "—") },
          { label: "", render: (a) => (a.current ? <Chip tone="ok">{ta.now}</Chip> : null) },
        ]}
        empty={{
          icon: ICONS.fleet,
          title: assignments.length === 0 ? ta.emptyTitle : ta.noMatchTitle,
          text: assignments.length === 0 ? ta.emptyText : t.tryAnother,
          action: narrowed ? <EmptyAction onClick={clear}>{t.clearAll}</EmptyAction> : undefined,
        }}
        footer={<Pagination {...bar} noun={t.nouns.assignments} />}
      />
    </>
  );
}

function CardsTable({ cards, drivers }: { cards: FuelCard[]; drivers: FleetData["drivers"] }) {
  const t = useT("fleet");
  const tc = useT("common");
  const tk = t.cards;
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(ALL);
  const [provider, setProvider] = useState(ALL);
  const rows = cards.filter(
    (c) =>
      (status === ALL || c.status === status) &&
      (provider === ALL || c.provider === provider) &&
      matches(q, c.provider, c.last4, c.driver, c.plate, c.notes),
  );
  const narrowed = q.trim() !== "" || status !== ALL || provider !== ALL;
  const clear = () => {
    setQ("");
    setStatus(ALL);
    setProvider(ALL);
  };
  const { rows: pageRows, bar } = usePagination(rows, { storageKey: "fleet-cards", resetKey: `${q}|${status}|${provider}` });
  const cardName = (c: FuelCard) => `${c.provider ?? tk.fuelCard}${c.last4 ? ` ···· ${c.last4}` : ""}`;
  const [assigning, setAssigning] = useState<{ id: string; name: string; driverId: string | null } | null>(null);
  const assign = (c: FuelCard) => setAssigning({ id: c.id, name: cardName(c), driverId: c.driverId });
  // Fleet "Edit" may give cards out, as the database allows (fuel_cards and fuel_transactions, fleet level 2).
  const mayAssign = canEdit(useShell()?.user, TABLES.fuel_cards);
  const kit = useRowKit<FuelCard>({
    table: "fuel_cards",
    id: (c) => c.id,
    name: cardName,
    values: (c) => c.raw,
    actions: (c) =>
      mayAssign ? [{ label: c.driverId ? tk.assign.change : tk.assign.action, icon: ICONS.user, onSelect: () => assign(c) }] : [],
  });

  return (
    <>
      <Toolbar>
        <SearchBox label={tk.searchLabel} placeholder={tk.searchPlaceholder} height={40} width={240} value={q} onChange={setQ} />
        <Select
          variant="pill"
          label={t.status}
          height={40}
          value={status}
          onChange={setStatus}
          options={options(
            cards.map((c) => c.status),
            tc.all,
          )}
        />
        <Select
          variant="pill"
          label={tk.provider}
          height={40}
          value={provider}
          onChange={setProvider}
          options={options(
            cards.map((c) => c.provider),
            tc.all,
          )}
        />
        {narrowed && <ClearButton onClick={clear} />}
      </Toolbar>
      <DataTable
        minWidth={900}
        kit={kit}
        rows={pageRows}
        rowKey={(c) => c.id}
        columns={[
          {
            label: tk.cols.card,
            field: "provider",
            render: (c) => <span style={{ fontWeight: 600 }}>{`${c.provider ?? tk.fuelCard}${c.last4 ? ` ···· ${c.last4}` : ""}`}</span>,
          },
          {
            label: tk.cols.driver,
            render: (c) =>
              c.driver || !mayAssign ? (
                <DriverLink id={c.driverId} name={c.driver} />
              ) : (
                <button
                  type="button"
                  onClick={() => assign(c)}
                  aria-label={`${tk.assign.action}: ${cardName(c)}`}
                  style={{
                    padding: 0,
                    border: 0,
                    background: "none",
                    color: "var(--green)",
                    font: `600 13px ${F.body}`,
                    cursor: "pointer",
                  }}
                >
                  + {tk.assign.short}
                </button>
              ),
          },
          { label: tk.cols.vehicle, render: (c) => (c.plate ? <Mono>{c.plate}</Mono> : "—") },
          { label: tk.cols.issued, field: "issued_on", nowrap: true, muted: true, render: (c) => dateCell(c.issuedOn) },
          {
            label: tk.cols.returned,
            field: "returned_on",
            nowrap: true,
            muted: true,
            render: (c) => (c.returnedOn ? dateCell(c.returnedOn) : "—"),
          },
          { label: tk.cols.note, field: "notes", muted: true, render: (c) => c.notes ?? "" },
          { label: tk.cols.status, field: "status", render: (c) => <Chip tone={STATUS_TONE[c.status] ?? "neutral"}>{c.status}</Chip> },
        ]}
        empty={{
          icon: ICONS.fleet,
          title: cards.length === 0 ? tk.emptyTitle : tk.noMatchTitle,
          text: cards.length === 0 ? tk.emptyText : tk.tryAnother,
          action: narrowed ? <EmptyAction onClick={clear}>{t.clearAll}</EmptyAction> : undefined,
        }}
        footer={<Pagination {...bar} noun={t.nouns.cards} />}
      />
      <AssignCardDialog card={assigning} drivers={drivers} onClose={() => setAssigning(null)} />
    </>
  );
}
