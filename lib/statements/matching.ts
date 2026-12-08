/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { lineKey } from "@/lib/statement-pay";

/**
 * Who drove a route, as a partner's daily report says, matched to drivers in
 * the database. Stored per route (partner_statement_routes.matching); pay
 * splits each of the route's lines between the people by the work it counts.
 */

/** What a person did on a route, summed over their days in the daily report. */
export const WORK_KEYS = ["stops", "parcels", "pickups", "cr", "total", "saturday_stops"] as const;
export type WorkKey = (typeof WORK_KEYS)[number];
export type Work = Record<WorkKey, number>;

/**
 * How a name in the report was matched to a driver:
 * - alias: a name confirmed for this partner before;
 * - phone: the phone number in the report is the driver's;
 * - name: the same name;
 * - similar: one driver's name is close (a missing middle name, one letter off);
 * - none: no driver found;
 * - manual: set by hand on the statement.
 */
export type MatchHow = "alias" | "phone" | "name" | "similar" | "none" | "manual";

export type Person = {
  /** The name as the report writes it. */
  name: string;
  phone: string | null;
  driver_id: string | null;
  how: MatchHow;
  /** The days they drove the route (YYYY-MM-DD). */
  days: string[];
  saturdays: number;
  work: Work;
  /** Drivers whose names come close, best first, to suggest when no one matched for sure. */
  candidates: string[];
};

export type Matching = {
  /** Where the route's driver came from: the daily report, Planning, or last month's statement. */
  source: "excel" | "planning" | "previous" | null;
  people: Person[];
  /** Which work each line is split by (by its description); "total" when not listed. */
  measures: Record<string, WorkKey>;
};

export const emptyWork = (): Work => Object.fromEntries(WORK_KEYS.map((k) => [k, 0])) as Work;

/** A stored matching, read defensively; null when there is none. */
export function readMatching(v: unknown): Matching | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const source = o.source === "excel" || o.source === "planning" || o.source === "previous" ? o.source : null;
  const people: Person[] = Array.isArray(o.people)
    ? o.people
        .filter((p): p is Record<string, unknown> => !!p && typeof p === "object" && typeof (p as { name?: unknown }).name === "string")
        .map((p) => {
          const work = emptyWork();
          const w = (p.work ?? {}) as Record<string, unknown>;
          for (const k of WORK_KEYS) work[k] = Number(w[k]) || 0;
          return {
            name: p.name as string,
            phone: typeof p.phone === "string" ? p.phone : null,
            driver_id: typeof p.driver_id === "string" ? p.driver_id : null,
            how: (["alias", "phone", "name", "similar", "none", "manual"] as const).includes(p.how as MatchHow)
              ? (p.how as MatchHow)
              : "none",
            days: Array.isArray(p.days) ? p.days.filter((d): d is string => typeof d === "string") : [],
            saturdays: Number(p.saturdays) || 0,
            work,
            candidates: Array.isArray(p.candidates) ? p.candidates.filter((c): c is string => typeof c === "string") : [],
          };
        })
    : [];
  const measures: Record<string, WorkKey> = {};
  if (o.measures && typeof o.measures === "object")
    for (const [k, m] of Object.entries(o.measures as Record<string, unknown>))
      if ((WORK_KEYS as readonly string[]).includes(m as string)) measures[k] = m as WorkKey;
  return { source, people, measures };
}

/** The driver who drove most of the route's days, among those matched. */
export function mainDriver(m: Matching): string | null {
  let best: Person | null = null;
  for (const p of m.people) if (p.driver_id && (!best || p.days.length > best.days.length)) best = p;
  return best?.driver_id ?? null;
}

/**
 * Each person's weight for one line: their share of the work the line counts.
 * A line counting Saturday work with no Saturday work in the report falls back
 * to Saturdays driven, then to all work, then to days.
 */
export function weightsFor(m: Matching, description: string): number[] {
  const measure = m.measures[lineKey(description)] ?? "total";
  const tries: ((p: Person) => number)[] = [
    (p) => p.work[measure],
    ...(measure === "saturday_stops" ? [(p: Person) => p.saturdays] : []),
    (p) => p.work.total,
    (p) => p.days.length,
    () => 1,
  ];
  for (const f of tries) {
    const w = m.people.map((p) => Math.max(0, f(p)));
    if (w.some((x) => x > 0)) return w;
  }
  return m.people.map(() => 1);
}

/** Splits n into whole parts by weight, so the parts add up to n exactly (largest remainder). */
function splitWhole(n: number, weights: number[]): number[] {
  const total = weights.reduce((t, w) => t + w, 0);
  const exact = weights.map((w) => (total > 0 ? (n * w) / total : 0));
  const out = exact.map((x) => Math.floor(x));
  let left = n - out.reduce((t, x) => t + x, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  return out;
}

/**
 * One line split between the route's people by their weights: whole counts
 * when the line counts whole things, and amounts to the cent, adding up to the
 * line exactly.
 */
export function splitLine(quantity: number | null, amount: number, weights: number[]): { quantity: number | null; amount: number }[] {
  const qtyParts =
    quantity === null
      ? null
      : Number.isInteger(quantity)
        ? splitWhole(quantity, weights)
        : splitWhole(Math.round(quantity * 1000), weights).map((x) => x / 1000);
  // Amounts follow the counts where there are counts, else the weights.
  const by = qtyParts && quantity ? qtyParts : weights;
  const cents = splitWhole(
    Math.round(amount * 100),
    by.map((x) => Math.abs(x)),
  );
  return weights.map((_, i) => ({ quantity: qtyParts ? qtyParts[i] : null, amount: cents[i] / 100 }));
}

// ── Matching names to drivers ─────────────────────────────────────────────

/** "Ayoub El-Hamdani" → "ayoubelhamdani" */
export const nameKey = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** A name's parts; short ones ("el", "de") count only when the name has nothing longer. */
const tokens = (s: string) => {
  const all = s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const long = all.filter((t) => t.length >= 3);
  return long.length ? long : all;
};

/** The last nine digits of a phone number, so "+31 6 1234 5678" and "0612345678" match; null when too short. */
export function phoneKey(s: string | null | undefined) {
  const d = (s ?? "").replace(/\D/g, "");
  return d.length >= 8 ? d.slice(-9) : null;
}

function editDistance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

/** Two name parts are the same: equal, or one letter off when both are long enough to tell. */
const sameToken = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 5 && editDistance(a, b) <= 1);

/** How close two names are, 0 to 1: the share of name parts they have in common. */
export function nameScore(a: string, b: string) {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.length || !tb.length) return 0;
  const used = new Set<number>();
  let common = 0;
  for (const x of ta) {
    const j = tb.findIndex((y, i) => !used.has(i) && sameToken(x, y));
    if (j >= 0) {
      used.add(j);
      common++;
    }
  }
  return common / Math.max(ta.length, tb.length);
}

/** Every part of the shorter name is in the longer one ("Nikolay Yordanov" in "Nikolay Stefanov Yordanov"). */
function containsName(a: string, b: string) {
  const [short, long] = tokens(a).length <= tokens(b).length ? [a, b] : [b, a];
  const ts = tokens(short);
  return ts.length >= 2 && Math.round(nameScore(short, long) * tokens(long).length) === ts.length;
}

export type MatchDriver = { id: string; name: string; phone: string | null; archived?: boolean };

/**
 * The driver a name in a partner's report stands for: a name confirmed before,
 * then the same name, then the one driver whose name comes close (sure when the
 * phone number agrees). A phone number alone never decides: reports share and
 * mistype them across drivers. With no sure match: the closest names, as suggestions.
 */
export function matchName(
  name: string,
  phone: string | null,
  drivers: MatchDriver[],
  aliases: Map<string, string>,
): { driver_id: string | null; how: MatchHow; candidates: string[] } {
  const active = drivers.filter((d) => !d.archived);
  const ranked = active
    .map((d) => ({ d, score: nameScore(name, d.name) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.d.name.localeCompare(b.d.name));
  const candidates = ranked.slice(0, 3).map((x) => x.d.id);

  const alias = aliases.get(nameKey(name));
  if (alias && drivers.some((d) => d.id === alias)) return { driver_id: alias, how: "alias", candidates };

  const exact = active.filter((d) => nameKey(d.name) === nameKey(name));
  if (exact.length === 1) return { driver_id: exact[0].id, how: "name", candidates };

  const pk = phoneKey(phone);
  const close = active.filter((d) => containsName(name, d.name));
  if (close.length === 1) {
    const confirmed = !!pk && phoneKey(close[0].phone) === pk;
    return { driver_id: close[0].id, how: confirmed ? "phone" : "similar", candidates };
  }

  // The phone number points at someone whose name doesn't fit: offer them first, but let a person decide.
  const byPhone = pk ? active.filter((d) => phoneKey(d.phone) === pk) : [];
  const suggested = byPhone.length === 1 ? [byPhone[0].id, ...candidates.filter((id) => id !== byPhone[0].id)].slice(0, 3) : candidates;
  return { driver_id: null, how: "none", candidates: suggested };
}
