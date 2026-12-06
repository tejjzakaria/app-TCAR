/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import {
  addDays,
  addMinutes,
  daysBetween,
  HOLIDAYS,
  json,
  maxDate,
  minDate,
  mondayOf,
  monthEnd,
  monthLabel,
  monthLabelNl,
  monthStart,
  numerics,
  raw,
  type Rng,
  round2,
  type Row,
  smallints,
  Tables,
  ts,
  weekday,
  year,
} from "./lib.ts";
import { APPLICATION_SOURCES, CITIES, NATIONALITIES, type Nationality, RELATIONS, STREETS } from "./names.ts";

/**
 * Builds the staging demo data: about 170 made-up drivers over two years at
 * the five partners, with everything that hangs off them. All rows link up:
 * shifts come from placements and depot needs, partner work and statements
 * from shifts, invoices from partner work, bank payments from invoices and
 * statements, deductions from fines and damage on the drivers' vans, payroll
 * from hours, leave and deductions.
 *
 * Nothing is dated after today except planning (this week and next), future
 * starters, partner requests and document expiry dates.
 */

// Insert order: parents before children.
export const ORDER = [
  "depots",
  "depot_week",
  "roster_days",
  "partner_requests",
  "drivers",
  "driver_private",
  "driver_contracts",
  "placements",
  "driver_documents",
  "driver_items",
  "driver_housing",
  "driver_external_ids",
  "driver_flags",
  "vehicles",
  "vehicle_assignments",
  "fuel_cards",
  "plan_weeks",
  "shifts",
  "plan_shifts",
  "availability_links",
  "driver_availability",
  "timesheets",
  "partner_statements",
  "partner_statement_routes",
  "partner_statement_lines",
  "partner_statement_rates",
  "partner_driver_rates",
  "partner_work",
  "invoices",
  "bank_transactions",
  "driver_charges",
  "driver_charge_payments",
  "leave_balances",
  "leave_taken",
  "payroll_periods",
  "payroll_lines",
  "applications",
  "audit_log",
];

type DepotDef = {
  id: string;
  partner: string;
  city: string;
  district: string;
  start: string;
  end: string;
  need: number[]; // Monday … Sunday
  routes: (n: number) => string;
  contact: string;
};

const DEPOTS: DepotDef[] = [
  { id: "amazon-dnl1", partner: "amazon", city: "Diemen", district: "Diemen-Zuid", start: "07:30", end: "18:00", need: [16, 16, 15, 16, 18, 13, 7], routes: (n) => `CX${100 + n}`, contact: "Station desk · +31 20 000 1101" },
  { id: "dpd", partner: "dpd", city: "Amsterdam", district: "Westpoort", start: "07:00", end: "17:30", need: [11, 11, 10, 11, 12, 4, 0], routes: (n) => `T${210 + n}`, contact: "Depot planning · +31 20 000 1202" },
  { id: "fedex-ams", partner: "fedex", city: "Schiphol", district: "Schiphol-Rijk", start: "07:00", end: "16:30", need: [14, 14, 14, 14, 15, 0, 0], routes: (n) => String(40 + n).padStart(3, "0"), contact: "Dispatch · +31 20 000 1303" },
  { id: "gls-ams", partner: "gls", city: "Amsterdam", district: "Sloterdijk", start: "07:15", end: "17:00", need: [9, 9, 9, 9, 10, 4, 0], routes: (n) => `A${30 + n}`, contact: "GLS hub · +31 20 000 1404" },
  { id: "gls-utr", partner: "gls", city: "Utrecht", district: "Lage Weide", start: "07:00", end: "16:45", need: [7, 7, 7, 7, 8, 3, 0], routes: (n) => `U${String(n + 1).padStart(2, "0")}`, contact: "GLS Utrecht · +31 30 000 1505" },
  { id: "transmission-alm", partner: "transmission", city: "Almere", district: "Stichtsekant", start: "06:30", end: "16:00", need: [11, 11, 11, 11, 12, 4, 0], routes: (n) => `M${50 + n}`, contact: "Transmission ops · +31 36 000 1606" },
];

const PARTNERS: Record<string, { manager: string; renews: number; name: string }> = {
  amazon: { manager: "Fleur Jansen", renews: 120, name: "Amazon" },
  dpd: { manager: "Badr Blankendal", renews: 200, name: "DPD" },
  fedex: { manager: "Thomas de Boer", renews: 45, name: "FedEx" },
  gls: { manager: "Jeroen Visser", renews: 290, name: "GLS" },
  transmission: { manager: "Badr Blankendal", renews: 160, name: "Transmission" },
};

// Demo team (already on the staging team list) who appear in the audit log.
const TEAM = [
  { name: "Badr Blankendal", email: "badr@teamcargo.nl", role: "Full access" },
  { name: "Fleur Jansen", email: "fleur@teamcargo.nl", role: "Custom access" },
  { name: "Jeroen Visser", email: "jeroen@teamcargo.nl", role: "Custom access" },
  { name: "Lisa Mulder", email: "lisa@teamcargo.nl", role: "Custom access" },
  { name: "Thomas de Boer", email: "thomas@teamcargo.nl", role: "Custom access" },
];
export const TEAM_EMAILS = TEAM.map((t) => t.email);

type Placement = { id: string; depot: string; start: string; end: string | null; route: string; ref: string; contract: "Agency" | "Fixed-term" };

type Driver = {
  id: string;
  first: string;
  prefix: string | null;
  last: string;
  full: string;
  nat: Nationality;
  employment: "Onboarding" | "Active" | "Offboarded" | "Never started";
  status: "Working" | "Starting" | "Available" | "On leave";
  started: string | null;
  left: string | null;
  days: number[];
  boxTruck: boolean;
  licences: string;
  hoursPerWeek: number;
  placements: Placement[];
  leave: Set<string>;
  sick: number;
};

type Shift = {
  id: string;
  planId: string | null;
  driver: Driver;
  depot: DepotDef;
  day: string;
  start: string;
  end: string;
  breakMin: number;
  hours: number;
  route: string;
  boxTruck: boolean;
  stops: number;
  delivered: number;
  pickups: number;
};

type Assignment = { id: string; vehicle: string; plate: string; driver: Driver | null; depot: string; route: string | null; start: string; end: string | null };

export type BuildResult = { tables: Tables; summary: Record<string, number>; updates: string; lowestBalance: number };

export function build(today: string, rng: Rng, encrypt: (plain: string) => string): BuildResult {
  const t = new Tables();
  const histStart = monthStart(today, -24);
  const thisMonday = mondayOf(today);
  const planStart = addDays(thisMonday, -6 * 7);
  const nextSunday = addDays(thisMonday, 13);
  const depotById = new Map(DEPOTS.map((d) => [d.id, d]));
  const isPeak = (d: string) => d.slice(5) >= "11-16" && d.slice(5) <= "12-23";
  /** Drivers a depot needs on a day: the standard week, adjusted for holidays, short days and the December peak. */
  const needFor = (depot: DepotDef, day: string): { needed: number; note: string | null; end: string | null } => {
    const base = depot.need[weekday(day) - 1];
    const md = day.slice(5);
    if (!base) return { needed: 0, note: null, end: null };
    if (HOLIDAYS.has(day)) return { needed: depot.partner === "amazon" ? Math.ceil(base / 2) : 0, note: "Public holiday", end: null };
    if (md === "12-24" || md === "12-31") return { needed: Math.ceil(base / 2), note: "Short day", end: "14:00" };
    if (md === "12-04" || md === "12-05") return { needed: Math.round(base * 1.15) + 2, note: "Sinterklaas peak", end: null };
    if (isPeak(day)) return { needed: Math.round(base * 1.15), note: "December peak", end: null };
    return { needed: base, note: null, end: null };
  };

  // ── Depots, weekly needs, roster changes, partner requests ────────────
  DEPOTS.forEach((d, i) => {
    t.add("depots", {
      id: d.id,
      partner_id: d.partner,
      city: d.city,
      district: d.district,
      shift_times: `${d.start} · ${addMinutes(d.start, 150)}`,
      shift_window: `${d.start}–${d.end}`,
      contact: d.contact,
      sort: i + 1,
    });
    d.need.forEach((needed, idx) =>
      t.add("depot_week", { depot_id: d.id, weekday: idx + 1, needed, starts_at: needed ? d.start : null, ends_at: needed ? d.end : null }),
    );
  });
  for (let day = planStart; day <= addDays(nextSunday, 21); day = addDays(day, 1)) {
    for (const d of DEPOTS) {
      const n = needFor(d, day);
      if (!n.note) continue;
      t.add("roster_days", { depot_id: d.id, day, needed: n.needed, starts_at: n.needed ? d.start : null, ends_at: n.needed ? n.end ?? d.end : null, note: n.note });
    }
  }
  const requests: [string, number, number, number][] = [
    ["amazon-dnl1", 3, 4, 1],
    ["fedex-ams", 5, 2, 0],
    ["transmission-alm", 12, 3, 1],
    ["gls-utr", 20, 2, 2],
    ["dpd", -30, 3, 3],
    ["gls-ams", -60, 2, 1],
  ];
  for (const [depot, offset, needed, filled] of requests) t.add("partner_requests", { id: rng.uuid(), depot_id: depot, starts_on: addDays(today, offset), needed, filled });

  // ── Drivers ────────────────────────────────────────────────────────────
  const drivers: Driver[] = [];
  const usedEmails = new Set<string>();
  const usedNames = new Set<string>();
  const routeCounter = new Map<string, number>();
  const nextRoute = (depot: DepotDef) => {
    const n = routeCounter.get(depot.id) ?? 0;
    routeCounter.set(depot.id, n + 1);
    return depot.routes(n);
  };
  const partnerRef = (partner: string) =>
    partner === "amazon" ? `A${rng.letters(12, "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789")}` : partner === "fedex" ? `FX-${rng.digits(5)}` : partner === "dpd" ? `D${rng.digits(5)}` : partner === "gls" ? `GLS${rng.digits(4)}` : `TR-${rng.digits(4)}`;

  const plan: { employment: Driver["employment"]; n: number }[] = [
    { employment: "Active", n: 118 },
    { employment: "Onboarding", n: 10 },
    { employment: "Offboarded", n: 38 },
    { employment: "Never started", n: 6 },
  ];
  // Depot weights roughly follow the depots' weekday need.
  const depotWeight = (d: DepotDef) => d.need.slice(0, 5).reduce((a, b) => a + b, 0);

  for (const { employment, n } of plan) {
    for (let i = 0; i < n; i++) {
      const nat = rng.weighted(NATIONALITIES, (x) => x.weight);
      let first = "";
      let last = "";
      let prefix: string | null = null;
      for (let tries = 0; tries < 20; tries++) {
        first = rng.pick(nat.first);
        last = rng.pick(nat.last);
        prefix = nat.prefixes && rng.chance(nat.key === "MA" ? 0.35 : 0.3) ? rng.pick(nat.prefixes) : null;
        if (!usedNames.has(`${first} ${prefix ?? ""} ${last}`)) break;
      }
      usedNames.add(`${first} ${prefix ?? ""} ${last}`);
      const full = [first, prefix, last].filter(Boolean).join(" ");

      let started: string | null;
      let left: string | null = null;
      if (employment === "Active") {
        // Growth: about 45 of today's drivers were already here two years ago.
        const r = rng.next();
        started = r < 0.38 ? addDays(today, -rng.int(730, 1800)) : addDays(today, -rng.int(14, 729));
      } else if (employment === "Onboarding") {
        started = addDays(today, i === 0 ? 1 : rng.int(2, 24));
      } else if (employment === "Offboarded") {
        started = addDays(today, -rng.int(150, 1500));
        left = addDays(maxDate(addDays(started, 60), histStart), rng.int(0, Math.max(0, daysBetween(maxDate(addDays(started, 60), histStart), addDays(today, -10)))));
      } else {
        started = addDays(today, -rng.int(20, 300));
      }

      const home = rng.weighted(DEPOTS, depotWeight);
      const boxTruck = home.partner === "transmission" && rng.chance(0.25);
      const licences = boxTruck ? rng.pick(["B, C", "B, C, CE"]) : rng.chance(0.08) ? "B, C" : "B";
      const fullTime = rng.chance(0.7);
      const days = fullTime ? [1, 2, 3, 4, 5] : rng.shuffle([1, 2, 3, 4, 5]).slice(0, rng.int(3, 4)).sort();
      if (home.need[5] && rng.chance(0.45)) days.push(6);
      if (home.need[6] && rng.chance(0.5)) days.push(7);
      const status: Driver["status"] = employment === "Active" ? (i < 8 ? "On leave" : i < 20 ? "Available" : "Working") : employment === "Onboarding" ? "Starting" : "Available";

      const d: Driver = {
        id: rng.uuid(),
        first,
        prefix,
        last,
        full,
        nat,
        employment,
        status,
        started,
        left,
        days,
        boxTruck,
        licences,
        hoursPerWeek: fullTime ? rng.pick([38, 40, 40]) : rng.pick([24, 28, 32]),
        placements: [],
        leave: new Set(),
        sick: rng.float(0.005, 0.03),
      };

      // Placements: home depot, sometimes an earlier depot, sometimes a second partner.
      if (employment !== "Never started" && started) {
        const contract = rng.chance(0.55) ? "Agency" : "Fixed-term";
        const tenure = daysBetween(started, left ?? today);
        if (employment !== "Onboarding" && tenure > 420 && rng.chance(0.14)) {
          const earlier = rng.pick(DEPOTS.filter((x) => x.id !== home.id && !(boxTruck && x.partner !== "transmission")));
          const move = addDays(started, rng.int(120, tenure - 200));
          d.placements.push({ id: rng.uuid(), depot: earlier.id, start: started, end: addDays(move, -1), route: nextRoute(earlier), ref: partnerRef(earlier.partner), contract });
          d.placements.push({ id: rng.uuid(), depot: home.id, start: move, end: left, route: nextRoute(home), ref: partnerRef(home.partner), contract: "Fixed-term" });
        } else {
          d.placements.push({ id: rng.uuid(), depot: home.id, start: started, end: left, route: nextRoute(home), ref: partnerRef(home.partner), contract });
        }
        if (employment === "Active" && !boxTruck && rng.chance(0.14)) {
          const second = rng.pick(DEPOTS.filter((x) => x.id !== home.id));
          const from = maxDate(addDays(started, rng.int(30, 200)), addDays(today, -rng.int(60, 500)));
          if (from < today) d.placements.push({ id: rng.uuid(), depot: second.id, start: from, end: rng.chance(0.25) ? addDays(today, rng.int(20, 50)) : null, route: nextRoute(second), ref: partnerRef(second.partner), contract: "Agency" });
        }
      }

      // Leave: a summer block and a shorter block each year, plus whoever is on leave now.
      if (started && employment !== "Never started" && employment !== "Onboarding") {
        for (const y of [year(histStart), year(histStart) + 1, year(histStart) + 2]) {
          const summer = `${y}-07-${String(rng.int(1, 28)).padStart(2, "0")}`;
          const spare = addDays(`${y}-01-10`, rng.int(0, 320));
          for (let k = 0; k < 15; k++) d.leave.add(addDays(summer, k));
          for (let k = 0; k < 7; k++) d.leave.add(addDays(spare, k));
        }
        if (status === "On leave") for (let k = -4; k <= 10; k++) d.leave.add(addDays(today, k));
      }
      drivers.push(d);
    }
  }

  const employedOn = (d: Driver, day: string) =>
    (d.employment === "Active" || d.employment === "Offboarded") && !!d.started && d.started <= day && (!d.left || day <= d.left);
  const placementOn = (d: Driver, depot: string, day: string) =>
    d.placements.find((p) => p.depot === depot && p.start <= day && (!p.end || day <= p.end));
  const homeDepot = (d: Driver) => d.placements.find((p) => !p.end || p.end >= today)?.depot ?? d.placements[d.placements.length - 1]?.depot;

  for (const d of drivers) {
    const email = (() => {
      const base = `${d.first}.${[d.prefix, d.last].filter(Boolean).join("")}`
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/ł/g, "l")
        .replace(/ı/g, "i")
        .replace(/[^a-zA-Z.]/g, "")
        .toLowerCase();
      let e = `${base}@teamcargo.nl`;
      for (let k = 2; usedEmails.has(e); k++) e = `${base}${k}@teamcargo.nl`;
      usedEmails.add(e);
      return e;
    })();
    t.add("drivers", {
      id: d.id,
      full_name: d.full,
      first_name: d.first,
      name_prefix: d.prefix,
      last_name: d.last,
      phone: `+31600${rng.digits(6)}`,
      email,
      licences: d.licences,
      licence_automatic_only: rng.chance(0.08),
      status: d.status,
      employment: d.employment,
      started_on: d.started,
      left_on: d.left,
      leave_reason: d.employment === "Offboarded" ? rng.pick(["Contract ended", "Resigned", "Moved abroad", "Found other work", "Dismissed", "End of agency period"]) : null,
      languages: d.nat.languages,
      available_days: smallints(d.days),
      created_at: raw(`'${minDate(d.started ?? today, today)} 09:00:00+01'::timestamptz`),
    });
  }

  // ── Private details (BSN, IBAN and ID encrypted with the staging key) ──
  const bsn = () => {
    // Test range 9999xxxxx, valid for the 11-check.
    for (;;) {
      const digits = `9999${rng.digits(5)}`.split("").map(Number);
      const sum = digits.slice(0, 8).reduce((n, x, i) => n + x * (9 - i), 0) - digits[8];
      if (sum % 11 === 0) return digits.join("");
    }
  };
  const iban = () => {
    // Bank code TEST does not exist, so no real account can match.
    const account = rng.digits(10);
    const numeric = `TEST${account}NL00`.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
    let rem = 0;
    for (const ch of numeric) rem = (rem * 10 + Number(ch)) % 97;
    return `NL${String(98 - rem).padStart(2, "0")}TEST${account}`;
  };
  for (const d of drivers) {
    if (d.employment === "Never started" && rng.chance(0.5)) continue;
    const place = rng.pick(CITIES);
    const b = bsn();
    const ib = iban();
    const idType = d.nat.eu ? (rng.chance(0.7) ? "ID card" : "Passport") : rng.chance(0.6) ? "Residence permit" : "Passport";
    const idNumber = rng.letters(2) + rng.letters(2, "ABCDEFGHJKLMNPRSTVWXZ0123456789") + rng.digits(5);
    const idExpires = addDays(today, rng.int(-20, 3200));
    t.add("driver_private", {
      driver_id: d.id,
      date_of_birth: addDays("1999-01-01", -rng.int(0, 13000)),
      nationality: d.nat.label,
      eu_citizen: d.nat.eu,
      address: `${rng.pick(STREETS)} ${rng.int(1, 240)}${rng.chance(0.2) ? rng.pick(["A", "B", "-2", "-3"]) : ""}`,
      postcode: `${rng.int(place.postcode[0], place.postcode[1])} ${rng.letters(2, "ABCDEGHJKLMNPRSTVWXZ")}`,
      city: place.city,
      country: "Netherlands",
      private_email: `${d.first.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}${rng.digits(3)}@example.com`,
      bsn_enc: encrypt(b),
      bsn_last4: b.slice(-4),
      iban_enc: encrypt(ib),
      iban_last4: ib.slice(-4),
      id_type: idType,
      id_number_enc: encrypt(idNumber),
      id_number_last4: idNumber.slice(-4),
      id_expires_on: idExpires,
      work_permit: d.nat.eu ? null : rng.pick(["Residence permit (work allowed)", "Temporary protection (Ukraine)", "TWV not required"]),
      work_permit_until: d.nat.eu ? null : addDays(today, rng.int(40, 1500)),
      emergency_name: `${rng.pick(d.nat.first)} ${d.last}`,
      emergency_phone: `+31600${rng.digits(6)}`,
      emergency_relation: rng.pick(RELATIONS),
      payroll_tax_credit: rng.chance(0.8),
      payroll_tax_credit_from: d.started,
      rni_registered_on: d.nat.key === "PL" || d.nat.key === "RO" || d.nat.key === "BG" ? (rng.chance(0.3) ? addDays(d.started ?? today, -10) : null) : null,
    });
  }

  // ── Contracts ──────────────────────────────────────────────────────────
  for (const d of drivers) {
    if (!d.started || d.employment === "Never started") continue;
    let start = d.started;
    const stop = d.left ?? addDays(today, 3650);
    for (let n = 1; n <= 4 && start <= stop; n++) {
      const permanent = n === 4 || (n === 3 && rng.chance(0.6));
      const months = n === 1 ? rng.pick([6, 7, 12]) : 12;
      let end: string | null = permanent ? null : addDays(monthStart(start, months), -1);
      if (d.left && (!end || end > d.left)) end = d.left;
      t.add("driver_contracts", {
        id: rng.uuid(),
        driver_id: d.id,
        number: n,
        employer: "Team Cargo",
        contract_type: permanent ? "Permanent" : n === 1 && d.placements[0]?.contract === "Agency" ? "Agency" : "Fixed-term",
        hours_per_week: d.hoursPerWeek,
        starts_on: start,
        ends_on: end,
        notes: n === 1 ? "Includes 2 weeks of route training" : null,
      });
      if (!end || end >= stop || end >= addDays(today, 60)) break;
      start = addDays(end, 1);
    }
  }

  // ── Placements ─────────────────────────────────────────────────────────
  for (const d of drivers)
    for (const p of d.placements)
      t.add("placements", { id: p.id, driver_id: d.id, depot_id: p.depot, contract_type: p.contract, starts_on: p.start, ends_on: p.end, route: p.route, partner_ref: p.ref });

  // ── Documents ──────────────────────────────────────────────────────────
  let expiringSoon = 0;
  for (const d of drivers) {
    if (!d.started) continue;
    const onboarding = d.employment === "Onboarding" || d.employment === "Never started";
    const docExpiry = () => {
      const r = rng.next();
      if (d.employment === "Offboarded") return rng.chance(0.12) ? addDays(today, -rng.int(1, 400)) : addDays(today, rng.int(31, 1500));
      if (r < 0.04) return addDays(today, -rng.int(1, 40));
      if (r < 0.12 && expiringSoon < 22) {
        expiringSoon++;
        return addDays(today, rng.int(1, 30));
      }
      return addDays(today, rng.int(45, 3600));
    };
    const add = (doc_type: string, extra: Row) =>
      t.add("driver_documents", { id: rng.uuid(), driver_id: d.id, doc_type, uploaded: true, ...extra });
    const missing = (docType: string) => onboarding && docType !== "BSN registration" && rng.chance(0.4);

    const idDoc = d.nat.eu ? "ID card" : "Residence permit";
    if (missing(idDoc)) add(idDoc, { uploaded: false, requested_on: addDays(today, -rng.int(1, 10)) });
    else {
      const exp = docExpiry();
      add(idDoc, { number_last4: rng.digits(4), issued_on: addDays(exp, -3650 + rng.int(0, 300)), expires_on: exp, renewal_requested_at: exp < addDays(today, 30) && rng.chance(0.5) ? raw(`now() - interval '${rng.int(1, 6)} days'`) : null });
    }
    if (missing("Driving licence")) add("Driving licence", { uploaded: false, requested_on: addDays(today, -rng.int(1, 10)) });
    else {
      const exp = docExpiry();
      add("Driving licence", { number_last4: rng.digits(4), issued_on: addDays(exp, -3650), expires_on: exp });
    }
    if (missing("VOG certificate")) add("VOG certificate", { uploaded: false, requested_on: addDays(today, -rng.int(1, 14)) });
    else add("VOG certificate", { issued_on: addDays(d.started, -rng.int(5, 40)), reference: `VOG-${rng.digits(8)}` });
    if (!onboarding || rng.chance(0.6)) add("BSN registration", { issued_on: addDays(d.started, -rng.int(10, 400)) });
    if (rng.chance(0.4)) add("KIWA statement", { issued_on: addDays(d.started, -rng.int(1, 30)), reference: `KIWA-${rng.digits(6)}` });
    if (d.licences.includes("C")) {
      const exp = docExpiry();
      add("NIWO certificate", { issued_on: addDays(exp, -1825), expires_on: exp, reference: `NIWO ${rng.digits(7)}` });
    }
    if (d.boxTruck && rng.chance(0.7)) {
      const exp = docExpiry();
      add("Dangerous goods training", { issued_on: addDays(exp, -1825), expires_on: exp, reference: `ADR-${rng.digits(6)}` });
    }
    for (const partner of new Set(d.placements.map((p) => depotById.get(p.depot)!.partner))) {
      if (partner !== "amazon" && partner !== "fedex") continue;
      const exp = docExpiry();
      add("Partner badge", { partner_id: partner, issued_on: addDays(exp, -365), expires_on: exp, reference: `${partner === "amazon" ? "AMZ" : "FDX"}-${rng.digits(6)}` });
    }
  }

  // ── Items, housing, external ids, flags ────────────────────────────────
  let adp = 100200;
  for (const d of drivers) {
    if (!d.started || d.employment === "Never started") continue;
    const issued = d.started > today ? today : d.started;
    const back = d.left ? addDays(d.left, rng.int(0, 14)) : null;
    const shirt = rng.pick(["S", "M", "L", "XL", "XXL"]);
    const item = (name: string, extra: Row) =>
      t.add("driver_items", { id: rng.uuid(), driver_id: d.id, item: name, issued_on: issued, returned_on: back && rng.chance(0.75) ? back : null, ...extra });
    item("T-shirt", { size: shirt, quantity: 3 });
    item("Rain jacket", { size: shirt, deposit: 35 });
    item("Safety shoes", { size: String(rng.int(39, 47)), deposit: 25 });
    if (rng.chance(0.5)) item("Winter jacket", { size: shirt, deposit: 45 });
    if (rng.chance(0.3)) item("Vest", { size: shirt });
    const partners = d.placements.map((p) => depotById.get(p.depot)!.partner);
    if (partners.includes("fedex") || partners.includes("amazon")) item("Scanner", { deposit: 150, notes: `Zebra TC52 · SN ${rng.letters(2)}${rng.digits(8)}` });
    if (d.left && rng.chance(0.3)) item("Trousers", { size: shirt, charged: 39.95, notes: "Not returned" });

    if (!d.nat.eu || (d.nat.key !== "NL" && d.nat.key !== "MA" && rng.chance(0.45))) {
      const from = d.started > today ? d.started : addDays(d.started, -rng.int(0, 7));
      t.add("driver_housing", {
        id: rng.uuid(),
        driver_id: d.id,
        location: rng.pick(["Almere-Haven, Kruisstraat 12 (room 3)", "Zaandam, Westzijde 88 (room 1)", "Amsterdam-Noord, Buiksloterweg 41", "Utrecht, Kanaalweg 9 (room 2)", "Hoofddorp, Kruisweg 210 (room 4)", "Lelystad, Jol 30-12"]),
        starts_on: from,
        ends_on: d.left ?? (rng.chance(0.15) ? maxDate(from, addDays(today, -rng.int(10, 200))) : null),
        weekly_cost: rng.pick([115, 125, 135, 145, 160]),
        note: rng.chance(0.3) ? "Rent deducted from salary" : null,
      });
    }

    t.add("driver_external_ids", { id: rng.uuid(), driver_id: d.id, system: "ADP", external_id: String(adp++) });
    if (d.started < planStart || d.employment === "Offboarded") t.add("driver_external_ids", { id: rng.uuid(), driver_id: d.id, system: "Shiftbase", external_id: `SB-${rng.digits(6)}` });
    if (rng.chance(0.5)) t.add("driver_external_ids", { id: rng.uuid(), driver_id: d.id, system: "Kenjo", external_id: rng.uuid().slice(0, 13) });
    if (d.placements.some((p) => p.depot === "gls-utr")) t.add("driver_external_ids", { id: rng.uuid(), driver_id: d.id, system: "Timesheet", external_id: `TS${rng.digits(5)}` });
  }
  const flagTexts: [string, string, string][] = [
    ["Guessed match", "Import: Shiftbase hours", "Matched to Shiftbase employee by name only; check the employee number."],
    ["Worked out", "Import: Employee list", "Start date worked out from the first worked shift."],
    ["Approximate date", "Import: Contracts", "Contract end date was written as a month only; set to the last day."],
    ["Merged", "Import: Employee list", "Two rows with the same BSN were merged into this driver."],
    ["Left out", "Import: FedEx settlement", "Settlement rows for an unknown driver id were left out."],
  ];
  const flagged = rng.shuffle(drivers.filter((d) => d.employment !== "Onboarding")).slice(0, 22);
  flagged.forEach((d, i) => {
    const [kind, source, message] = flagTexts[i % flagTexts.length];
    const resolved = i >= 9;
    t.add("driver_flags", {
      id: rng.uuid(),
      driver_id: d.id,
      kind,
      source,
      message,
      row_count: kind === "Left out" ? rng.int(2, 30) : null,
      created_at: raw(`now() - interval '${rng.int(5, 60)} days'`),
      resolved_at: resolved ? raw(`now() - interval '${rng.int(0, 4)} days'`) : null,
      resolved_by: resolved ? rng.pick(TEAM).name : null,
    });
  });

  // ── Vehicles, assignments, fuel cards ──────────────────────────────────
  const plates = new Set<string>();
  const plate = (cls: string) => {
    for (;;) {
      const p = cls === "Car" ? `${rng.letters(1)}${rng.digits(3)}${rng.letters(2)}` : `V${rng.letters(2)}${rng.digits(3)}${rng.letters(1)}`;
      if (!plates.has(p)) {
        plates.add(p);
        return p;
      }
    }
  };
  type Vehicle = { id: string; plate: string; cls: string; depot: string; from: string; status: string; model: string };
  const vehicles: Vehicle[] = [];
  const vanModels = [["Renault", "Master"], ["Mercedes-Benz", "Sprinter"], ["Ford", "Transit"], ["Volkswagen", "Crafter"], ["Mercedes-Benz", "eSprinter"], ["Peugeot", "Boxer"]];
  const fleetPlan: [string, number, string][] = [
    ["fedex-ams", 13, "Van"],
    ["transmission-alm", 9, "Van"],
    ["transmission-alm", 4, "Box truck"],
    ["dpd", 10, "Van"],
    ["gls-ams", 8, "Van"],
    ["gls-utr", 7, "Van"],
    ["amazon-dnl1", 12, "Van"],
    ["amazon-dnl1", 2, "Car"],
    ["dpd", 1, "Car"],
  ];
  for (const [depot, n, cls] of fleetPlan) {
    for (let i = 0; i < n; i++) {
      const [make, model] = cls === "Box truck" ? rng.pick([["DAF", "LF 180"], ["Iveco", "Daily 72C"]]) : cls === "Car" ? rng.pick([["Toyota", "Corolla"], ["Skoda", "Octavia"]]) : rng.pick(vanModels);
      const built = rng.int(2019, 2025);
      const from = maxDate(`${built}-03-01`, addDays(histStart, -rng.int(0, 500)));
      const ownership = depot === "amazon-dnl1" && cls === "Van" ? "Partner" : cls === "Car" ? "Owned" : rng.chance(0.75) ? "Leased" : "Rented";
      const status = i === 0 && depot === "dpd" ? "Off road" : i === 1 && depot === "gls-ams" ? "Returned" : i === 2 && depot === "fedex-ams" ? "Off road" : "Active";
      const id = rng.uuid();
      const p = plate(cls);
      const apk = (() => {
        const r = rng.next();
        if (r < 0.05) return addDays(today, -rng.int(1, 20));
        if (r < 0.15) return addDays(today, rng.int(1, 30));
        return addDays(today, rng.int(31, 360));
      })();
      t.add("vehicles", {
        id,
        plate: p,
        vin: `${rng.pick(["VF1", "WDB", "WF0", "WV1", "VF3", "XLR", "ZCF"])}${rng.letters(14, "ABCDEFGHJKLMNPRSTUVWXYZ0123456789")}`,
        make,
        model,
        vehicle_class: cls,
        length_m: cls === "Box truck" ? 7.4 : cls === "Car" ? 4.6 : rng.pick([5.9, 6.2, 6.9]),
        max_mass_kg: cls === "Box truck" ? 7200 : cls === "Car" ? 1900 : 3500,
        build_year: built,
        first_registered_on: `${built}-${String(rng.int(1, 12)).padStart(2, "0")}-${String(rng.int(1, 28)).padStart(2, "0")}`,
        apk_expires_on: apk,
        rvv_permit_until: cls === "Box truck" ? addDays(today, rng.int(-5, 300)) : null,
        ownership,
        provider: ownership === "Leased" ? rng.pick(["VanLease Holland", "Bedrijfswagen Direct"]) : ownership === "Rented" ? "Huurbus Noord" : ownership === "Partner" ? "Amazon" : null,
        rent_per_month: ownership === "Leased" ? rng.pick([640, 690, 725, 780]) : ownership === "Rented" ? rng.pick([950, 1100]) : null,
        rent_from: ownership === "Owned" || ownership === "Partner" ? null : from,
        rent_until: status === "Returned" ? addDays(today, -rng.int(10, 90)) : ownership === "Rented" ? addDays(today, rng.int(20, 200)) : null,
        insurer: ownership === "Partner" ? null : rng.pick(["Fleet Verzekeringen", "Transport Assurantie"]),
        km_start: rng.int(5, 90000),
        status,
        notes: status === "Off road" ? "In the garage after rear damage" : null,
      });
      vehicles.push({ id, plate: p, cls, depot, from, status, model });
    }
  }
  const assignments: Assignment[] = [];
  const busy = new Map<string, string>(); // driver id → assigned until (or "open")
  for (const v of vehicles) {
    if (v.cls === "Car") {
      assignments.push({ id: rng.uuid(), vehicle: v.id, plate: v.plate, driver: null, depot: v.depot, route: null, start: v.from, end: v.status === "Active" ? null : addDays(today, -30) });
      continue;
    }
    let cursor = maxDate(v.from, histStart);
    const until = v.status === "Returned" ? addDays(today, -rng.int(10, 60)) : today;
    while (cursor < until) {
      const pool = drivers.filter((d) => {
        if (!employedOn(d, cursor) || !placementOn(d, v.depot, cursor)) return false;
        if (v.cls === "Box truck" ? !d.boxTruck : d.boxTruck) return false;
        const b = busy.get(d.id);
        return !b || (b !== "open" && b < cursor);
      });
      if (!pool.length) {
        cursor = addDays(cursor, 14);
        continue;
      }
      const d = rng.pick(pool);
      const place = placementOn(d, v.depot, cursor)!;
      let end: string | null = addDays(cursor, rng.int(150, 420));
      const leaves = minDate(d.left ?? "9999-12-31", place.end ?? "9999-12-31");
      if (leaves < end) end = leaves;
      if (end >= until) end = v.status === "Returned" ? until : null;
      assignments.push({ id: rng.uuid(), vehicle: v.id, plate: v.plate, driver: d, depot: v.depot, route: place.route, start: cursor, end });
      busy.set(d.id, end ?? "open");
      if (!end) break;
      cursor = addDays(end, rng.int(1, 6));
    }
  }
  for (const a of assignments)
    t.add("vehicle_assignments", { id: a.id, vehicle_id: a.vehicle, driver_id: a.driver?.id ?? null, depot_id: a.depot, route: a.route, starts_on: a.start, ends_on: a.end });
  const vehicleOn = (d: Driver, day: string) => assignments.find((a) => a.driver === d && a.start <= day && (!a.end || day <= a.end));
  const fuelDigits = new Set<string>();
  vehicles.forEach((v, i) => {
    if (v.cls === "Car" && i % 2) return;
    let last4 = rng.digits(4);
    while (fuelDigits.has(last4)) last4 = rng.digits(4);
    fuelDigits.add(last4);
    const current = assignments.find((a) => a.vehicle === v.id && !a.end);
    const status = v.status === "Returned" ? "Returned" : i % 23 === 5 ? "Blocked" : "Active";
    t.add("fuel_cards", {
      id: rng.uuid(),
      provider: rng.pick(["Brandstofpas NL", "FleetFuel"]),
      card_last4: last4,
      vehicle_id: v.id,
      driver_id: i % 4 === 0 ? current?.driver?.id ?? null : null,
      issued_on: maxDate(v.from, histStart),
      returned_on: status === "Returned" ? addDays(today, -rng.int(5, 40)) : null,
      status,
      notes: status === "Blocked" ? "Card reported lost, new card ordered" : null,
    });
  });

  // ── Shifts and planning ────────────────────────────────────────────────
  const shifts: Shift[] = [];
  const weekCount = new Map<string, number>();
  let sbRef = 400000;
  const planWeeksDone = new Set<string>();

  // Availability and links for this week and next (planning uses them).
  const answered = new Map<string, boolean>();
  const available = new Map<string, boolean>(); // `${driver}|${day}`
  for (const week of [thisMonday, addDays(thisMonday, 7)]) {
    for (const d of drivers) {
      if (!(d.employment === "Active" || (d.employment === "Onboarding" && d.started! <= addDays(week, 6)))) continue;
      const replied = rng.chance(week === thisMonday ? 0.85 : 0.65);
      answered.set(`${d.id}|${week}`, replied);
      const sentAt = addDays(week, -4);
      t.add("availability_links", {
        id: rng.uuid(),
        driver_id: d.id,
        week_start: week,
        sent_at: ts(sentAt, "10:00"),
        answered_at: replied ? ts(addDays(sentAt, rng.int(0, 2)), `${rng.int(11, 21)}:${String(rng.int(0, 59)).padStart(2, "0")}`) : null,
        note: replied && rng.chance(0.08) ? rng.pick(["Can only start after 9:00 on Friday", "Doctor's appointment Wednesday morning", "Prefer route M55 if possible"]) : null,
      });
      for (let k = 0; k < 7; k++) {
        const day = addDays(week, k);
        const can = d.days.includes(k + 1) && !d.leave.has(day) ? rng.chance(0.93) : rng.chance(0.05);
        if (replied) {
          available.set(`${d.id}|${day}`, can);
          t.add("driver_availability", { driver_id: d.id, day, available: can, source: "Driver" });
        } else if (rng.chance(0.2)) {
          available.set(`${d.id}|${day}`, can);
          t.add("driver_availability", { driver_id: d.id, day, available: can, source: "Office" });
        }
      }
    }
  }

  const planRows: Row[] = [];
  for (let day = histStart; day <= nextSunday; day = addDays(day, 1)) {
    const dow = weekday(day);
    const week = mondayOf(day);
    const future = day >= today;
    const worked = new Set<string>();
    if (dow === 1) weekCount.clear();
    for (const depot of rng.shuffle([...DEPOTS])) {
      const need = needFor(depot, day).needed;
      if (!need) continue;
      const eligible = drivers.filter((d) => {
        if (worked.has(d.id)) return false;
        if (future) {
          if (!(d.employment === "Active" || (d.employment === "Onboarding" && d.started! <= day))) return false;
          if (!placementOn(d, depot.id, day)) return false;
          const a = available.get(`${d.id}|${day}`);
          if (a === false) return false;
          if (a === undefined && (!d.days.includes(dow) || d.leave.has(day))) return false;
          return true;
        }
        if (!employedOn(d, day) || !placementOn(d, depot.id, day)) return false;
        if (!d.days.includes(dow) || d.leave.has(day)) return false;
        if ((weekCount.get(d.id) ?? 0) >= (isPeak(day) ? 6 : 5)) return false;
        return !rng.chance(d.sick);
      });
      let take = Math.min(need, Math.round(eligible.length * 0.94));
      if (rng.chance(0.25)) take -= 1;
      if (future && day > addDays(today, 0)) take = Math.min(take, need - (rng.chance(0.6) ? rng.int(1, 3) : 0));
      if (day >= addDays(thisMonday, 7) && rng.chance(0.5)) take -= rng.int(1, 3); // next week still being planned
      const home = (d: Driver) => (homeDepot(d) === depot.id ? 0 : 1);
      const chosen = eligible
        .map((d) => ({ d, k: home(d) * 2 + (weekCount.get(d.id) ?? 0) * 0.6 + rng.next() * 1.5 }))
        .sort((a, b) => a.k - b.k)
        .slice(0, Math.max(0, take))
        .map((x) => x.d);
      // Box truck drivers first on the box truck slots at Transmission.
      for (const d of chosen) {
        worked.add(d.id);
        weekCount.set(d.id, (weekCount.get(d.id) ?? 0) + 1);
        const place = placementOn(d, depot.id, day)!;
        const start = addMinutes(depot.start, rng.int(-1, 2) * 15);
        const dur = rng.int(32, 42) * 15;
        const breakMin = dur > 510 ? 45 : 30;
        const end = addMinutes(start, dur);
        const hours = round2((dur - breakMin) / 60);
        const parcelDay = depot.partner === "amazon" ? rng.int(140, 185) : depot.partner === "transmission" ? rng.int(80, 115) : rng.int(115, 160);
        const failed = Math.round(parcelDay * rng.float(0.01, 0.05));
        const s: Shift = {
          id: rng.uuid(),
          planId: null,
          driver: d,
          depot,
          day,
          start,
          end,
          breakMin,
          hours,
          route: place.route,
          boxTruck: d.boxTruck,
          stops: parcelDay,
          delivered: parcelDay - failed,
          pickups: depot.partner === "gls" ? rng.int(4, 18) : 0,
        };
        const inPlanning = day >= planStart;
        if (inPlanning) {
          planWeeksDone.add(week);
          s.planId = rng.uuid();
          const veh = vehicleOn(d, day);
          const r = rng.next();
          const status = future ? "planned" : r < 0.02 ? "no_show" : r < 0.035 ? "cancelled" : "confirmed";
          planRows.push({
            id: s.planId,
            day,
            depot_id: depot.id,
            driver_id: d.id,
            route: place.route,
            vehicle_id: veh?.vehicle ?? null,
            starts_at: depot.start,
            ends_at: depot.end,
            note: status === "no_show" ? "Did not show up, no call" : status === "cancelled" ? "Swapped with another driver" : rng.chance(0.03) ? "Training ride with new driver" : null,
            status,
            shift_id: status === "confirmed" ? s.id : null,
            created_at: ts(addDays(week, -3), "15:00"),
            updated_at: ts(addDays(week, -3), "15:30"),
          });
          if (status !== "confirmed") continue;
        }
        if (!future) shifts.push(s);
      }
    }
  }

  for (const s of shifts) {
    const planning = s.day >= planStart;
    t.add("shifts", {
      id: s.id,
      driver_id: s.driver.id,
      depot_id: s.depot.id,
      work_date: s.day,
      route: s.route,
      vehicle_class: s.boxTruck ? "Box truck" : "Van",
      starts_at: ts(s.day, s.start),
      ends_at: ts(s.day, s.end),
      break_minutes: s.breakMin,
      hours: s.hours,
      source: planning ? "Planning" : "Shiftbase",
      source_ref: planning ? s.planId : `SB${sbRef++}`,
      approved: s.day < addDays(today, -8) ? true : rng.chance(0.6),
      note: rng.chance(0.01) ? "Extra stops after sorting delay" : null,
    });
  }
  for (const row of planRows) t.add("plan_shifts", row);
  for (const week of [...planWeeksDone].sort()) {
    if (week > thisMonday) continue; // next week is not published yet
    t.add("plan_weeks", { week_start: week, published_at: ts(addDays(week, -3), "16:00"), published_by: "Jeroen Visser" });
  }

  // Timesheets for GLS Utrecht (the depot sends weekly hour sheets).
  const sheetWeeks = new Map<string, { d: Driver; week: string; hours: number[] }>();
  for (const s of shifts) {
    if (s.depot.id !== "gls-utr" || s.day < addDays(thisMonday, -70) || s.day >= thisMonday) continue;
    const week = mondayOf(s.day);
    const key = `${s.driver.id}|${week}`;
    const sheet = sheetWeeks.get(key) ?? { d: s.driver, week, hours: [0, 0, 0, 0, 0, 0, 0] };
    sheet.hours[weekday(s.day) - 1] = Math.round(s.hours * 2) / 2;
    sheetWeeks.set(key, sheet);
  }
  for (const sheet of sheetWeeks.values()) {
    const ok = sheet.week < addDays(thisMonday, -7);
    t.add("timesheets", { id: rng.uuid(), driver_id: sheet.d.id, depot_id: "gls-utr", week_start: sheet.week, hours: numerics(sheet.hours), approved: ok, approved_at: ok ? ts(addDays(sheet.week, 8), "11:00") : null });
  }

  // ── Partner work, statements, invoices ─────────────────────────────────
  const indexed = (rate: number, day: string) => round2(rate * (day >= "2026-01-01" ? 1.03 : 1));
  const revenue = new Map<string, number>(); // `${partner}|${month}`
  const addRevenue = (partner: string, day: string, amount: number) => {
    const key = `${partner}|${monthStart(day)}`;
    revenue.set(key, round2((revenue.get(key) ?? 0) + amount));
  };
  const statementMonths = new Set<string>();
  for (let m = 1; m <= 12; m++) statementMonths.add(monthStart(today, -m));
  const statementShifts = new Map<string, Shift[]>(); // `${partner}|${month}`
  const clusterWeeks = new Map<string, Set<string>>();
  let workRef = 0;

  for (const s of shifts) {
    const p = s.depot.partner;
    const base = { partner_id: p, depot_id: s.depot.id, work_date: s.day, route: s.route, driver_id: s.driver.id, driver_name: s.driver.full };
    if (p === "fedex") {
      const rate = indexed(31.5, s.day);
      const amount = round2(s.hours * rate);
      t.add("partner_work", { id: rng.uuid(), ...base, period_end: addDays(mondayOf(s.day), 6), activity: "Route", vehicle_class: "Van", starts_at: ts(s.day, s.start), ends_at: ts(s.day, s.end), break_minutes: s.breakMin, hours: s.hours, rate, amount, source: "FedEx settlement", source_ref: `FXS-${++workRef}` });
      t.add("partner_work", { id: rng.uuid(), ...base, activity: "Stop scans", stops: s.stops, stops_delivered: s.delivered, stops_billable: s.delivered, source: "FedEx stop scans", source_ref: `FXC-${++workRef}` });
      addRevenue(p, s.day, amount);
      const week = mondayOf(s.day);
      const set = clusterWeeks.get(week) ?? new Set();
      set.add(s.route);
      clusterWeeks.set(week, set);
    } else if (p === "transmission") {
      if (s.boxTruck) {
        const rate = indexed(41, s.day);
        const amount = round2(s.hours * rate);
        t.add("partner_work", { id: rng.uuid(), ...base, activity: "Box truck shift", vehicle_class: "Box truck", starts_at: ts(s.day, s.start), ends_at: ts(s.day, s.end), break_minutes: s.breakMin, hours: s.hours, rate, amount, source: "Transmission box trucks", source_ref: `TRB-${++workRef}` });
        addRevenue(p, s.day, amount);
      } else {
        const rate = indexed(4.2, s.day);
        const amount = round2(s.delivered * rate);
        t.add("partner_work", { id: rng.uuid(), ...base, activity: "Delivery route", vehicle_class: "Van", hours: s.hours, stops: s.stops, stops_delivered: s.delivered, stops_billable: s.delivered, quantity: s.delivered, rate, amount, source: "Transmission rides", source_ref: `TRR-${++workRef}` });
        addRevenue(p, s.day, amount);
      }
    } else if (p === "amazon") {
      const rate = indexed(272, s.day);
      t.add("partner_work", { id: rng.uuid(), ...base, activity: "Delivery block", vehicle_class: "Van", starts_at: ts(s.day, s.start), ends_at: ts(s.day, s.end), break_minutes: s.breakMin, hours: s.hours, stops: s.stops, stops_delivered: s.delivered, quantity: 1, rate, amount: rate, source: "Manual", source_ref: `AMZ-${++workRef}` });
      addRevenue(p, s.day, rate);
    } else {
      const month = monthStart(s.day);
      if (statementMonths.has(month)) {
        const key = `${p}|${month}`;
        const list = statementShifts.get(key) ?? [];
        list.push(s);
        statementShifts.set(key, list);
      } else {
        const perStop = indexed(p === "gls" ? 2.35 : 2.05, s.day);
        const amount = round2(s.delivered * perStop + (p === "gls" ? s.pickups * 1.1 : 35));
        t.add("partner_work", { id: rng.uuid(), ...base, activity: "Delivery route", vehicle_class: "Van", hours: s.hours, stops: s.stops, stops_delivered: s.delivered, stops_billable: s.delivered, quantity: s.delivered, rate: perStop, amount, source: "Manual", source_ref: `${p.toUpperCase()}-${++workRef}` });
        addRevenue(p, s.day, amount);
      }
    }
  }
  for (const [week, routes] of clusterWeeks) {
    const rate = indexed(14, week);
    const amount = round2(routes.size * rate * 5);
    t.add("partner_work", { id: rng.uuid(), partner_id: "fedex", depot_id: "fedex-ams", work_date: addDays(week, 4), period_end: addDays(week, 6), activity: "Cluster bonus", quantity: routes.size * 5, rate, amount, source: "FedEx cluster", source_ref: `FXCL-${week}`, note: `${routes.size} routes` });
    addRevenue("fedex", addDays(week, 4), amount);
  }

  // Partner statements (GLS and DPD pay by self-billing statement).
  type Desc = { description: string; unit: number; driver: number };
  const descs = (p: string, day: string): Desc[] =>
    p === "gls"
      ? [
          { description: "Stops delivered", unit: indexed(2.35, day), driver: 1.25 },
          { description: "Pickup stops", unit: 1.1, driver: 0.55 },
        ]
      : [
          { description: "Parcels delivered", unit: indexed(2.05, day), driver: 1.05 },
          { description: "Day fee", unit: 35, driver: 20 },
        ];
  const statements: { id: string; partner: string; month: string; total: number; incl: number; number: string; date: string }[] = [];
  for (const [key, list] of [...statementShifts].sort()) {
    const [p, month] = key.split("|");
    const id = rng.uuid();
    const number = `${p === "gls" ? "GLS" : "DPD"}-SB-${month.slice(0, 4)}${month.slice(5, 7)}-${rng.digits(3)}`;
    const date = addDays(monthEnd(month), rng.int(3, 8));
    const std = descs(p, month);
    // Routes: one per driver and route code in the month.
    const byRoute = new Map<string, Shift[]>();
    for (const s of list) {
      const k = `${s.driver.id}|${s.route}`;
      byRoute.set(k, [...(byRoute.get(k) ?? []), s]);
    }
    const overrides = new Map<string, number>(); // route position → driver multiplier
    let routePos = 0;
    let total = 0;
    const routeRows: Row[] = [];
    for (const [, rs] of [...byRoute].sort((a, b) => a[1][0].route.localeCompare(b[1][0].route))) {
      routePos++;
      const routeId = rng.uuid();
      const special = rng.chance(0.06);
      if (special) overrides.set(routeId, 1.12);
      let lineNo = 0;
      let routeAmount = 0;
      let pay = 0;
      for (const s of rs.sort((a, b) => a.day.localeCompare(b.day))) {
        const quantities = p === "gls" ? [s.delivered, s.pickups] : [s.delivered, 1];
        let shiftAmount = 0;
        std.forEach((ds, i) => {
          const q = quantities[i];
          if (!q) return;
          const driverRate = round2(ds.driver * (special ? 1.12 : 1));
          const amount = round2(q * ds.unit);
          t.add("partner_statement_lines", { id: rng.uuid(), route_id: routeId, position: ++lineNo, description: ds.description, line_date: s.day, quantity: q, unit_price: ds.unit, amount, driver_rate: driverRate });
          routeAmount += amount;
          shiftAmount += amount;
          pay += q * driverRate;
        });
        t.add("partner_work", { id: rng.uuid(), partner_id: p, depot_id: s.depot.id, work_date: s.day, period_end: monthEnd(month), route: s.route, driver_id: s.driver.id, driver_name: s.driver.full, activity: "Delivery route", vehicle_class: "Van", hours: s.hours, stops: s.stops, stops_delivered: s.delivered, stops_billable: s.delivered, quantity: s.delivered, rate: std[0].unit, amount: round2(shiftAmount), source: "Statement", source_ref: `ST-${++workRef}`, statement_id: id });
        addRevenue(p, s.day, round2(shiftAmount));
      }
      routeAmount = round2(routeAmount);
      total += routeAmount;
      const unmatched = month === monthStart(today, -1) && rng.chance(0.04);
      routeRows.push({ id: routeId, statement_id: id, position: routePos, code: rs[0].route, label: rs[0].depot.city, printed_subtotal: routeAmount, amount: routeAmount, driver_id: unmatched ? null : rs[0].driver.id, driver_pay: unmatched ? null : round2(pay) });
    }
    total = round2(total);
    const vat = round2(total * 0.21);
    t.add("partner_statements", {
      id,
      partner_id: p,
      partner_name: PARTNERS[p].name,
      invoice_number: number,
      invoice_date: date,
      period_start: month,
      period_end: monthEnd(month),
      currency: "EUR",
      total_excl_vat: total,
      vat_rate: 21,
      vat_amount: vat,
      total_incl_vat: round2(total + vat),
      notes: rng.chance(0.2) ? "Includes peak surcharge corrections" : null,
      file_path: `${month.slice(0, 4)}/${id}.pdf`,
      file_name: `${PARTNERS[p].name} statement ${monthLabelNl(month)}.pdf`,
      model: "demo-seed",
      created_at: ts(addDays(date, 1), "10:15"),
      updated_at: ts(addDays(date, 1), "10:15"),
      group_label: p === "gls" ? "Tour" : "Route",
    });
    for (const r of routeRows) t.add("partner_statement_routes", r);
    for (const ds of std) t.add("partner_statement_rates", { id: rng.uuid(), statement_id: id, route_id: null, description: ds.description, unit_price: ds.unit, driver_rate: ds.driver });
    for (const [routeId, mult] of overrides) {
      const ds = std[0];
      t.add("partner_statement_rates", { id: rng.uuid(), statement_id: id, route_id: routeId, description: ds.description, unit_price: ds.unit, driver_rate: round2(ds.driver * mult) });
    }
    statements.push({ id, partner: p, month, total, incl: round2(total + vat), number, date });
  }
  for (const p of ["gls", "dpd"]) {
    for (const ds of descs(p, today)) t.add("partner_driver_rates", { id: rng.uuid(), partner_id: p, description: ds.description, unit_price: ds.unit, driver_rate: ds.driver });
    const special = p === "gls" ? "A33" : "T214";
    const ds = descs(p, today)[0];
    t.add("partner_driver_rates", { id: rng.uuid(), partner_id: p, route_code: special, description: ds.description, unit_price: ds.unit, driver_rate: round2(ds.driver * 1.12) });
  }

  // Invoices: Team Cargo invoices Amazon, FedEx and Transmission monthly.
  type Invoice = { id: string; number: string; partner: string; month: string; amount: number; issued: string | null; due: string | null; paid: string | null; status: string };
  const invoices: Invoice[] = [];
  const seq = new Map<number, number>();
  for (let m = 24; m >= 0; m--) {
    const month = monthStart(today, -m);
    for (const p of ["amazon", "fedex", "transmission"]) {
      const amount = revenue.get(`${p}|${month}`);
      if (!amount) continue;
      const current = m === 0;
      const issued = current ? null : addDays(monthEnd(month), rng.int(2, 5));
      const y = year(issued ?? today);
      seq.set(y, (seq.get(y) ?? 0) + 1);
      const number = `TC-${y}-${String(seq.get(y)).padStart(4, "0")}`;
      const due = issued ? addDays(issued, 14) : null;
      let paid: string | null = null;
      let status = "draft";
      if (issued) {
        status = "sent";
        const late = p === "transmission" ? rng.int(5, 25) : rng.int(-4, 10);
        const pay = addDays(due!, late);
        const overdueOnPurpose = p === "transmission" && m === 2;
        if (pay < today && !overdueOnPurpose) {
          paid = pay;
          status = "paid";
        }
      }
      const inv = { id: rng.uuid(), number, partner: p, month, amount, issued, due, paid, status };
      invoices.push(inv);
      t.add("invoices", { id: inv.id, number, partner_id: p, period: monthLabel(month), amount, issued_on: issued, due_on: due, paid_on: paid, status });
    }
  }

  // ── Deductions (fines and damage on the drivers' vans) ─────────────────
  type Charge = { id: string; d: Driver; kind: string; day: string; amount: number; status: string; plate: string | null; ref: string };
  const charges: Charge[] = [];
  for (const d of drivers) {
    if (!d.started || d.employment === "Never started" || d.employment === "Onboarding") continue;
    for (let m = monthStart(maxDate(d.started, histStart)); m <= monthStart(d.left ?? today); m = monthStart(m, 1)) {
      const roll = rng.next();
      const kind = roll < 0.035 ? "Traffic fine" : roll < 0.045 ? "Damage" : roll < 0.05 ? "Equipment" : roll < 0.054 && d.left ? "Uniform" : null;
      if (!kind) continue;
      const day = minDate(addDays(m, rng.int(0, 27)), d.left ?? today);
      if (day > today) continue;
      // Drivers without their own van drive a shared van from their depot.
      const depotNow = d.placements.find((p) => p.start <= day && (!p.end || day <= p.end))?.depot;
      const shared = vehicles.filter((v) => v.depot === depotNow && v.cls !== "Car" && v.from <= day);
      const own = vehicleOn(d, day);
      const fallback = !own && shared.length ? rng.pick(shared) : undefined;
      const veh = own ?? (fallback ? { vehicle: fallback.id, plate: fallback.plate } : undefined);
      const amount = kind === "Traffic fine" ? rng.pick([109, 139, 180, 249, 289, 379]) : kind === "Damage" ? rng.pick([250, 350, 480, 750, 1200]) : kind === "Equipment" ? rng.pick([150, 350]) : rng.pick([45, 79.9, 119]);
      const age = daysBetween(day, today);
      const status = age < 20 ? (rng.chance(0.15) ? "Disputed" : "Open") : rng.chance(0.06) ? "Waived" : age < 120 && amount > 150 ? "Deducting" : rng.chance(0.04) ? "Disputed" : "Settled";
      const id = rng.uuid();
      const ref = kind === "Traffic fine" ? `CJIB ${rng.digits(4)} ${rng.digits(4)} ${rng.digits(4)} ${rng.digits(4)}` : `DMG-${year(day)}-${rng.digits(3)}`;
      t.add("driver_charges", {
        id,
        driver_id: d.id,
        kind,
        occurred_on: day,
        amount,
        description: kind === "Traffic fine" ? rng.pick(["Speeding 64 km/h in a 50 zone", "Red light", "Parking on the sidewalk", "Phone use while driving", "Speeding 112 km/h on the A10"]) : kind === "Damage" ? rng.pick(["Rear bumper damage while reversing", "Side mirror broken", "Scratch along the sliding door", "Dent in the roof from a low gate"]) : kind === "Equipment" ? rng.pick(["Scanner lost", "Scanner screen broken"]) : "Uniform not returned",
        location: kind === "Traffic fine" ? rng.pick(["Amsterdam, IJburglaan", "A10 Ring West", "Diemen, Weesperstraat", "Almere, Hogering", "Utrecht, Graadt van Roggenweg", "Haarlem, Schipholweg"]) : null,
        reference: ref,
        vehicle_id: kind === "Traffic fine" || kind === "Damage" ? veh?.vehicle ?? null : null,
        plate: kind === "Traffic fine" || kind === "Damage" ? veh?.plate ?? null : null,
        status,
        recorded_on: addDays(day, rng.int(3, 21)) > today ? today : addDays(day, rng.int(3, 21)),
        settled_on: status === "Settled" ? minDate(addDays(day, rng.int(40, 150)), today) : null,
      });
      charges.push({ id, d, kind, day, amount, status, plate: veh?.plate ?? null, ref });
    }
  }
  const chargePayments = new Map<string, number>(); // `${driver}|${month}|${kind}`
  for (const c of charges) {
    if (c.status !== "Settled" && c.status !== "Deducting") continue;
    let left = c.amount;
    let month = monthStart(addDays(c.day, 25));
    const last = monthStart(today);
    while (left > 0 && month <= last) {
      if (c.status === "Deducting" && month === last) break;
      const amount = round2(Math.min(left, c.amount > 400 ? 150 : left));
      t.add("driver_charge_payments", { id: rng.uuid(), charge_id: c.id, pay_month: month, amount, deducted_on: addDays(month, 24) <= today ? addDays(month, 24) : null });
      const key = `${c.d.id}|${month}|${c.kind}`;
      chargePayments.set(key, round2((chargePayments.get(key) ?? 0) + amount));
      left = round2(left - amount);
      month = monthStart(month, 1);
    }
  }

  // ── Leave ──────────────────────────────────────────────────────────────
  const leaveHours = new Map<string, number>(); // `${driver}|${month}`
  for (const d of drivers) {
    if (!d.started || d.employment === "Never started" || d.employment === "Onboarding") continue;
    const perDay = round2(d.hoursPerWeek / Math.max(3, d.days.filter((x) => x <= 5).length));
    const takenByYear = new Map<number, number>();
    for (const day of d.leave) {
      if (day < histStart || day > today || !employedOn(d, day) || !d.days.includes(weekday(day)) || HOLIDAYS.has(day)) continue;
      const key = `${d.id}|${monthStart(day)}`;
      leaveHours.set(key, round2((leaveHours.get(key) ?? 0) + perDay));
      takenByYear.set(year(day), (takenByYear.get(year(day)) ?? 0) + perDay);
    }
    for (const [key, hours] of leaveHours) {
      if (!key.startsWith(d.id)) continue;
      const month = key.split("|")[1];
      t.add("leave_taken", { id: rng.uuid(), driver_id: d.id, kind: "Holiday", month, payroll_run: 1, hours });
      if (rng.chance(0.08)) t.add("leave_taken", { id: rng.uuid(), driver_id: d.id, kind: "ATV", month, payroll_run: 1, hours: 8 });
    }
    let carry = 0;
    for (const y of [year(today) - 1, year(today)]) {
      const from = maxDate(d.started, `${y}-01-01`);
      const to = minDate(d.left ?? `${y}-12-31`, `${y}-12-31`);
      if (from > to) continue;
      const share = (daysBetween(from, to) + 1) / 365;
      const entitled = round2(d.hoursPerWeek * 4 * share);
      t.add("leave_balances", { id: rng.uuid(), driver_id: d.id, year: y, kind: "Holiday", entitled_hours: entitled, carried_over_hours: carry, adjustment_hours: rng.chance(0.05) ? 8 : 0, note: rng.chance(0.05) ? "Extra day for 5 years of service" : null });
      if (d.hoursPerWeek >= 38) t.add("leave_balances", { id: rng.uuid(), driver_id: d.id, year: y, kind: "ATV", entitled_hours: round2(24 * share) });
      carry = Math.min(40, Math.max(0, round2(entitled - (takenByYear.get(y) ?? 0))));
    }
  }

  // ── Payroll (ADP periods per month) ────────────────────────────────────
  const periodIds = new Map<string, string>();
  for (let m = 24; m >= 0; m--) {
    const month = monthStart(today, -m);
    const id = rng.uuid();
    periodIds.set(month, id);
    t.add("payroll_periods", {
      id,
      employer: "Team Cargo",
      adp_client_number: "204518",
      year: year(month),
      period: Number(month.slice(5, 7)),
      starts_on: month,
      ends_on: monthEnd(month),
      status: m === 0 ? "Open" : m === 1 ? "Exported" : "Closed",
      exported_at: m === 0 ? null : ts(addDays(monthEnd(month), 3), "14:00"),
    });
  }
  type Pay = { hours: number; sat: number; sun: number; late: number; early: number; days: number };
  const pay = new Map<string, Pay>();
  const wageMonth = new Map<string, number>();
  for (const s of shifts) {
    const month = monthStart(s.day);
    const key = `${s.driver.id}|${month}`;
    const p = pay.get(key) ?? { hours: 0, sat: 0, sun: 0, late: 0, early: 0, days: 0 };
    p.hours += s.hours;
    p.days++;
    if (weekday(s.day) === 6) p.sat += s.hours;
    if (weekday(s.day) === 7) p.sun += s.hours;
    if (s.end > "18:00") p.late++;
    else p.early++;
    pay.set(key, p);
    wageMonth.set(month, (wageMonth.get(month) ?? 0) + s.hours);
  }
  const driverById = new Map(drivers.map((d) => [d.id, d]));
  for (const [key, p] of pay) {
    const [driverId, month] = key.split("|");
    const d = driverById.get(driverId)!;
    const period = periodIds.get(month);
    if (!period) continue;
    const src = month === monthStart(today) ? "Shiftbase" : "ADP template";
    const contract = round2(d.hoursPerWeek * 4.33);
    const line = (pay_code: string, quantity: number | null, amount: number | null, source = src) => {
      if (!quantity && !amount) return;
      t.add("payroll_lines", { id: rng.uuid(), period_id: period, driver_id: driverId, pay_code, quantity: quantity === null ? null : round2(quantity), amount: amount === null ? null : round2(amount), source });
    };
    line("V160", Math.min(p.hours, contract), null);
    line("V161", Math.max(0, p.hours - contract), null);
    line("VU05", p.sat, null);
    line("VU06", p.sun, null);
    line("VU07", p.late, null);
    line("VU08", p.early, null);
    line("WORKED-DAYS", p.days, null);
    line("VU00", leaveHours.get(key) ?? 0, null);
    line("VM00", null, chargePayments.get(`${driverId}|${month}|Traffic fine`) ?? 0, "Charges");
    line("VM01", null, chargePayments.get(`${driverId}|${month}|Uniform`) ?? 0, "Charges");
    line("VM02", null, chargePayments.get(`${driverId}|${month}|Equipment`) ?? 0, "Charges");
  }

  // ── Bank (one current account, running balance) ────────────────────────
  type Tx = { day: string; amount: number; description: string; partner?: string; invoice?: string; periodEnd?: string; savings?: boolean };
  const txs: Tx[] = [];
  for (const inv of invoices) if (inv.paid) txs.push({ day: inv.paid, amount: round2(inv.amount * 1.21), description: `${PARTNERS[inv.partner].name} betaling ${inv.number}`, partner: inv.partner, invoice: inv.id, periodEnd: monthEnd(inv.month) });
  for (const st of statements) {
    const day = addDays(st.date, rng.int(10, 16));
    if (day < today) txs.push({ day, amount: st.incl, description: `${PARTNERS[st.partner].name} self-billing ${st.number}`, partner: st.partner, periodEnd: monthEnd(st.month) });
  }
  for (let m = 24; m >= 1; m--) {
    const month = monthStart(today, -m);
    for (const p of ["gls", "dpd"]) {
      if (statementMonths.has(month)) continue;
      const amount = revenue.get(`${p}|${month}`);
      if (amount) txs.push({ day: addDays(monthEnd(month), rng.int(14, 20)), amount: round2(amount * 1.21), description: `${PARTNERS[p].name} self-billing ${monthLabelNl(month)}`, partner: p, periodEnd: monthEnd(month) });
    }
  }
  const vansActive = (month: string) => vehicles.filter((v) => v.cls !== "Car" && v.from <= monthEnd(month)).length;
  for (let m = 24; m >= 0; m--) {
    const month = monthStart(today, -m);
    const label = monthLabelNl(month);
    const hours = wageMonth.get(month) ?? 0;
    const atDay = (n: number) => addDays(month, n - 1);
    const push = (day: string, amount: number, description: string) => {
      if (day <= today && day >= histStart) txs.push({ day, amount: round2(amount), description });
    };
    push(atDay(24), -hours * 16.9, `Netto lonen ${label}`);
    push(addDays(monthEnd(month), 28), -hours * 7.2, `Belastingdienst loonheffing ${label}`);
    push(atDay(27), -hours * 2.6, `Pensioenfonds Vervoer premie ${label}`);
    push(atDay(1), -vansActive(month) * 560, `VanLease Holland termijn ${label}`);
    push(atDay(3), -4 * 1050, `Huurbus Noord huur ${label}`);
    push(atDay(2), -3850, `Kantoorhuur Poortland ${label}`);
    push(atDay(5), -2650, `Huisvesting Almere-Haven en Zaandam ${label}`);
    push(atDay(8), -1890, `Fleet Verzekeringen premie ${label}`);
    push(atDay(10), -640, `Software: planning en HR ${label}`);
    push(atDay(12), -310, `Telefonie en data ${label}`);
    push(atDay(28), -42.5, `Bankkosten ${label}`);
    for (let w = 0; w < 4; w++) push(atDay(4 + w * 7), -vansActive(month) * rng.float(78, 98), `Brandstofpas NL week ${w + 1} ${label}`);
    if (Number(month.slice(5, 7)) % 3 === 1) {
      const quarterRevenue = [1, 2, 3].reduce((n, k) => n + ["amazon", "dpd", "fedex", "gls", "transmission"].reduce((a, p) => a + (revenue.get(`${p}|${monthStart(month, -k)}`) ?? 0), 0), 0);
      push(atDay(25), -quarterRevenue * 0.21 * 0.8, `Belastingdienst omzetbelasting Q${Math.ceil(Number(monthStart(month, -1).slice(5, 7)) / 3)}`);
      push(atDay(15), -1450, `Accountantskantoor kwartaal`);
    }
  }
  // Partners paying for the month before the seeded history starts.
  const before = monthLabelNl(monthStart(histStart, -1));
  for (const p of Object.keys(PARTNERS)) {
    const amount = revenue.get(`${p}|${histStart}`);
    if (amount) txs.push({ day: addDays(histStart, rng.int(8, 18)), amount: round2(amount * 1.21), description: `${PARTNERS[p].name} betaling ${before}`, partner: p });
  }
  for (const c of charges) {
    const fineDay = addDays(c.day, rng.int(20, 40));
    const repairDay = addDays(c.day, rng.int(7, 30));
    if (c.kind === "Traffic fine" && fineDay <= today) txs.push({ day: fineDay, amount: -c.amount, description: `CJIB ${c.ref.slice(5)} kenteken ${c.plate ?? "onbekend"}` });
    if (c.kind === "Damage" && c.amount >= 480 && repairDay <= today) txs.push({ day: repairDay, amount: -round2(c.amount * 1.4), description: `Garage Schadeherstel ${c.plate ?? ""} ${c.ref}`.trim() });
  }
  txs.sort((a, b) => (a.day === b.day ? b.amount - a.amount : a.day.localeCompare(b.day)));
  let balance = 236_400;
  const account = "5550123456";
  const savingsAccount = "5550987654";
  let savings = 250_000;
  const refs = new Set<string>();
  // Surplus above about € 380k goes to the savings account at month end.
  const withSavings: Tx[] = [];
  let running = balance;
  for (const tx of txs) {
    const last = withSavings[withSavings.length - 1];
    if (last && tx.day.slice(0, 7) !== last.day.slice(0, 7) && running > 380_000) {
      const amount = -Math.floor((running - 260_000) / 10_000) * 10_000;
      withSavings.push({ day: monthEnd(last.day), amount, description: "Overboeking naar spaarrekening", savings: true });
      running += amount;
    }
    withSavings.push(tx);
    running += tx.amount;
  }
  for (const tx of withSavings) {
    const before = round2(balance);
    balance = round2(balance + tx.amount);
    let ref = `${account}|${tx.day}|${tx.amount.toFixed(2)}|${balance.toFixed(2)}`;
    while (refs.has(ref)) ref += "+";
    refs.add(ref);
    t.add("bank_transactions", { id: rng.uuid(), account, currency: "EUR", booked_on: tx.day, value_on: tx.day, amount: tx.amount, balance_before: before, balance_after: balance, description: tx.description, partner_id: tx.partner ?? null, invoice_id: tx.invoice ?? null, period_end: tx.periodEnd ?? null, source_ref: ref });
    if (tx.savings) {
      const savedBefore = savings;
      savings = round2(savings - tx.amount);
      t.add("bank_transactions", { id: rng.uuid(), account: savingsAccount, currency: "EUR", booked_on: tx.day, value_on: tx.day, amount: -tx.amount, balance_before: savedBefore, balance_after: savings, description: "Overboeking van betaalrekening", source_ref: `${savingsAccount}|${tx.day}|${(-tx.amount).toFixed(2)}|${savings.toFixed(2)}` });
    }
  }

  // ── Applications ───────────────────────────────────────────────────────
  const applicants: string[] = [];
  for (let i = 0; i < 48; i++) {
    const nat = rng.weighted(NATIONALITIES, (x) => x.weight);
    const applicant = `${rng.pick(nat.first)} ${rng.pick(nat.last)}`;
    applicants.push(applicant);
    const created = addDays(today, -rng.int(0, 100));
    const age = daysBetween(created, today);
    const state = age < 12 ? (rng.chance(0.75) ? "new" : "invited") : rng.chance(0.6) ? "invited" : "declined";
    t.add("applications", {
      id: rng.uuid(),
      full_name: applicant,
      source: rng.pick(APPLICATION_SOURCES),
      licences: rng.chance(0.15) ? "B, C" : "B",
      experience: rng.pick(["2 years parcel delivery", "Courier for a supermarket, 1 year", "No delivery experience, warehouse work", "5 years van driver", "Taxi driver, 3 years", "Delivered for another subcontractor, 18 months"]),
      languages: nat.languages,
      area: rng.pick(["Amsterdam-Noord", "Almere", "Zaandam", "Utrecht", "Hoofddorp", "Diemen", "Purmerend", "Amsterdam-West"]),
      note: rng.chance(0.3) ? rng.pick(["Can start next month", "Asked about part-time", "Referred by a current driver", "Needs housing", "Prefers early shifts"]) : null,
      state,
      created_at: ts(created, `${rng.int(8, 21)}:${String(rng.int(0, 59)).padStart(2, "0")}`),
    });
  }

  // ── Audit log: what the demo team did over the last six weeks ──────────
  const recent = drivers.filter((d) => d.employment === "Active" || d.employment === "Onboarding");
  for (let day = addDays(today, -42); day <= today; day = addDays(day, 1)) {
    const dow = weekday(day);
    if (dow === 7) continue;
    for (const m of TEAM) {
      if (dow === 6 && m.email !== "jeroen@teamcargo.nl") continue;
      if (!rng.chance(0.85)) continue;
      const at = (h: number) => ts(day, `${String(h).padStart(2, "0")}:${String(rng.int(0, 59)).padStart(2, "0")}`);
      const log = (row: Row) => t.add("audit_log", { actor_email: m.email, actor_name: m.name, actor_role: m.role, ...row });
      log({ at: at(rng.int(7, 9)), action: "EVENT", table_name: "session", event: rng.chance(0.03) ? "mfa_failed" : "signed_in", subject: m.email });
      const d = rng.pick(recent);
      if (m.email === "jeroen@teamcargo.nl") {
        log({ at: at(10), action: "UPDATE", table_name: "plan_shifts", record_id: rng.uuid(), subject: d.full, changes: json({ route: { from: null, to: d.placements[0]?.route ?? null } }) });
        if (dow === 4) log({ at: at(16), action: "INSERT", table_name: "plan_shifts", subject: `Week of ${addDays(mondayOf(day), 7)}`, row_count: rng.int(250, 340), changes: json({ first: { day: addDays(mondayOf(day), 7), driver_id: d.id } }) });
        if (dow === 5) log({ at: at(15), action: "UPDATE", table_name: "plan_weeks", record_id: addDays(mondayOf(day), 3), subject: `Week of ${addDays(mondayOf(day), 3)}`, changes: json({ published_at: { from: null, to: `${day}T15:00:00Z` } }) });
      } else if (m.email === "fleur@teamcargo.nl" || m.email === "lisa@teamcargo.nl") {
        log({ at: at(11), action: "UPDATE", table_name: "applications", record_id: rng.uuid(), subject: rng.pick(applicants), changes: json({ state: { from: "new", to: rng.chance(0.7) ? "invited" : "declined" } }) });
        if (rng.chance(0.5)) log({ at: at(13), action: "INSERT", table_name: "driver_documents", record_id: rng.uuid(), subject: d.full, changes: json({ doc_type: rng.pick(["Driving licence", "ID card", "VOG certificate"]), uploaded: true }) });
        if (rng.chance(0.2)) log({ at: at(14), action: "EVENT", table_name: "session", event: "opened_file", subject: `${d.full} · Driving licence` });
      } else if (m.email === "thomas@teamcargo.nl") {
        const inv = rng.pick(invoices.filter((i) => i.paid && i.paid >= addDays(today, -60)).concat(invoices.slice(-3)));
        log({ at: at(10), action: "UPDATE", table_name: "invoices", record_id: inv.id, subject: inv.number, changes: json({ status: { from: "sent", to: "paid" } }) });
        if (rng.chance(0.4)) log({ at: at(12), action: "VIEW", table_name: "driver_private", record_id: d.id, subject: d.full, changes: json({ field: rng.pick(["iban", "bsn"]) }) });
        if (rng.chance(0.25)) log({ at: at(15), action: "INSERT", table_name: "driver_charges", record_id: rng.uuid(), subject: d.full, changes: json({ kind: "Traffic fine", amount: rng.pick([109, 139, 249]), status: "Open" }) });
      } else {
        if (rng.chance(0.3)) log({ at: at(9), action: "UPDATE", table_name: "drivers", record_id: d.id, subject: d.full, changes: json({ status: { from: "Available", to: "Working" } }) });
        if (rng.chance(0.1)) log({ at: at(16), action: "UPDATE", table_name: "partners", record_id: "fedex", subject: "FedEx", changes: json({ contract_renews_on: { from: null, to: addDays(today, 45) } }) });
      }
      if (rng.chance(0.4)) log({ at: at(17), action: "EVENT", table_name: "session", event: "signed_out", subject: m.email });
    }
  }

  // Partner details, and the demo team's last activity (updates, not inserts).
  const updates: string[] = [];
  for (const [id, p] of Object.entries(PARTNERS)) updates.push(`update public.partners set account_manager = '${p.manager}', contract_renews_on = '${addDays(today, p.renews)}' where id = '${id}';`);
  for (const m of TEAM) updates.push(`update public.team_members set mfa = true, last_active_at = now() - interval '${rng.int(1, 300)} minutes' where email = '${m.email}';`);
  const summary: Record<string, number> = {};
  for (const [table, rows] of t.rows) summary[table] = rows.length;
  const lowest = Math.min(...(t.rows.get("bank_transactions") ?? []).filter((r) => r.account === "5550123456").map((r) => Number(r.balance_after)));
  return { tables: t, summary, updates: updates.join("\n"), lowestBalance: lowest };
}
