/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { may } from "@/lib/access";
import { addDays, daysBetween, eur, fmtDate, fmtDayMonth, fmtWeekdayDay, initials, todayIso, weekday } from "@/lib/dates";
import { docLabel } from "@/lib/documents";
import { fetchAll, fetchAllParallel } from "@/lib/fetch-all";
import { requireUser } from "@/lib/supabase/server";
import type { DocKind, ExpiringData, ExpiringDoc } from "./expiring";
import type { Bucket, Count, DashboardData, Insight, Kpi, PartnerShare, RangeKey, RangeStats, RouteRow, Series, Snapshot } from "./types";

// ── Calendar helpers ──────────────────────────────────────────────────────

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS: Record<string, string> = {
  Sun: "Sunday",
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
};
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** "2026-12-01" shifted by `n` months, always the first of the month. */
function monthStart(iso: string, n = 0) {
  const total = +iso.slice(0, 4) * 12 + (+iso.slice(5, 7) - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}-01`;
}
const monthEnd = (iso: string) => addDays(monthStart(iso, 1), -1);
const monthsBetween = (a: string, b: string) => +b.slice(0, 4) * 12 + +b.slice(5, 7) - (+a.slice(0, 4) * 12 + +a.slice(5, 7));
/** `iso` moved by `n` months, kept inside the target month (31 Mar − 1 month → 28 Feb). */
function addMonths(iso: string, n: number) {
  const first = monthStart(iso, n);
  const day = Math.min(+iso.slice(8, 10), +monthEnd(first).slice(8, 10));
  return `${first.slice(0, 8)}${String(day).padStart(2, "0")}`;
}
const monthName = (iso: string) => MONTHS[+iso.slice(5, 7) - 1];
/** "FRIDAY 4 DECEMBER 2026" */
const longDate = (iso: string) => `${WEEKDAYS[weekday(iso)]} ${+iso.slice(8, 10)} ${monthName(iso)} ${iso.slice(0, 4)}`.toUpperCase();
const min = (a: string, b: string) => (a < b ? a : b);

// ── Periods ───────────────────────────────────────────────────────────────

type Kind = "day" | "week" | "month";
type Win = { from: string; to: string };
type Spec = {
  key: RangeKey;
  kind: Kind;
  label: string;
  compare: string;
  cur: Win;
  prev: Win;
  /** Days in the current window. */
  days: number;
  buckets: (Win & Bucket)[];
  prevBuckets: Win[];
};

function makeSpec(key: RangeKey, today: string): Spec {
  if (key === "12m") {
    const months = Array.from({ length: 12 }, (_, i) => monthStart(today, i - 11));
    const prevTo = addMonths(today, -12);
    const buckets = months.map((m) => ({
      from: m,
      to: min(monthEnd(m), today),
      label: `${monthName(m)} ${m.slice(0, 4)}`,
      short: monthName(m).slice(0, 3),
      partial: monthEnd(m) > today,
    }));
    const prevBuckets = months.map((m) => {
      const p = monthStart(m, -12);
      return { from: p, to: min(monthEnd(p), prevTo) };
    });
    const cur = { from: months[0], to: today };
    return {
      key,
      kind: "month",
      label: "Last 12 months",
      compare: "the 12 months before",
      cur,
      prev: { from: monthStart(today, -23), to: prevTo },
      days: daysBetween(cur.from, cur.to) + 1,
      buckets,
      prevBuckets,
    };
  }
  const daily = key === "30d";
  const days = daily ? 30 : 91; // 13 whole weeks
  const step = daily ? 1 : 7;
  const from = addDays(today, -(days - 1));
  const buckets = Array.from({ length: days / step }, (_, i) => {
    const a = addDays(from, i * step);
    const b = addDays(a, step - 1);
    return daily
      ? { from: a, to: b, label: fmtWeekdayDay(a), short: String(+a.slice(8, 10)) }
      : { from: a, to: b, label: `${fmtDayMonth(a)} – ${fmtDayMonth(b)}`, short: fmtDayMonth(a) };
  });
  return {
    key,
    kind: daily ? "day" : "week",
    label: daily ? "Last 30 days" : "Last 90 days",
    compare: daily ? "the 30 days before" : "the 90 days before",
    cur: { from, to: today },
    prev: { from: addDays(from, -days), to: addDays(from, -1) },
    days,
    buckets,
    prevBuckets: buckets.map((b) => ({ from: addDays(b.from, -days), to: addDays(b.to, -days) })),
  };
}

/** Which bucket a date falls in, or -1 outside the buckets. */
function indexer(kind: Kind, buckets: Win[]) {
  const from = buckets[0].from;
  const to = buckets[buckets.length - 1].to;
  return (d: string) => {
    if (d < from || d > to) return -1;
    if (kind === "day") return daysBetween(from, d);
    if (kind === "week") return Math.floor(daysBetween(from, d) / 7);
    return monthsBetween(from, d);
  };
}

const zeros = (n: number) => Array.from({ length: n }, () => 0);
const round = (n: number, d = 0) => Number(n.toFixed(d));

/** Sums `value` per bucket for the current and the previous period. */
function series<T>(rows: T[], date: (r: T) => string | null, value: (r: T) => number, s: Spec): Series {
  const n = s.buckets.length;
  const cur = zeros(n);
  const prev = zeros(n);
  const ci = indexer(s.kind, s.buckets);
  const pi = indexer(s.kind, s.prevBuckets);
  for (const r of rows) {
    const d = date(r);
    if (!d) continue;
    const v = value(r);
    const i = ci(d);
    if (i >= 0) cur[i] += v;
    else {
      const j = pi(d);
      if (j >= 0) prev[j] += v;
    }
  }
  const sum = (a: number[]) => a.reduce((t, v) => t + v, 0);
  return {
    cur: cur.map((v) => round(v, 2)),
    prev: prev.map((v) => round(v, 2)),
    total: round(sum(cur), 2),
    prevTotal: round(sum(prev), 2),
  };
}

const inWin = (d: string | null, w: Win) => d !== null && d >= w.from && d <= w.to;

/** Distinct values of `key` in a window, and per bucket. */
function distinct<T>(rows: T[], date: (r: T) => string, key: (r: T) => string, s: Spec) {
  const ci = indexer(s.kind, s.buckets);
  const per = s.buckets.map(() => new Set<string>());
  const cur = new Set<string>();
  const prev = new Set<string>();
  for (const r of rows) {
    const d = date(r);
    const i = ci(d);
    if (i >= 0) {
      per[i].add(key(r));
      cur.add(key(r));
    } else if (inWin(d, s.prev)) prev.add(key(r));
  }
  return { cur: cur.size, prev: prev.size, spark: per.map((x) => x.size) };
}

function countBy<T>(rows: T[], key: (r: T) => string | null): Count[] {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = key(r);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].map(([k, count]) => ({ key: k, count })).sort((a, b) => b.count - a.count);
}

// ── Words ─────────────────────────────────────────────────────────────────

const int = (n: number) => Math.round(n).toLocaleString("en-US");
const plural = (n: number, one: string, many: string) => `${int(n)} ${Math.round(n) === 1 ? one : many}`;
const pct = (share: number) => `${Math.round(share * 100)}%`;
const change = (cur: number, prev: number) => (prev > 0 ? (cur - prev) / prev : null);
/** "up 12%" / "down 4%" / "level", for a change against the previous period. */
const trend = (p: number) => (Math.abs(p) < 0.005 ? "level" : `${p > 0 ? "up" : "down"} ${pct(Math.abs(p))}`);
/** "**up 12%** on the 90 days before" / "about the same as the 90 days before". */
const against = (p: number, compare: string) => (Math.abs(p) < 0.005 ? `about the same as ${compare}` : `**${trend(p)}** on ${compare}`);
const tone = (p: number): Insight["tone"] => (Math.abs(p) < 0.005 ? "info" : p > 0 ? "up" : "down");
const signedInt = (n: number) => (n > 0 ? `+${int(n)}` : n < 0 ? `−${int(-n)}` : "0");
const signedEur = (n: number) => (n > 0 ? `+${eur(n)}` : eur(n));

const KIND_PLURAL: Record<string, string> = {
  "Traffic fine": "Traffic fines",
  Damage: "Damage charges",
  Equipment: "Equipment charges",
  Uniform: "Uniform charges",
  Other: "Other charges",
};

// ── Rows ──────────────────────────────────────────────────────────────────

type WorkRow = {
  work_date: string;
  partner_id: string;
  route: string | null;
  amount: number | string | null;
  stops_delivered: number | null;
};
type ShiftRow = { work_date: string; hours: number | string | null; approved: boolean; driver_id: string };
type DriverRow = {
  id: string;
  status: string;
  employment: string;
  started_on: string | null;
  left_on: string | null;
  licences: string | null;
};
type PlacementRow = { starts_on: string };
type ChargeRow = { id: string; driver_id: string; kind: string; amount: number | string; status: string; occurred_on: string };
type PaymentRow = { charge_id: string; pay_month: string; deducted_on: string | null; amount: number | string };
type BankRow = { booked_on: string; amount: number | string };
type VehicleRow = { id: string; vehicle_class: string | null; ownership: string | null; apk_expires_on: string | null; status: string };
type AssignmentRow = { vehicle_id: string };
type DocRow = { expires_on: string | null; uploaded: boolean; driver: { employment: string } | null };
type PartnerRow = { id: string; name: string };
type ExpiringRow = {
  id: string;
  doc_type: string;
  expires_on: string;
  renewal_requested_at: string | null;
  driver: { full_name: string } | null;
  partner: { name: string } | null;
};

const KIND: Record<string, DocKind> = {
  "Residence permit": "permit",
  "Driving licence": "licence",
  "VOG certificate": "vog",
  "ID card": "id",
  "BSN registration": "id",
  "KIWA statement": "vog",
  "NIWO certificate": "vog",
  "Dangerous goods training": "vog",
  "Partner badge": "id",
};
const EXPIRY_WINDOW = 30;
const EMPLOYED = new Set(["Onboarding", "Active"]);
const OPEN_CHARGE = new Set(["Open", "Deducting", "Disputed"]);

const n = (v: number | string | null | undefined) => Number(v ?? 0) || 0;
const when = <T>(ok: boolean, load: () => PromiseLike<T[]>): Promise<T[]> => (ok ? Promise.resolve(load()) : Promise.resolve([]));
function rowsOf<T>(res: { data: unknown; error: { message: string } | null }, what: string): T[] {
  if (res.error) throw new Error(`Could not load ${what}: ${res.error.message}`);
  return (res.data ?? []) as T[];
}

// ── Loader ────────────────────────────────────────────────────────────────

/** Everything the Dashboard shows, read as the signed-in user, for each period. */
export async function loadDashboard(): Promise<DashboardData> {
  const { supabase, user } = await requireUser();
  const today = todayIso();
  const now = new Date();
  const see = {
    work: may(user, "partner_work"),
    hours: may(user, "hours"),
    drivers: may(user, "drivers"),
    placements: may(user, "placements"),
    charges: may(user, "deductions"),
    bank: may(user, "bank"),
    fleet: may(user, "fleet"),
    documents: may(user, "documents"),
  };
  const specs = (["30d", "90d", "12m"] as const).map((k) => makeSpec(k, today));
  const start = specs.reduce((a, s) => min(a, s.prev.from), today);

  const [work, shifts, drivers, placements, charges, payments, bank, bankLast, vehicles, assignments, docs, partners, expiringRows] =
    await Promise.all([
      when<WorkRow>(see.work, () =>
        fetchAllParallel(
          (a, b) =>
            supabase
              .from("partner_work")
              .select("work_date, partner_id, route, amount, stops_delivered", { count: "exact" })
              .gte("work_date", start)
              .lte("work_date", today)
              .order("id")
              .range(a, b),
          "partner work",
        ),
      ),
      when<ShiftRow>(see.hours, () =>
        fetchAllParallel(
          (a, b) =>
            supabase
              .from("shifts")
              .select("work_date, hours, approved, driver_id", { count: "exact" })
              .gte("work_date", start)
              .lte("work_date", today)
              .order("id")
              .range(a, b),
          "hours",
        ),
      ),
      when<DriverRow>(see.drivers, () =>
        fetchAll(
          (a, b) => supabase.from("drivers").select("id, status, employment, started_on, left_on, licences").order("id").range(a, b),
          "drivers",
        ),
      ),
      when<PlacementRow>(see.placements, () =>
        fetchAll(
          (a, b) => supabase.from("placements").select("starts_on").gte("starts_on", start).lte("starts_on", today).order("id").range(a, b),
          "placements",
        ),
      ),
      when<ChargeRow>(see.charges, () =>
        fetchAll(
          (a, b) => supabase.from("driver_charges").select("id, driver_id, kind, amount, status, occurred_on").order("id").range(a, b),
          "deductions",
        ),
      ),
      when<PaymentRow>(see.charges, () =>
        fetchAll(
          (a, b) => supabase.from("driver_charge_payments").select("charge_id, pay_month, deducted_on, amount").order("id").range(a, b),
          "deduction payments",
        ),
      ),
      when<BankRow>(see.bank, () =>
        fetchAllParallel(
          (a, b) =>
            supabase
              .from("bank_transactions")
              .select("booked_on, amount", { count: "exact" })
              .gte("booked_on", start)
              .lte("booked_on", today)
              .order("id")
              .range(a, b),
          "bank transactions",
        ),
      ),
      when<{ booked_on: string }>(see.bank, async () =>
        rowsOf(
          await supabase
            .from("bank_transactions")
            .select("booked_on")
            .lte("booked_on", today)
            .order("booked_on", { ascending: false })
            .limit(1),
          "bank transactions",
        ),
      ),
      when<VehicleRow>(see.fleet, () =>
        fetchAll(
          (a, b) => supabase.from("vehicles").select("id, vehicle_class, ownership, apk_expires_on, status").order("id").range(a, b),
          "vehicles",
        ),
      ),
      when<AssignmentRow>(see.fleet, () =>
        fetchAll(
          (a, b) =>
            supabase
              .from("vehicle_assignments")
              .select("vehicle_id")
              .lte("starts_on", today)
              .or(`ends_on.is.null,ends_on.gte.${today}`)
              .order("id")
              .range(a, b),
          "vehicle assignments",
        ),
      ),
      when<DocRow>(see.documents, () =>
        fetchAll(
          (a, b) => supabase.from("driver_documents").select("expires_on, uploaded, driver:drivers(employment)").order("id").range(a, b),
          "documents",
        ),
      ),
      when<PartnerRow>(see.work, async () => rowsOf(await supabase.from("partners").select("id, name").order("sort"), "partners")),
      when<ExpiringRow>(see.documents, async () =>
        rowsOf(
          await supabase
            .from("driver_documents")
            .select("id, doc_type, expires_on, renewal_requested_at, driver:drivers(full_name), partner:partners(name)")
            .eq("uploaded", true)
            .gte("expires_on", today)
            .lte("expires_on", addDays(today, EXPIRY_WINDOW))
            .order("expires_on"),
          "expiring documents",
        ),
      ),
    ]);

  // ── Snapshot: today's state ──
  const latest = <T>(rows: T[], date: (r: T) => string) =>
    rows.reduce<string | null>((m, r) => (m === null || date(r) > m ? date(r) : m), null);
  const lastWork = see.work ? latest(work, (r) => r.work_date) : null;
  const lastShift = see.hours ? latest(shifts, (r) => r.work_date) : null;
  const lastBank = bankLast[0]?.booked_on ?? null;

  const snapshot: Snapshot = {
    freshness: {
      work: lastWork ? fmtDate(lastWork) : undefined,
      hours: lastShift ? fmtDate(lastShift) : undefined,
      bank: lastBank ? fmtDate(lastBank) : undefined,
    },
  };

  const employed = drivers.filter((d) => EMPLOYED.has(d.employment));
  if (see.drivers) {
    snapshot.workforce = {
      status: ["Working", "Starting", "Available", "On leave"].map((k) => ({
        key: k,
        count: employed.filter((d) => d.status === k).length,
      })),
      employment: ["Onboarding", "Active", "Offboarded", "Never started"].map((k) => ({
        key: k,
        count: drivers.filter((d) => d.employment === k).length,
      })),
      licences: employed
        .flatMap((d) =>
          (d.licences ?? "")
            .split(/[,;/\s]+/)
            .map((l) => l.trim().toUpperCase())
            .filter(Boolean),
        )
        .reduce<Count[]>((acc, l) => {
          const hit = acc.find((c) => c.key === l);
          if (hit) hit.count++;
          else acc.push({ key: l, count: 1 });
          return acc;
        }, [])
        .sort((a, b) => b.count - a.count)
        .slice(0, 6),
      employed: employed.length,
    };
  }

  if (see.documents) {
    const soonTo = addDays(today, EXPIRY_WINDOW);
    const mine = docs.filter((d) => !d.driver || EMPLOYED.has(d.driver.employment));
    const missing = mine.filter((d) => !d.uploaded).length;
    const up = mine.filter((d) => d.uploaded);
    const expired = up.filter((d) => d.expires_on !== null && d.expires_on < today).length;
    const soon = up.filter((d) => d.expires_on !== null && d.expires_on >= today && d.expires_on <= soonTo).length;
    snapshot.documents = { valid: up.length - expired - soon, soon, expired, missing };
  }

  if (see.fleet) {
    const active = vehicles.filter((v) => v.status === "Active");
    const ids = new Set(active.map((v) => v.id));
    const soonTo = addDays(today, EXPIRY_WINDOW);
    snapshot.fleet = {
      active: active.length,
      byClass: countBy(active, (v) => v.vehicle_class ?? "Other"),
      byOwnership: countBy(active, (v) => v.ownership ?? "Unknown"),
      assigned: new Set(assignments.map((a) => a.vehicle_id).filter((id) => ids.has(id))).size,
      apkExpired: active.filter((v) => v.apk_expires_on !== null && v.apk_expires_on < today).length,
      apkSoon: active.filter((v) => v.apk_expires_on !== null && v.apk_expires_on >= today && v.apk_expires_on <= soonTo).length,
    };
  }

  if (see.charges) {
    const paid = new Map<string, number>();
    for (const p of payments) paid.set(p.charge_id, (paid.get(p.charge_id) ?? 0) + n(p.amount));
    let amount = 0;
    const who = new Set<string>();
    for (const c of charges) {
      if (!OPEN_CHARGE.has(c.status)) continue;
      const left = n(c.amount) - (paid.get(c.id) ?? 0);
      if (left > 0.005) {
        amount += left;
        who.add(c.driver_id);
      }
    }
    snapshot.openCharges = { amount: round(amount, 2), drivers: who.size };
  }

  // Partners keep one colour everywhere: their place in the partner list.
  const partnerName = new Map(partners.map((p) => [p.id, p.name]));
  const slotOf = new Map(partners.map((p, i) => [p.id, Math.min(i, 5)]));
  const nameOf = (id: string) => partnerName.get(id) ?? id.charAt(0).toUpperCase() + id.slice(1);

  // ── Each period ──
  const build = (s: Spec): RangeStats => {
    const kpis: Kpi[] = [];
    const extra: Kpi[] = [];
    const stats: RangeStats = {
      key: s.key,
      label: s.label,
      compare: s.compare,
      span: `${fmtDayMonth(s.cur.from)} – ${fmtDate(s.cur.to)}`,
      buckets: s.buckets.map(({ label, short, partial }) => ({ label, short, partial })),
      kpis,
      insights: [],
    };

    if (see.work) {
      const revenue = series(
        work,
        (r) => r.work_date,
        (r) => n(r.amount),
        s,
      );
      const stops = series(
        work,
        (r) => r.work_date,
        (r) => n(r.stops_delivered),
        s,
      );
      const byPartner = new Map<string, PartnerShare>();
      const byRoute = new Map<string, RouteRow & { dates: Set<string>; partners: Map<string, number> }>();
      for (const r of work) {
        const cur = inWin(r.work_date, s.cur);
        if (!cur && !inWin(r.work_date, s.prev)) continue;
        const p =
          byPartner.get(r.partner_id) ??
          byPartner
            .set(r.partner_id, {
              id: r.partner_id,
              name: nameOf(r.partner_id),
              slot: slotOf.get(r.partner_id) ?? 5,
              amount: 0,
              prev: 0,
              stops: 0,
            })
            .get(r.partner_id)!;
        if (cur) {
          p.amount += n(r.amount);
          p.stops += n(r.stops_delivered);
          if (r.route) {
            const key = r.route.trim().toUpperCase();
            const row =
              byRoute.get(key) ??
              byRoute
                .set(key, {
                  route: r.route.trim(),
                  partnerId: "",
                  partner: "",
                  amount: 0,
                  days: 0,
                  stops: 0,
                  dates: new Set(),
                  partners: new Map(),
                })
                .get(key)!;
            row.amount += n(r.amount);
            row.stops += n(r.stops_delivered);
            row.dates.add(r.work_date);
            row.partners.set(r.partner_id, (row.partners.get(r.partner_id) ?? 0) + 1);
          }
        } else p.prev += n(r.amount);
      }
      const partnerRows = [...byPartner.values()]
        .filter((p) => Math.abs(p.amount) > 0.005 || Math.abs(p.prev) > 0.005)
        .map((p) => ({ ...p, amount: round(p.amount, 2), prev: round(p.prev, 2) }))
        .sort((a, b) => b.amount - a.amount);
      const routes: RouteRow[] = [...byRoute.values()]
        .map(({ dates, partners: ps, ...r }) => {
          const top = [...ps].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
          return { ...r, amount: round(r.amount, 2), days: dates.size, partnerId: top, partner: top ? nameOf(top) : "" };
        })
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 6);
      stats.work = { revenue, stops, partners: partnerRows, routes };
      kpis.push(
        {
          key: "revenue",
          label: "Partner revenue",
          value: revenue.total,
          prev: revenue.prevTotal || null,
          unit: "eur",
          spark: revenue.cur,
          href: "/partner-work",
        },
        {
          key: "stops",
          label: "Stops delivered",
          value: stops.total,
          prev: stops.prevTotal || null,
          unit: "num",
          spark: stops.cur,
          href: "/partner-work",
        },
      );
    }

    if (see.hours) {
      const hours = series(
        shifts,
        (r) => r.work_date,
        (r) => n(r.hours),
        s,
      );
      const onRoad = distinct(
        shifts,
        (r) => r.work_date,
        (r) => r.driver_id,
        s,
      );
      // Average hours on each weekday, over the weekdays in the window.
      const totals = zeros(7);
      let approved = 0;
      for (const r of shifts) {
        if (!inWin(r.work_date, s.cur)) continue;
        totals[WEEK.indexOf(weekday(r.work_date))] += n(r.hours);
        if (r.approved) approved += n(r.hours);
      }
      const occurrences = zeros(7);
      for (let d = s.cur.from; d <= s.cur.to; d = addDays(d, 1)) occurrences[WEEK.indexOf(weekday(d))]++;
      stats.hours = {
        hours,
        weekday: WEEK.map((day, i) => ({
          day,
          total: round(totals[i], 1),
          avg: occurrences[i] ? round(totals[i] / occurrences[i], 1) : 0,
        })),
        approvedShare: hours.total > 0 ? approved / hours.total : null,
        drivers: onRoad.cur,
      };
      kpis.push(
        {
          key: "hours",
          label: "Hours worked",
          value: hours.total,
          prev: hours.prevTotal || null,
          unit: "hours",
          spark: hours.cur,
          href: "/hours",
        },
        {
          key: "drivers",
          label: "Drivers on the road",
          value: onRoad.cur,
          prev: onRoad.prev || null,
          unit: "num",
          spark: onRoad.spark,
          href: "/hours",
        },
      );
    }

    if (see.drivers || see.placements) {
      const starts = series(
        drivers,
        (r) => r.started_on,
        () => 1,
        s,
      );
      const leavers = series(
        drivers,
        (r) => r.left_on,
        () => 1,
        s,
      );
      const placed = series(
        placements,
        (r) => r.starts_on,
        () => 1,
        s,
      );
      stats.flow = {
        starts: starts.cur,
        leavers: leavers.cur,
        startsTotal: starts.total,
        leaversTotal: leavers.total,
        prevStarts: starts.prevTotal,
        prevLeavers: leavers.prevTotal,
        placements: placed.total,
        prevPlacements: placed.prevTotal,
      };
      if (see.drivers)
        kpis.push({
          key: "starts",
          label: "New drivers",
          value: starts.total,
          prev: starts.prevTotal || null,
          unit: "num",
          spark: starts.cur,
          href: "/drivers",
          note: `${int(leavers.total)} left`,
        });
      if (see.placements)
        extra.push({
          key: "placements",
          label: "New placements",
          value: placed.total,
          prev: placed.prevTotal || null,
          unit: "num",
          spark: placed.cur,
          href: "/placements",
        });
    }

    if (see.bank) {
      const inflow = series(
        bank,
        (r) => r.booked_on,
        (r) => Math.max(0, n(r.amount)),
        s,
      );
      const outflow = series(
        bank,
        (r) => r.booked_on,
        (r) => Math.max(0, -n(r.amount)),
        s,
      );
      stats.bank = {
        inflow: inflow.cur,
        outflow: outflow.cur,
        in: inflow.total,
        out: outflow.total,
        prevIn: inflow.prevTotal,
        prevOut: outflow.prevTotal,
      };
      const prevNet = inflow.prevTotal - outflow.prevTotal;
      const noData = inflow.total === 0 && outflow.total === 0;
      kpis.push({
        key: "cash",
        label: "Net cash flow",
        value: round(inflow.total - outflow.total, 2),
        prev: !noData && (inflow.prevTotal || outflow.prevTotal) ? round(prevNet, 2) : null,
        unit: "eur",
        spark: inflow.cur.map((v, i) => round(v - outflow.cur[i], 2)),
        href: "/bank",
        empty: noData,
        note: noData
          ? lastBank
            ? `No transactions since ${fmtDate(lastBank)}`
            : "No transactions yet"
          : lastBank && lastBank < s.cur.to
            ? `Data up to ${fmtDate(lastBank)}`
            : undefined,
      });
    }

    if (see.charges) {
      const recorded = series(
        charges,
        (r) => r.occurred_on,
        (r) => n(r.amount),
        s,
      );
      const collected = series(
        payments,
        // Collected on the day it was deducted, or else at the end of its pay month.
        (r) => r.deducted_on ?? monthEnd(r.pay_month),
        (r) => n(r.amount),
        s,
      );
      const kinds = new Map<string, { amount: number; count: number }>();
      for (const c of charges) {
        if (!inWin(c.occurred_on, s.cur)) continue;
        const k = kinds.get(c.kind) ?? kinds.set(c.kind, { amount: 0, count: 0 }).get(c.kind)!;
        k.amount += n(c.amount);
        k.count++;
      }
      stats.charges = {
        kinds: [...kinds].map(([kind, v]) => ({ kind, amount: round(v.amount, 2), count: v.count })).sort((a, b) => b.amount - a.amount),
        recorded: recorded.total,
        prevRecorded: recorded.prevTotal,
        collected: collected.total,
        prevCollected: collected.prevTotal,
      };
      extra.push({
        key: "collected",
        label: "Deductions collected",
        value: collected.total,
        prev: collected.prevTotal || null,
        unit: "eur",
        spark: collected.cur,
        href: "/deductions",
      });
    }

    // Six tiles at most; the extras fill in for areas this person can't see.
    kpis.push(...extra.slice(0, Math.max(0, 6 - kpis.length)));
    stats.insights = insights(s, stats, snapshot, { lastWork, lastBank, today });
    return stats;
  };

  // ── Expiring documents (unchanged) ──
  const expiring: ExpiringData | null = see.documents
    ? {
        docs: expiringRows.map((d): ExpiringDoc => {
          const name = d.driver?.full_name ?? "Unknown driver";
          return {
            id: d.id,
            name,
            ini: initials(name),
            doc: docLabel(d.doc_type, d.partner),
            kind: KIND[d.doc_type] ?? "id",
            days: daysBetween(today, d.expires_on),
            expires: fmtDayMonth(d.expires_on),
            weekday: weekday(d.expires_on),
            requested: d.renewal_requested_at !== null,
          };
        }),
      }
    : null;

  // ── Greeting ──
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", hour: "2-digit", hourCycle: "h23" }).format(now));
  const part = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const firstName = user.name.split(/\s+/).filter(Boolean)[0] ?? "there";
  const [r30, r90, r12] = specs.map(build);

  return {
    eyebrow: longDate(today),
    heading: `Good ${part}, ${firstName}`,
    ranges: { "30d": r30, "90d": r90, "12m": r12 },
    snapshot,
    expiring,
  };
}

// ── Insights ──────────────────────────────────────────────────────────────

/** Plain-word observations for one period, most important first. */
function insights(
  s: Spec,
  r: RangeStats,
  snap: Snapshot,
  { lastWork, lastBank, today }: { lastWork: string | null; lastBank: string | null; today: string },
): Insight[] {
  const out: (Insight & { rank: number })[] = [];
  const add = (rank: number, i: Insight) => out.push({ ...i, rank });

  // Partner work
  if (r.work) {
    const { revenue, stops, partners, routes } = r.work;
    const p = change(revenue.total, revenue.prevTotal);
    if (revenue.total !== 0 || revenue.prevTotal !== 0) {
      add(90, {
        tone: p === null ? "info" : tone(p),
        text:
          p === null
            ? `Partner revenue came to **${eur(revenue.total)}**; there is nothing to compare with in ${s.compare}.`
            : `Partner revenue came to **${eur(revenue.total)}**, ${against(p, s.compare)}.`,
        href: "/partner-work",
      });
    }
    const top = partners[0];
    if (top && revenue.total > 0 && top.amount > 0) {
      const share = top.amount / revenue.total;
      add(share > 0.6 ? 74 : 62, {
        tone: share > 0.6 ? "warn" : "info",
        text: `**${top.name}** brought in **${pct(share)}** of partner revenue${share > 0.6 ? ", so the business leans heavily on one partner" : ""}.`,
        href: "/partners",
      });
    }
    const growth = partners.filter((x) => x.prev > 0).map((x) => ({ ...x, diff: x.amount - x.prev, p: (x.amount - x.prev) / x.prev }));
    const up = [...growth].sort((a, b) => b.diff - a.diff)[0];
    if (up && up.diff > 0 && up.p >= 0.05) {
      add(60, {
        tone: "up",
        text: `**${up.name}** grew the most: **${signedEur(up.diff)}** (${trend(up.p)}) on ${s.compare}.`,
        href: "/partners",
      });
    }
    const down = [...growth].sort((a, b) => a.p - b.p)[0];
    if (down && down.p <= -0.15 && down.id !== up?.id) {
      add(66, { tone: "down", text: `Revenue from **${down.name}** fell **${pct(-down.p)}**, to ${eur(down.amount)}.`, href: "/partners" });
    }
    if (stops.total > 0 && revenue.total > 0) {
      const per = revenue.total / stops.total;
      const prevPer = stops.prevTotal > 0 && revenue.prevTotal > 0 ? revenue.prevTotal / stops.prevTotal : null;
      add(40, {
        tone: prevPer === null ? "info" : tone((per - prevPer) / prevPer),
        text: `Each delivered stop earned **${eur(per, 2)}** on average${prevPer === null ? "" : `, against ${eur(prevPer, 2)} in ${s.compare}`}.`,
      });
    }
    const route = routes[0];
    if (route && route.amount > 0) {
      add(44, {
        tone: "info",
        text: `Route **${route.route}**${route.partner ? ` (${route.partner})` : ""} earned the most: **${eur(route.amount)}** over ${plural(route.days, "day", "days")}.`,
        href: "/partner-work",
      });
    }
    if (lastWork && daysBetween(lastWork, today) > 7) {
      add(86, {
        tone: "warn",
        text: `Partner work is imported up to **${fmtDate(lastWork)}**, so the last ${plural(daysBetween(lastWork, today), "day is", "days are")} missing from these figures.`,
        href: "/partner-work",
      });
    }
  }

  // Hours
  if (r.hours) {
    const { hours, weekday: days, approvedShare, drivers } = r.hours;
    const p = change(hours.total, hours.prevTotal);
    if (hours.total > 0) {
      add(76, {
        tone: p === null ? "info" : tone(p),
        text: `Drivers worked **${plural(hours.total, "hour", "hours")}**${p === null ? "" : `, ${against(p, s.compare)}`}.`,
        href: "/hours",
      });
      const busiest = [...days].sort((a, b) => b.avg - a.avg)[0];
      if (busiest.avg > 0) {
        const name = WEEKDAYS[busiest.day];
        add(50, {
          tone: "info",
          text: `**${name}** is the busiest day, with **${plural(busiest.avg, "hour", "hours")}** worked on an average ${name}.`,
        });
      }
      if (approvedShare !== null && approvedShare < 0.995) {
        add(80, {
          tone: "warn",
          text: `**${pct(1 - approvedShare)}** of the hours worked (${plural(hours.total * (1 - approvedShare), "hour", "hours")}) are not approved yet.`,
          href: "/hours",
        });
      }
      if (drivers > 0) {
        add(36, {
          tone: "info",
          text: `**${plural(drivers, "driver", "drivers")}** worked, **${int(hours.total / drivers)} hours** each on average.`,
        });
      }
    }
  }

  // Drivers coming and going
  if (r.flow && snap.workforce) {
    const { startsTotal: st, leaversTotal: lv } = r.flow;
    const net = st - lv;
    add(72, {
      tone: st + lv === 0 ? "info" : net > 0 ? "up" : net < 0 ? "down" : "info",
      text:
        st + lv === 0
          ? "No drivers started or left in this period."
          : `**${plural(st, "driver", "drivers")}** started and **${int(lv)}** left: net **${signedInt(net)}**.`,
      href: "/drivers",
    });
  }
  if (r.flow && r.flow.placements + r.flow.prevPlacements > 0) {
    add(30, {
      tone: "info",
      text: `**${plural(r.flow.placements, "new placement", "new placements")}** started, against ${int(r.flow.prevPlacements)} in ${s.compare}.`,
      href: "/placements",
    });
  }
  const available = snap.workforce?.status.find((c) => c.key === "Available")?.count ?? 0;
  if (available > 0) {
    add(54, {
      tone: "info",
      text: `**${plural(available, "driver is", "drivers are")}** available and could be placed.`,
      href: "/drivers",
    });
  }

  // Documents and fleet
  if (snap.documents?.expired) {
    add(95, {
      tone: "crit",
      text: `**${plural(snap.documents.expired, "document has", "documents have")}** expired for drivers in employment.`,
      href: "/documents",
    });
  }
  if (snap.documents?.missing) {
    add(70, {
      tone: "warn",
      text: `**${plural(snap.documents.missing, "required document is", "required documents are")}** still missing.`,
      href: "/documents",
    });
  }
  if (snap.fleet?.apkExpired) {
    add(92, {
      tone: "crit",
      text: `**${plural(snap.fleet.apkExpired, "active vehicle has", "active vehicles have")}** an expired APK.`,
      href: "/fleet",
    });
  }
  if (snap.fleet?.apkSoon) {
    add(78, { tone: "warn", text: `**${plural(snap.fleet.apkSoon, "APK expires", "APKs expire")}** within 30 days.`, href: "/fleet" });
  }
  if (snap.fleet && snap.fleet.active > 0) {
    const idle = snap.fleet.active - snap.fleet.assigned;
    if (idle > 0)
      add(34, {
        tone: "info",
        text: `**${plural(idle, "active vehicle has", "active vehicles have")}** no driver or route assigned today.`,
        href: "/fleet",
      });
  }

  // Money
  if (snap.openCharges && snap.openCharges.amount > 0) {
    add(68, {
      tone: "warn",
      text: `**${eur(snap.openCharges.amount)}** in deductions is still open, across **${plural(snap.openCharges.drivers, "driver", "drivers")}**.`,
      href: "/deductions",
    });
  }
  if (r.charges && (r.charges.recorded > 0 || r.charges.collected > 0)) {
    add(42, {
      tone: "info",
      text: `**${eur(r.charges.recorded)}** in new charges was recorded and **${eur(r.charges.collected)}** was collected through payroll.`,
      href: "/deductions",
    });
    const k = r.charges.kinds[0];
    if (k && r.charges.recorded > 0 && r.charges.kinds.length > 1) {
      add(26, {
        tone: "info",
        text: `**${KIND_PLURAL[k.kind] ?? k.kind}** make up **${pct(k.amount / r.charges.recorded)}** of new charges.`,
        href: "/deductions",
      });
    }
  }
  if (r.bank) {
    if (r.bank.in > 0 || r.bank.out > 0) {
      const net = r.bank.in - r.bank.out;
      add(58, {
        tone: net >= 0 ? "up" : "down",
        text: `**${eur(r.bank.in)}** came in and **${eur(r.bank.out)}** went out: net **${signedEur(round(net))}**.`,
        href: "/bank",
      });
    }
    if (lastBank && daysBetween(lastBank, today) > 30) {
      add(88, {
        tone: "warn",
        text: `Bank transactions run up to **${fmtDate(lastBank)}**, ${plural(daysBetween(lastBank, today), "day", "days")} ago. Import newer statements to see current cash flow.`,
        href: "/bank",
      });
    }
  }

  return out.sort((a, b) => b.rank - a.rank).map(({ tone, text, href }) => ({ tone, text, href }));
}
