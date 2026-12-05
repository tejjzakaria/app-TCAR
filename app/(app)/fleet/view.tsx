"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { EmptyAction } from "@/components/EmptyState";
import { ICONS } from "@/components/Icon";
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
import { matches } from "@/lib/search";
import type { FieldValue } from "@/lib/tables/types";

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
export type FleetData = { vehicles: Vehicle[]; assignments: Assignment[]; fuelCards: FuelCard[] };

type TabId = "vehicles" | "assignments" | "cards";
const ALL = "all";
const STATUS_TONE: Record<string, Tone> = { Active: "ok", "Off road": "warn", Returned: "neutral", Sold: "neutral", Blocked: "crit" };
const DATE_TONE: Record<DateState, Tone> = { expired: "crit", soon: "warn", ok: "neutral", none: "neutral" };

/** A deadline with its warning colour: red when past, amber within 30 days. */
function Deadline({ iso, state }: { iso: string | null; state: DateState }) {
  if (!iso) return <span style={{ color: "var(--muted)" }}>—</span>;
  if (state === "ok" || state === "none") return <span style={{ color: "var(--text2)" }}>{dateCell(iso)}</span>;
  return (
    <Chip tone={DATE_TONE[state]}>
      {state === "expired" ? "Expired " : "Due "}
      {dateCell(iso)}
    </Chip>
  );
}

const options = (values: (string | null)[], all: string) => [
  { value: ALL, label: all },
  ...[...new Set(values.filter((v): v is string => !!v))].sort().map((v) => ({ value: v, label: v })),
];

// ── View ──────────────────────────────────────────────────────────────────

export function FleetView({ vehicles, assignments, fuelCards }: FleetData) {
  const [tab, setTab] = useState<TabId>("vehicles");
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
      <Topbar eyebrow="WORK" heading="Fleet" />
      <StatTiles
        tiles={[
          { label: "Vehicles on the road", value: active.length },
          {
            label: "APK or RVV due in 30 days",
            value: deadlines,
            tone: deadlines ? "warn" : undefined,
            onClick: () => focus("deadlines"),
            active: tab === "vehicles" && vehicleFocus === "deadlines",
          },
          {
            label: "Active vehicles without a driver",
            value: idle,
            onClick: () => focus("idle"),
            active: tab === "vehicles" && vehicleFocus === "idle",
          },
          { label: "Fuel cards in use", value: fuelCards.filter((c) => c.status === "Active").length, onClick: () => setTab("cards") },
        ]}
      />
      <Tabs
        label="Fleet"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "vehicles", label: "Vehicles", count: vehicles.length },
          { id: "assignments", label: "Who drove what", count: assignments.length },
          { id: "cards", label: "Fuel cards", count: fuelCards.length },
        ]}
      />
      {tab === "vehicles" && <VehiclesTable vehicles={vehicles} focus={vehicleFocus} setFocus={setVehicleFocus} />}
      {tab === "assignments" && <AssignmentsTable assignments={assignments} />}
      {tab === "cards" && <CardsTable cards={fuelCards} />}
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
  const kit = useRowKit<Vehicle>({ table: "vehicles", id: (v) => v.id, name: (v) => v.plate, values: (v) => v.raw });

  const columns: Column<Vehicle>[] = [
    {
      label: "Vehicle",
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
      label: "Driver now",
      render: (v) =>
        v.drivers.length === 0 ? (
          <span style={{ color: "var(--muted)" }}>No one</span>
        ) : (
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {v.drivers.slice(0, 2).map((d) => (
              <DriverLink key={d.id} id={d.id} name={d.name} />
            ))}
            {v.drivers.length > 2 && <span style={{ fontSize: 12, color: "var(--muted)" }}>+{v.drivers.length - 2} more</span>}
          </span>
        ),
    },
    { label: "Depot · route", muted: true, render: (v) => [v.depot, v.route].filter(Boolean).join(" · ") || "—" },
    {
      label: "Owned or rented",
      field: "ownership",
      muted: true,
      render: (v) => [v.ownership, v.provider].filter(Boolean).join(" · ") || "—",
    },
    {
      label: "Rent a month",
      field: "rent_per_month",
      align: "right",
      render: (v) => (v.rentPerMonth === null ? "—" : eur(v.rentPerMonth, 2)),
    },
    { label: "APK until", field: "apk_expires_on", nowrap: true, render: (v) => <Deadline iso={v.apk} state={v.apkState} /> },
    { label: "RVV until", field: "rvv_permit_until", nowrap: true, render: (v) => <Deadline iso={v.rvv} state={v.rvvState} /> },
    { label: "Insurer", field: "insurer", muted: true, render: (v) => v.insurer ?? "—" },
    { label: "Status", field: "status", render: (v) => <Chip tone={STATUS_TONE[v.status] ?? "neutral"}>{v.status}</Chip> },
  ];

  return (
    <>
      <Toolbar>
        <SearchBox label="Search vehicles" placeholder="Plate, model, driver…" height={40} width={230} value={q} onChange={setQ} />
        <Select
          variant="pill"
          label="Status"
          height={40}
          value={status}
          onChange={setStatus}
          options={options(
            vehicles.map((v) => v.status),
            "All",
          )}
        />
        <Select
          variant="pill"
          label="Type"
          height={40}
          value={vClass}
          onChange={setVClass}
          options={options(
            vehicles.map((v) => v.vehicleClass),
            "All",
          )}
        />
        <Select
          variant="pill"
          label="Owned or rented"
          height={40}
          value={ownership}
          onChange={setOwnership}
          options={options(
            vehicles.map((v) => v.ownership),
            "All",
          )}
        />
        <Select
          variant="pill"
          label="Show"
          height={40}
          value={focus}
          onChange={(v) => setFocus(v as typeof focus)}
          options={[
            { value: "all", label: "Everything" },
            { value: "deadlines", label: "APK or RVV due" },
            { value: "idle", label: "Without a driver" },
          ]}
        />
        {narrowed && <ClearButton onClick={clear} />}
      </Toolbar>
      <DataTable
        minWidth={1220}
        kit={kit}
        columns={columns}
        rows={pageRows}
        rowKey={(v) => v.id}
        empty={{
          icon: ICONS.fleet,
          title: vehicles.length === 0 ? "No vehicles yet" : "No vehicles match",
          text:
            vehicles.length === 0
              ? "Vans and trucks from the Fleet sheet show up here."
              : "Try another plate or name, or clear the filters.",
          action: narrowed ? <EmptyAction onClick={clear}>Clear search and filters</EmptyAction> : undefined,
        }}
        footer={<Pagination {...bar} noun="vehicles" />}
      />
    </>
  );
}

function AssignmentsTable({ assignments }: { assignments: Assignment[] }) {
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
        <SearchBox label="Search assignments" placeholder="Plate, driver, route…" height={40} width={230} value={q} onChange={setQ} />
        <Select
          variant="pill"
          label="When"
          height={40}
          value={when}
          onChange={(v) => setWhen(v as typeof when)}
          options={[
            { value: "all", label: "All" },
            { value: "current", label: "Now" },
            { value: "past", label: "Before" },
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
          { label: "Vehicle", render: (a) => <Mono>{a.plate}</Mono> },
          { label: "Driver", render: (a) => <DriverLink id={a.driverId} name={a.driver} /> },
          { label: "Depot", muted: true, render: (a) => a.depot ?? "—" },
          { label: "Route", field: "route", render: (a) => (a.route ? <Mono>{a.route}</Mono> : "—") },
          { label: "From", field: "starts_on", nowrap: true, muted: true, render: (a) => dateCell(a.startsOn) },
          { label: "Until", field: "ends_on", nowrap: true, muted: true, render: (a) => (a.endsOn ? dateCell(a.endsOn) : "—") },
          { label: "", render: (a) => (a.current ? <Chip tone="ok">Now</Chip> : null) },
        ]}
        empty={{
          icon: ICONS.fleet,
          title: assignments.length === 0 ? "No assignments yet" : "Nothing matches",
          text:
            assignments.length === 0 ? "Which driver had which vehicle shows up here." : "Try another plate or name, or clear the filters.",
          action: narrowed ? <EmptyAction onClick={clear}>Clear search and filters</EmptyAction> : undefined,
        }}
        footer={<Pagination {...bar} noun="assignments" />}
      />
    </>
  );
}

function CardsTable({ cards }: { cards: FuelCard[] }) {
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
  const kit = useRowKit<FuelCard>({
    table: "fuel_cards",
    id: (c) => c.id,
    name: (c) => `${c.provider ?? "fuel card"}${c.last4 ? ` ···· ${c.last4}` : ""}`,
    values: (c) => c.raw,
  });

  return (
    <>
      <Toolbar>
        <SearchBox
          label="Search fuel cards"
          placeholder="Last 4 digits, driver, plate…"
          height={40}
          width={240}
          value={q}
          onChange={setQ}
        />
        <Select
          variant="pill"
          label="Status"
          height={40}
          value={status}
          onChange={setStatus}
          options={options(
            cards.map((c) => c.status),
            "All",
          )}
        />
        <Select
          variant="pill"
          label="Provider"
          height={40}
          value={provider}
          onChange={setProvider}
          options={options(
            cards.map((c) => c.provider),
            "All",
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
            label: "Card",
            field: "provider",
            render: (c) => <span style={{ fontWeight: 600 }}>{`${c.provider ?? "Fuel card"}${c.last4 ? ` ···· ${c.last4}` : ""}`}</span>,
          },
          { label: "Driver", render: (c) => <DriverLink id={c.driverId} name={c.driver} /> },
          { label: "Vehicle", render: (c) => (c.plate ? <Mono>{c.plate}</Mono> : "—") },
          { label: "Issued", field: "issued_on", nowrap: true, muted: true, render: (c) => dateCell(c.issuedOn) },
          {
            label: "Returned",
            field: "returned_on",
            nowrap: true,
            muted: true,
            render: (c) => (c.returnedOn ? dateCell(c.returnedOn) : "—"),
          },
          { label: "Note", field: "notes", muted: true, render: (c) => c.notes ?? "" },
          { label: "Status", field: "status", render: (c) => <Chip tone={STATUS_TONE[c.status] ?? "neutral"}>{c.status}</Chip> },
        ]}
        empty={{
          icon: ICONS.fleet,
          title: cards.length === 0 ? "No fuel cards yet" : "No fuel cards match",
          text:
            cards.length === 0 ? "Fuel cards show up here with the last four digits only." : "Try another search, or clear the filters.",
          action: narrowed ? <EmptyAction onClick={clear}>Clear search and filters</EmptyAction> : undefined,
        }}
        footer={<Pagination {...bar} noun="fuel cards" />}
      />
    </>
  );
}
