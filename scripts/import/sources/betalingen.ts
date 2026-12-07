/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { date, displayName, email, iban, normName, num, phone, plate, stableId, text } from "../clean.ts";
import type { Row } from "../context.ts";
import { payOf as sharedPayOf, sumsOf, type PayInput } from "../../../lib/driver-pay.ts";
import { ExcelDate, type Cell, type Workbook } from "../xlsx.ts";

/**
 * The self-employed (ZZP) drivers from the "Betalingen" workbook, matched to
 * what the portal already holds (decided 2026-12-07):
 *
 *   Personeel       → drivers (new ones), driver_private, driver_external_ids,
 *                     driver_business, driver_rates (when no 2026 month)
 *   Administratie   → driver_months for 2026, and driver_rates per change
 *   Opdrachtgevers  → agencies (Future Manager B.V., WeR1, First Choice)
 *   Wagenpark       → van costs on vehicles that exist
 *   referenties     → fuel_cards
 *   Fuelcard        → fuel_transactions for 2026
 *
 * Drivers already in the portal are linked, never overwritten: only their
 * engagement becomes Contractor, and an IBAN is added when they have none.
 * Everything gets a fixed id, so running the import again updates rather
 * than duplicates.
 */

export type Snapshot = {
  drivers: {
    id: string;
    full_name: string;
    first_name: string | null;
    last_name: string | null;
    engagement: string;
    ext: { s: string; v: string }[] | null;
    has_private: boolean;
    iban_last4: string | null;
  }[];
  vehicles: {
    id: string;
    plate: string;
    rent_per_month: string | null;
    insurance_per_month: string | null;
    driver_rent_per_month: string | null;
  }[];
  fuel_cards: { id: string; card_last4: string; label: string | null; driver_id: string | null }[];
  partners: { id: string; name: string }[];
  agencies: { id: string; name: string }[];
};

export type IssueKind = "unmatched" | "ambiguous" | "guessed" | "skipped" | "differs" | "check";
export type Issue = { kind: IssueKind; sheet: string; row: number | null; name: string; detail: string; suggestions?: string };
export type Update = { table: string; key: string; id: string; set: Row; what: string };
export type DriverResult = {
  sheetId: string;
  name: string;
  row: number;
  how: "id" | "name" | "guessed" | "correction" | "new" | "left out" | "ambiguous";
  driverId: string | null;
  active: boolean;
  months: number;
  pay2026: number;
};
export type CardResult = {
  label: string | null;
  last4: string;
  holder: string | null;
  driver: string | null;
  how: "name" | "correction" | "none";
  spend: number;
};
export type MonthCheck = {
  month: string;
  rows: number;
  pay: number;
  otherCosts: number;
  sheetPay: number;
  revenue: number;
  mismatches: number;
  /** Margin worked out the portal's way (lib/driver-pay.ts), and the sheet's Winst/Verlies. */
  margin: number;
  sheetMargin: number;
  marginMismatches: number;
};

export type Plan = {
  /** Upserts in write order. */
  upserts: { table: string; onConflict: string; rows: Row[] }[];
  updates: Update[];
  issues: Issue[];
  drivers: DriverResult[];
  months: MonthCheck[];
  fuelByMonth: { month: string; total: number; withDriver: number; count: number }[];
  cards: CardResult[];
  notes: string[];
};

/** Corrections: sheet driver id → a portal driver id, "new" or "skip". */
export type Corrections = Map<string, string>;
/** Card corrections: card label ("TANKCARD 12") or last 4 digits → a driver id, or "none". */
export type CardFixes = Map<string, string>;
/** How a card label is written as a key in CardFixes: "TANKCARD 12" → "tankcard 12". */
export const cardKey = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const SOURCE = "Betalingen";
const YEAR = "2026";
type Entity = "Team Cargo B.V." | "Team Cargo Nederland B.V.";
const FUTURE_MANAGER = "Future Manager B.V.";

// Columns of the Administratie sheet (0-based), as in the old tool.
const A = {
  nr: 0,
  date: 1,
  client: 2,
  first: 3,
  last: 4,
  driverId: 5,
  route: 6,
  dStops: 7,
  dNormal: 8,
  dSmall: 9,
  cStops: 11,
  cNormal: 12,
  cSmall: 13,
  pStops: 15,
  pNormal: 16,
  pSmall: 17,
  notDelivered: 19,
  performance: 20,
  express: 21,
  daw: 22,
  writer: 23,
  allowance: 24,
  d10: 25,
  d12: 26,
  fuelSurcharge: 27,
  saturday: 28,
  totalCost: 29,
  useStop: 30,
  stopRate: 31,
  useHour: 32,
  hourRate: 33,
  hours: 34,
  hourPay: 35,
  useDelivery: 36,
  dNormalRate: 37,
  dSmallRate: 38,
  useCollection: 39,
  cNormalRate: 40,
  cSmallRate: 41,
  usePickup: 42,
  pNormalRate: 43,
  pSmallRate: 44,
  revenue: 49,
  profit: 50,
  plate: 51,
  otherCosts: 53,
  vanRent: 54,
  insurance: 55,
  lease: 56,
  registered: 62,
  fuel: 63,
  loan: 64,
  repayment: 65,
  commission: 66,
  notes: 68,
  company: 71,
  klant: 74,
  entity: 75,
} as const;

const round2 = (v: number) => Math.round(v * 100) / 100;
const money = (v: Cell) => round2(num(v) ?? 0);
const count = (v: Cell) => Math.max(0, Math.round(num(v) ?? 0));
const flag = (v: Cell) => v === true || (typeof v === "string" && /^(true|waar|ja|1)$/i.test(v.trim()));
const isoDate = (v: Cell) => (v instanceof ExcelDate ? v.date : date(v));
const NOISE = new Set([
  "dpd",
  "gls",
  "fedex",
  "transmission",
  "transmision",
  "amazon",
  "utrecht",
  "amsterdam",
  "almere",
  "alkmaar",
  "oom",
  "neefje",
  "opa",
  "mo",
  "spanjaard",
]);
const tokens = (s: string) =>
  new Set(
    normName(s)
      .split(" ")
      .filter((t) => t.length > 1),
  );

/**
 * A driver for a short name on a card or fill-up ("Hani", "Borislav transmission"),
 * only when exactly one fits. Contractors win a tie.
 */
export function nameMatcher(drivers: { id: string; full_name: string }[], contractorIds: Set<string>) {
  const people = drivers.map((d) => ({ id: d.id, t: tokens(d.full_name) }));
  const cache = new Map<string, string | null>();
  return (short: string | null): string | null => {
    if (!short) return null;
    const key = normName(short);
    if (cache.has(key)) return cache.get(key)!;
    // Nicknames carry the client, place or a route number: "Nicolay DPD", "Plamen utrecht", "Abdenasir 305".
    const t = [...tokens(short)].filter((x) => !NOISE.has(x));
    let hits = people.filter((p) => t.length > 0 && t.every((x) => p.t.has(x)));
    if (hits.length > 1) hits = hits.filter((p) => contractorIds.has(p.id));
    if (hits.length !== 1 && t.length > 1) {
      hits = people.filter((p) => p.t.has(t[0]));
      if (hits.length > 1) hits = hits.filter((p) => contractorIds.has(p.id));
    }
    const id = hits.length === 1 ? hits[0].id : null;
    cache.set(key, id);
    return id;
  };
}

/** "Gls Amsterdam" → gls; "Allround", "0" → null (kept as client text). */
function partnerFor(client: string | null, partners: Snapshot["partners"]): string | null {
  if (!client) return null;
  const c = normName(client);
  const known: [RegExp, string][] = [
    [/^gls\b/, "gls"],
    [/^fed ?ex\b/, "fedex"],
    [/^transmis+ion\b/, "transmission"],
    [/^dpd\b/, "dpd"],
    [/^amazon/, "amazon"],
  ];
  const id = known.find(([re]) => re.test(c))?.[1] ?? null;
  return id && partners.some((p) => p.id === id) ? id : null;
}

function entityOf(v: Cell): Entity | null {
  const s = normName(text(v) ?? "");
  if (s === "team cargo nederland b v" || s === "team cargo nederland bv") return "Team Cargo Nederland B.V.";
  if (s === "team cargo b v" || s === "team cargo bv") return "Team Cargo B.V.";
  return null;
}

function kvkOf(v: Cell): string | null {
  const d = (typeof v === "number" ? String(Math.round(v)) : (text(v) ?? "")).replace(/\D/g, "");
  return /^\d{8}$/.test(d) ? d : null;
}

function vatOf(v: Cell): string | null {
  const s = (text(v) ?? "").toUpperCase().replace(/[\s.\-]/g, "");
  return /^[A-Z]{2}[0-9A-Z]{8,12}$/.test(s) ? s : null;
}

/** The first of the month a registration is for. The tool dates them on the 1st; "Dec 2026" rows registered in Jan 2026 are Dec 2025. */
function monthOf(r: Cell[]): string | null {
  const d = isoDate(r[A.date]);
  if (!d) return null;
  let month = `${d.slice(0, 7)}-01`;
  const reg = isoDate(r[A.registered]);
  if (reg && reg < month) month = `${Number(d.slice(0, 4)) - 1}${d.slice(4, 7)}-01`;
  return month;
}

const lastDayOf = (month: string) => {
  const d = new Date(`${month}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
};

type RateSet = {
  stop_rate: number | null;
  hourly_rate: number | null;
  delivery_normal: number | null;
  delivery_small: number | null;
  collection_normal: number | null;
  collection_small: number | null;
  pickup_normal: number | null;
  pickup_small: number | null;
};

function ratesOf(r: Cell[]): RateSet {
  const on = (use: number, v: number) => (flag(r[use]) ? (num(r[v]) ?? 0) : null);
  return {
    stop_rate: on(A.useStop, A.stopRate),
    hourly_rate: on(A.useHour, A.hourRate),
    delivery_normal: on(A.useDelivery, A.dNormalRate),
    delivery_small: on(A.useDelivery, A.dSmallRate),
    collection_normal: on(A.useCollection, A.cNormalRate),
    collection_small: on(A.useCollection, A.cSmallRate),
    pickup_normal: on(A.usePickup, A.pNormalRate),
    pickup_small: on(A.usePickup, A.pSmallRate),
  };
}

/** What the driver earned before anything comes off, the way the old tool adds it up. */
/** The pay worked out from a month's counts and rates (lib/driver-pay.ts). */
export function payOf(m: Row): number {
  return sharedPayOf(m as unknown as PayInput);
}

export function buildPlan(
  wb: Workbook,
  db: Snapshot,
  corrections: Corrections,
  pii: (plain: string) => string,
  cardFixes: CardFixes = new Map(),
): Plan {
  const issues: Issue[] = [];
  const updates: Update[] = [];
  const notes: string[] = [];
  const issue = (kind: IssueKind, sheet: string, row: number | null, name: string, detail: string, suggestions?: string) =>
    issues.push({ kind, sheet, row, name, detail, suggestions });

  // ── Portal lookups ───────────────────────────────────────────────────────
  const byExt = new Map<string, Snapshot["drivers"][number]>();
  for (const d of db.drivers) for (const e of d.ext ?? []) byExt.set(`${e.s}:${String(e.v).trim()}`, d);
  const byName = new Map<string, Snapshot["drivers"][number][]>();
  for (const d of db.drivers)
    for (const k of new Set([normName(d.full_name), normName(`${d.first_name ?? ""} ${d.last_name ?? ""}`)]))
      if (k) byName.set(k, [...(byName.get(k) ?? []), d]);
  const driverTokens = db.drivers.map((d) => ({ d, t: tokens(d.full_name) }));
  const knownIds = new Set(db.drivers.map((d) => d.id));

  /** A portal driver for a sheet name/number, or why not. */
  function match(
    name: string,
    sheetId: string | null,
  ): { d: Snapshot["drivers"][number] | null; how: DriverResult["how"]; candidates: string[] } {
    if (sheetId) {
      const fixed = corrections.get(sheetId);
      if (fixed === "skip") return { d: null, how: "left out", candidates: [] };
      if (fixed === "new") return { d: null, how: "new", candidates: [] };
      if (fixed && knownIds.has(fixed)) return { d: db.drivers.find((x) => x.id === fixed)!, how: "correction", candidates: [] };
      const ext = byExt.get(`Betalingen:${sheetId}`) ?? byExt.get(`ADP:${sheetId}`);
      if (ext) return { d: ext, how: "id", candidates: [] };
    }
    const exact = byName.get(normName(name));
    if (exact?.length === 1) return { d: exact[0], how: "name", candidates: [] };
    const t = tokens(name);
    const scored = driverTokens
      .map(({ d, t: u }) => ({ d, hit: [...t].filter((x) => u.has(x)).length }))
      .filter((x) => x.hit >= 2 || (x.hit === 1 && t.size === 1));
    if (scored.length === 1) return { d: scored[0].d, how: "guessed", candidates: [scored[0].d.full_name] };
    if (scored.length > 1 || (exact?.length ?? 0) > 1)
      return {
        d: null,
        how: "ambiguous",
        candidates: [...(exact ?? []), ...scored.map((x) => x.d)].map((d) => `${d.full_name} (${d.id})`),
      };
    return { d: null, how: "new", candidates: [] };
  }

  // ── Agencies ─────────────────────────────────────────────────────────────
  const agencyRows: Row[] = [];
  const agencyId = (name: string) =>
    db.agencies.find((a) => normName(a.name) === normName(name))?.id ?? stableId("betalingen-agency", normName(name));
  for (const r of wb.rows("Opdrachtgevers").slice(1)) {
    const name = text(r[0]);
    if (!name) continue;
    const n = normName(name);
    const isFm = n.startsWith("future manager");
    if (!isFm && !n.startsWith("wer connection") && !n.startsWith("first choice")) continue;
    agencyRows.push({
      id: agencyId(name),
      name: isFm ? FUTURE_MANAGER : displayName(name.replace(/\s+/g, " ").trim()),
      address: text(r[3]),
      postcode: text(r[4])?.toUpperCase().replace(/\s+/g, "") ?? null,
      city: text(r[5]),
      email: email(r[2]),
      phone: phone(r[7]),
      kvk: kvkOf(r[10]),
      vat_number: vatOf(r[11]),
      commission: isFm ? 125 : 0,
      active: isFm,
    });
  }
  if (!agencyRows.some((a) => a.name === FUTURE_MANAGER)) throw new Error(`${FUTURE_MANAGER} is missing from the Opdrachtgevers sheet.`);
  const fmId = agencyRows.find((a) => a.name === FUTURE_MANAGER)!.id as string;

  // ── 2026 registrations, grouped per driver number ────────────────────────
  type Reg = { row: number; cells: Cell[]; month: string };
  const regsById = new Map<string, Reg[]>();
  const admin = wb.rows("Administratie");
  let olderLeftOut = 0;
  let decFixed = 0;
  for (let i = 1; i < admin.length; i++) {
    const r = admin[i];
    if (r[A.nr] === null || r[A.date] === null) continue;
    const month = monthOf(r);
    if (!month) continue;
    if (isoDate(r[A.date])!.slice(0, 7) !== month.slice(0, 7)) decFixed++;
    if (!month.startsWith(YEAR)) {
      olderLeftOut++;
      continue;
    }
    let id =
      text(typeof r[A.driverId] === "number" ? String(Math.round(r[A.driverId] as number)) : r[A.driverId]) ??
      `name:${normName(`${text(r[A.first]) ?? ""} ${text(r[A.last]) ?? ""}`)}`;
    // "52855deel1": a month registered in parts, under the driver's own number.
    const part = /^(\d{3,})\s*[a-z]+\d*$/i.exec(id);
    if (part) {
      issue(
        "check",
        "Administratie",
        i + 1,
        `${text(r[A.first]) ?? ""} ${text(r[A.last]) ?? ""}`.trim(),
        `Driver number "${id}" read as ${part[1]} (a month in parts).`,
      );
      id = part[1];
    }
    regsById.set(id, [...(regsById.get(id) ?? []), { row: i + 1, cells: r, month }]);
  }
  if (decFixed)
    notes.push(
      `${decFixed} rows dated December 2026 were registered in January 2026: they are December 2025 and are left out with the older years.`,
    );
  notes.push(`${olderLeftOut} registrations from before ${YEAR} are left out (decided: ${YEAR} only).`);

  // ── Drivers from Personeel ───────────────────────────────────────────────
  const driverRows: Row[] = [];
  const privateRows: Row[] = [];
  const extRows: Row[] = [];
  const businessRows: Row[] = [];
  const rateRows: Row[] = [];
  const results: DriverResult[] = [];
  const driverForSheetId = new Map<string, string>();
  const seen = new Set<string>();
  const personeel = wb.rows("Personeel");
  const sheetIdOf = (v: Cell) => (typeof v === "number" ? String(Math.round(v)) : (text(v) ?? ""));

  for (let i = 1; i < personeel.length; i++) {
    const r = personeel[i];
    if (!text(r[0]) && !text(r[2])) continue;
    const sheetId = sheetIdOf(r[3]);
    const name = displayName(text(r[2]) ?? `${text(r[0]) ?? ""} ${text(r[1]) ?? ""}`);
    const row = i + 1;
    if (sheetId && seen.has(sheetId)) {
      issue("skipped", "Personeel", row, name, `Driver number ${sheetId} appears twice; the first row is used.`);
      continue;
    }
    if (sheetId) seen.add(sheetId);
    const regs = (sheetId && regsById.get(sheetId)) || [];
    const active = normName(text(r[5]) ?? "") === "actief";
    const result: DriverResult = { sheetId, name, row, how: "new", driverId: null, active, months: regs.length, pay2026: 0 };
    results.push(result);
    if (!active && regs.length === 0) {
      result.how = "left out";
      continue;
    }
    const m = match(name, sheetId || null);
    result.how = m.how;
    if (m.how === "left out") continue;
    if (m.how === "ambiguous") {
      issue(
        "ambiguous",
        "Personeel",
        row,
        name,
        "More than one driver in the portal fits this name; not imported until linked in zzp-matches.csv.",
        m.candidates.join("; "),
      );
      continue;
    }
    if (m.how === "guessed") issue("guessed", "Personeel", row, name, `Linked by name to ${m.candidates[0]}: check it is the same person.`);

    const companyName = text(r[20]);
    const ibanText = text(r[23]);
    const ibanValue = iban(r[23]);
    if (ibanText && !ibanValue) issue("skipped", "Personeel", row, name, "Bank number is not a valid IBAN (checksum), left out.");

    let driverId: string;
    if (m.d) {
      driverId = m.d.id;
      if (m.d.engagement !== "Contractor")
        updates.push({
          table: "drivers",
          key: "id",
          id: driverId,
          set: { engagement: "Contractor" },
          what: `${m.d.full_name}: becomes a contractor`,
        });
      if (!m.d.has_private) {
        privateRows.push({
          driver_id: driverId,
          address: text(r[15]),
          postcode: text(r[16])?.toUpperCase().replace(/\s+/g, "") ?? null,
          city: text(r[17]) ? displayName(text(r[17])!) : null,
          private_email: email(r[10]),
          iban_enc: ibanValue ? pii(ibanValue) : null,
          iban_last4: ibanValue ? ibanValue.slice(-4) : null,
        });
      } else if (ibanValue && !m.d.iban_last4) {
        updates.push({
          table: "driver_private",
          key: "driver_id",
          id: driverId,
          set: { iban_enc: pii(ibanValue), iban_last4: ibanValue.slice(-4) },
          what: `${m.d.full_name}: IBAN added`,
        });
      } else if (ibanValue && m.d.iban_last4 !== ibanValue.slice(-4)) {
        issue("differs", "Personeel", row, name, "The IBAN in the sheet differs from the one in the portal; the portal's is kept.");
      }
    } else {
      driverId = stableId("betalingen-driver", sheetId || normName(name));
      const started = isoDate(r[4]);
      const lastMonth =
        regs
          .map((g) => g.month)
          .sort()
          .at(-1) ?? null;
      const leftOn = active ? null : lastMonth ? lastDayOf(lastMonth) : null;
      const mail = email(r[10]);
      driverRows.push({
        id: driverId,
        full_name: name,
        first_name: text(r[0]) ? displayName(text(r[0])!) : null,
        name_prefix: null,
        last_name: text(r[1]) ? displayName(text(r[1])!) : null,
        phone: phone(r[11]),
        email: mail?.endsWith("@teamcargo.nl") ? mail : null,
        licences: text(r[8]) ?? "B",
        status: active ? "Working" : "Available",
        started_on: started && (!leftOn || started <= leftOn) ? started : null,
        languages: null,
        employment: active ? "Active" : "Offboarded",
        left_on: leftOn,
        leave_reason: null,
        available_days: [],
        licence_automatic_only: false,
        engagement: "Contractor",
      });
      privateRows.push({
        driver_id: driverId,
        address: text(r[15]),
        postcode: text(r[16])?.toUpperCase().replace(/\s+/g, "") ?? null,
        city: text(r[17]) ? displayName(text(r[17])!) : null,
        private_email: mail && !mail.endsWith("@teamcargo.nl") ? mail : null,
        iban_enc: ibanValue ? pii(ibanValue) : null,
        iban_last4: ibanValue ? ibanValue.slice(-4) : null,
      });
    }
    result.driverId = driverId;
    if (sheetId) {
      driverForSheetId.set(sheetId, driverId);
      extRows.push({ id: stableId("betalingen-ext", sheetId), driver_id: driverId, system: "Betalingen", external_id: sheetId });
    }

    // The company
    if (!companyName) issue("skipped", "Personeel", row, name, "No company name: no contractor details made.");
    else {
      const kvk = kvkOf(r[21]);
      if (text(r[21]) && !kvk) issue("skipped", "Personeel", row, name, `KvK "${text(r[21])}" is not 8 digits, left out.`);
      const vat = vatOf(r[22]);
      if (text(r[22]) && !vat) issue("skipped", "Personeel", row, name, `VAT number "${text(r[22])}" is not a VAT number, left out.`);
      const lastEntity =
        regs
          .map((g) => entityOf(g.cells[A.entity]))
          .filter(Boolean)
          .at(-1) ?? null;
      let entity = entityOf(r[24]) ?? lastEntity;
      if (!entity) {
        entity = "Team Cargo B.V.";
        issue("guessed", "Personeel", row, name, "No Kostenpost: set to Team Cargo B.V.");
      }
      const fuelText = normName(text(r[19]) ?? "");
      if (fuelText !== "ja" && fuelText !== "nee")
        issue("guessed", "Personeel", row, name, "Eigen brandstofkosten not filled in: set to yes (fuel comes off their pay).");
      businessRows.push({
        driver_id: driverId,
        company_name: companyName,
        kvk,
        vat_number: vat,
        agency_id: fmId,
        cost_entity: entity,
        pays_own_fuel: fuelText !== "nee",
        notes: text(r[25]),
      });
    }

    // Rates without any 2026 month: from Personeel
    if (regs.length === 0) {
      const stop = num(r[7]);
      const hour = num(r[6]);
      const normal = num(r[12]);
      const small = num(r[13]);
      if (stop || hour || normal || small) {
        const started = isoDate(r[4]);
        const from = started && started > `${YEAR}-01-01` ? started : `${YEAR}-01-01`;
        rateRows.push({
          id: stableId("betalingen-rate", driverId, from),
          driver_id: driverId,
          valid_from: from,
          stop_rate: stop || null,
          hourly_rate: hour || null,
          delivery_normal: normal || null,
          delivery_small: small || null,
          collection_normal: null,
          collection_small: null,
          pickup_normal: null,
          pickup_small: null,
          commission: null,
          note: "From the Personeel sheet",
        });
      }
    }
  }

  // ── Vehicles ─────────────────────────────────────────────────────────────
  const vehicleByPlate = new Map(db.vehicles.map((v) => [v.plate, v]));

  // ── Months ───────────────────────────────────────────────────────────────
  const monthRows: Row[] = [];
  const checks = new Map<string, MonthCheck>();
  const driverRentByPlate = new Map<string, { month: string; rent: number }>();
  const lineNrs = new Map<string, number>();
  for (const [sheetKey, regs] of regsById) {
    let driverId = driverForSheetId.get(sheetKey) ?? null;
    if (!driverId) {
      // In Administratie but not (usable) in Personeel: try the portal directly.
      const r0 = regs[0].cells;
      const name = displayName(`${text(r0[A.first]) ?? ""} ${text(r0[A.last]) ?? ""}`);
      const known = results.find((x) => x.sheetId === sheetKey);
      if (known && (known.how === "ambiguous" || known.how === "left out")) {
        issue(
          "skipped",
          "Administratie",
          regs[0].row,
          name,
          `${regs.length} months of ${YEAR} not imported: the driver is not linked (see Personeel).`,
        );
        continue;
      }
      const m = match(name, sheetKey.startsWith("name:") ? null : sheetKey);
      if (!m.d) {
        issue(
          m.how === "ambiguous" ? "ambiguous" : "unmatched",
          "Administratie",
          regs[0].row,
          name,
          `${regs.length} months of ${YEAR}, driver number ${sheetKey}, not in Personeel and not found in the portal.`,
          m.candidates.join("; "),
        );
        continue;
      }
      if (m.how === "guessed") issue("guessed", "Administratie", regs[0].row, name, `Linked by name to ${m.candidates[0]}.`);
      driverId = m.d.id;
    }

    const sorted = regs.slice().sort((a, b) => a.month.localeCompare(b.month) || a.row - b.row);
    let lastRates = "";
    const perMonth = new Map<string, number>();
    for (const g of sorted) {
      const r = g.cells;
      const name = displayName(`${text(r[A.first]) ?? ""} ${text(r[A.last]) ?? ""}`);
      const lineNr = String(r[A.nr]);
      if (lineNrs.has(lineNr)) {
        issue(
          "check",
          "Administratie",
          g.row,
          name,
          `Same line number (Regelnr ${lineNr}) as row ${lineNrs.get(lineNr)}: a copy, imported once.`,
        );
        continue;
      }
      lineNrs.set(lineNr, g.row);
      perMonth.set(g.month, (perMonth.get(g.month) ?? 0) + 1);
      if (perMonth.get(g.month)! > 1)
        issue(
          "check",
          "Administratie",
          g.row,
          name,
          `A second registration for ${g.month.slice(0, 7)}: both are imported; check it is not a copy.`,
        );
      const rates = ratesOf(r);
      const commission = money(r[A.commission]);
      const key = JSON.stringify({ ...rates, commission });
      if (key !== lastRates) {
        rateRows.push({
          id: stableId("betalingen-rate", driverId, g.month),
          driver_id: driverId,
          valid_from: g.month,
          ...rates,
          commission: commission === 125 ? null : commission,
          note: null,
        });
        lastRates = key;
      }
      const vehiclePlate = plate(r[A.plate]);
      const vehicle = vehiclePlate ? vehicleByPlate.get(vehiclePlate) : undefined;
      if (vehiclePlate && !vehicle)
        issue("unmatched", "Administratie", g.row, name, `Van ${vehiclePlate} is not in the portal; the month is imported without it.`);
      const vanRent = money(r[A.vanRent]);
      if (vehiclePlate && vanRent > 0) {
        const cur = driverRentByPlate.get(vehiclePlate);
        if (!cur || cur.month <= g.month) driverRentByPlate.set(vehiclePlate, { month: g.month, rent: vanRent });
      }
      const client = text(r[A.klant]);
      const clientText = client && client !== "0" && client !== "undefined" ? client : null;
      const partnerId = partnerFor(clientText, db.partners);
      if (clientText && !partnerId)
        issue("unmatched", "Administratie", g.row, name, `Client "${clientText}" is not a partner in the portal; kept as text.`);
      if (num(r[A.loan]) || num(r[A.repayment]))
        issue("check", "Administratie", g.row, name, "Has a loan or repayment: not imported, add it as a driver charge.");
      const negative = [A.otherCosts, A.vanRent, A.commission].some((c) => (num(r[c]) ?? 0) < 0);
      if (negative) issue("check", "Administratie", g.row, name, "A negative cost amount was set to 0.");
      const pos = (v: Cell) => Math.max(0, money(v));
      const month: Row = {
        id: stableId("betalingen-month", String(r[A.nr])),
        driver_id: driverId,
        month: g.month,
        partner_id: partnerId,
        client: clientText,
        route: text(typeof r[A.route] === "number" ? String(r[A.route]) : r[A.route]),
        delivery_stops: count(r[A.dStops]),
        delivery_normal: count(r[A.dNormal]),
        delivery_small: count(r[A.dSmall]),
        collection_stops: count(r[A.cStops]),
        collection_normal: count(r[A.cNormal]),
        collection_small: count(r[A.cSmall]),
        pickup_stops: count(r[A.pStops]),
        pickup_normal: count(r[A.pNormal]),
        pickup_small: count(r[A.pSmall]),
        not_delivered: count(r[A.notDelivered]),
        hours: Math.max(0, round2(num(r[A.hours]) ?? 0)),
        express: money(r[A.express]),
        daw: money(r[A.daw]),
        extra_writer: money(r[A.writer]),
        day_allowance: money(r[A.allowance]),
        service_d10: money(r[A.d10]),
        surcharge_d12: money(r[A.d12]),
        fuel_surcharge: money(r[A.fuelSurcharge]),
        saturday_surcharge: money(r[A.saturday]),
        stop_rate: rates.stop_rate,
        hourly_rate: rates.hourly_rate,
        delivery_normal_rate: rates.delivery_normal,
        delivery_small_rate: rates.delivery_small,
        collection_normal_rate: rates.collection_normal,
        collection_small_rate: rates.collection_small,
        pickup_normal_rate: rates.pickup_normal,
        pickup_small_rate: rates.pickup_small,
        revenue: num(r[A.revenue]) === null ? null : money(r[A.revenue]),
        commission: pos(r[A.commission]),
        van_rent: pos(r[A.vanRent]),
        fuel: pos(r[A.fuel]),
        fines: 0,
        advance: 0,
        other_costs: pos(r[A.otherCosts]),
        vehicle_id: vehicle?.id ?? null,
        lease_cost: pos(r[A.lease]),
        insurance_cost: pos(r[A.insurance]),
        cost_entity: entityOf(r[A.entity]),
        status: "Invoiced",
        notes: text(r[A.notes]),
        source: SOURCE,
        source_ref: `betalingen:${r[A.nr]}`,
      };
      monthRows.push(month);

      // The sheet's "Totale kosten" is the pay with "Overige kosten" already taken off.
      const pay = payOf(month);
      const net = round2(pay - Number(month.other_costs));
      const sheetPay = money(r[A.totalCost]);
      const c = checks.get(g.month) ?? {
        month: g.month,
        rows: 0,
        pay: 0,
        otherCosts: 0,
        sheetPay: 0,
        revenue: 0,
        mismatches: 0,
        margin: 0,
        sheetMargin: 0,
        marginMismatches: 0,
      };
      const margin = sumsOf(month as unknown as PayInput).margin;
      const sheetMargin = money(r[A.profit]);
      c.margin += margin;
      c.sheetMargin += sheetMargin;
      if (Math.abs(margin - sheetMargin) > 0.01) c.marginMismatches++;
      c.rows++;
      c.pay += pay;
      c.otherCosts += Number(month.other_costs);
      c.sheetPay += sheetPay;
      c.revenue += Number(month.revenue ?? 0);
      if (Math.abs(net - sheetPay) > 0.01) {
        c.mismatches++;
        issue(
          "check",
          "Administratie",
          g.row,
          name,
          `${g.month.slice(0, 7)}: pay worked out from counts × rates minus other costs is ${net.toFixed(2)}, the sheet's Totale kosten is ${sheetPay.toFixed(2)}.`,
        );
      }
      checks.set(g.month, c);
      const res = results.find((x) => x.driverId === driverId);
      if (res) res.pay2026 += pay;
    }
  }

  // ── Van costs ────────────────────────────────────────────────────────────
  for (const r of wb.rows("Wagenpark").slice(1)) {
    const p = plate(r[0]);
    if (!p) continue;
    const v = vehicleByPlate.get(p);
    if (!v) {
      issue("unmatched", "Wagenpark", null, p, `Van not in the portal (${text(r[14]) ?? "no status"}); its costs are not imported.`);
      continue;
    }
    const lease = num(r[17]);
    const insurance = num(r[18]);
    const set: Row = {};
    if (lease && lease > 0) {
      if (v.rent_per_month === null) set.rent_per_month = round2(lease);
      else if (Math.abs(Number(v.rent_per_month) - lease) > 0.01)
        issue("differs", "Wagenpark", null, p, `Lease ${lease} in the sheet, ${v.rent_per_month} in the portal: the portal's is kept.`);
    }
    if (insurance && insurance > 0 && (v.insurance_per_month === null || Math.abs(Number(v.insurance_per_month) - insurance) > 0.01))
      set.insurance_per_month = round2(insurance);
    const rent = driverRentByPlate.get(p)?.rent;
    if (rent && (v.driver_rent_per_month === null || Math.abs(Number(v.driver_rent_per_month) - rent) > 0.01))
      set.driver_rent_per_month = rent;
    if (Object.keys(set).length)
      updates.push({
        table: "vehicles",
        key: "id",
        id: v.id,
        set,
        what: `${p}: ${Object.entries(set)
          .map(([k, val]) => `${k.replace(/_per_month$/, "").replace(/_/g, " ")} ${val}`)
          .join(", ")}`,
      });
  }

  // ── Fuel cards ───────────────────────────────────────────────────────────
  const contractorIds = new Set(businessRows.map((b) => b.driver_id as string));
  const personFor = nameMatcher(
    [
      ...db.drivers.map((d) => ({ id: d.id, full_name: d.full_name })),
      ...driverRows.map((d) => ({ id: d.id as string, full_name: d.full_name as string })),
    ],
    contractorIds,
  );
  const nameOf = new Map<string, string>([
    ...db.drivers.map((d) => [d.id, d.full_name] as [string, string]),
    ...driverRows.map((d) => [d.id as string, d.full_name as string] as [string, string]),
  ]);

  const cardRows: Row[] = [];
  const cardInfo: CardResult[] = [];
  const cardByDigits = new Map<string, string>();
  const dbCardByLast4 = new Map(db.fuel_cards.map((c) => [c.card_last4, c]));
  const refs = wb.rows("referenties");
  for (let i = 1; i < refs.length; i++) {
    const r = refs[i];
    const digits = (text(r[0]) ?? "").replace(/\D/g, "");
    if (digits.length < 8) continue;
    const last4 = digits.slice(-4);
    const label = text(r[1]);
    const holder = text(r[2]);
    const fix = (label && cardFixes.get(cardKey(label))) ?? cardFixes.get(last4);
    const known = fix && fix !== "none" && nameOf.has(fix) ? fix : null;
    if (fix && fix !== "none" && !known)
      issue("unmatched", "zzp-cards.csv", null, label ?? last4, `Driver id ${fix} is not a driver; the card is linked by name instead.`);
    const driverId = fix === "none" ? null : (known ?? personFor(holder));
    cardInfo.push({ label, last4, holder, driver: driverId, how: known ? "correction" : driverId ? "name" : "none", spend: 0 });
    const existing = dbCardByLast4.get(last4);
    if (existing) {
      cardByDigits.set(digits, existing.id);
      const set: Row = {};
      if (label && existing.label !== label) set.label = label;
      if (driverId && existing.driver_id !== driverId) set.driver_id = driverId;
      if (Object.keys(set).length)
        updates.push({ table: "fuel_cards", key: "id", id: existing.id, set, what: `card …${last4}: ${Object.keys(set).join(", ")}` });
    } else {
      const id = stableId("betalingen-card", digits);
      cardByDigits.set(digits, id);
      cardRows.push({
        id,
        provider: null,
        card_last4: last4,
        label,
        driver_id: driverId,
        vehicle_id: null,
        issued_on: null,
        returned_on: null,
        status: "Active",
        notes: null,
      });
    }
  }

  // ── Fuel transactions (2026) ─────────────────────────────────────────────
  const fuelRows: Row[] = [];
  const fuelByMonth = new Map<string, { month: string; total: number; withDriver: number; count: number }>();
  const holderOfCard = new Map(cardRows.map((c) => [c.id as string, (c.driver_id as string | null) ?? null]));
  for (const c of db.fuel_cards) holderOfCard.set(c.id, c.driver_id);
  const fc = wb.rows("Fuelcard");
  let fuelOlder = 0;
  let fuelNoCard = 0;
  for (let i = 1; i < fc.length; i++) {
    const r = fc[i];
    const day = isoDate(r[0]);
    if (!day) continue;
    if (!day.startsWith(YEAR)) {
      fuelOlder++;
      continue;
    }
    const digits = (text(r[2]) ?? "").replace(/\D/g, "");
    const cardId = cardByDigits.get(digits) ?? null;
    if (!cardId) fuelNoCard++;
    const driverId = personFor(text(r[18])) ?? (cardId ? (holderOfCard.get(cardId) ?? null) : null);
    const time =
      r[1] instanceof ExcelDate
        ? `${String(Math.floor(r[1].minutes / 60)).padStart(2, "0")}:${String(r[1].minutes % 60).padStart(2, "0")}:00`
        : null;
    const amount = round2(num(r[11]) ?? 0);
    const wagon = plate(r[14]);
    const id = stableId("betalingen-fuel", digits, day, time ?? "", text(r[4]) ?? "", text(r[8]) ?? "", amount, i);
    fuelRows.push({
      id,
      card_id: cardId,
      driver_id: driverId,
      vehicle_id: wagon ? (vehicleByPlate.get(wagon)?.id ?? null) : null,
      occurred_on: day,
      occurred_at: time,
      station: text(r[7]),
      product: text(r[8]),
      volume: num(r[9]),
      amount_excl: amount,
      amount_incl: num(r[12]) === null ? null : round2(num(r[12])!),
      invoice_ref: text(typeof r[13] === "number" ? String(r[13]) : r[13]),
      receipt: text(typeof r[4] === "number" ? String(r[4]) : r[4]),
      odometer: (num(r[5]) ?? 0) > 0 ? Math.round(num(r[5])!) : null,
      source_ref: id,
    });
    const info = cardInfo.find((c) => c.last4 === digits.slice(-4));
    if (info) info.spend += amount;
    const k = day.slice(0, 7);
    const b = fuelByMonth.get(k) ?? { month: k, total: 0, withDriver: 0, count: 0 };
    b.total += amount;
    b.count++;
    if (driverId) b.withDriver += amount;
    fuelByMonth.set(k, b);
  }
  notes.push(`${fuelOlder} fuel transactions from before ${YEAR} are left out.`);
  if (fuelNoCard)
    notes.push(`${fuelNoCard} fuel transactions of ${YEAR} use a card that is not in the referenties sheet; imported without a card.`);

  /** One row per key: a second row for the same key would make the database refuse the whole batch. */
  const once = (table: string, onConflict: string, rows: Row[]) => {
    const keys = onConflict.split(",");
    const by = new Map<string, Row>();
    for (const row of rows) {
      const k = keys.map((c) => String(row[c])).join("|");
      if (by.has(k)) issue("check", table, null, k, `Two ${table} rows for the same ${onConflict}; the last one is kept.`);
      by.set(k, row);
    }
    return { table, onConflict, rows: [...by.values()] };
  };

  return {
    upserts: [
      once("agencies", "id", agencyRows),
      once("drivers", "id", driverRows),
      once("driver_private", "driver_id", privateRows),
      once("driver_external_ids", "system,external_id", extRows),
      once("driver_business", "driver_id", businessRows),
      once("driver_rates", "driver_id,valid_from", rateRows),
      once("fuel_cards", "id", cardRows),
      once("driver_months", "id", monthRows),
      once("fuel_transactions", "id", fuelRows),
    ],
    updates,
    issues,
    drivers: results,
    months: [...checks.values()].sort((a, b) => a.month.localeCompare(b.month)),
    fuelByMonth: [...fuelByMonth.values()].sort((a, b) => a.month.localeCompare(b.month)),
    cards: cardInfo.map((c) => ({ ...c, spend: round2(c.spend), driver: c.driver ? (nameOf.get(c.driver) ?? c.driver) : null })),
    notes,
  };
}
