/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Small helpers for the staging seed: a repeatable random source, date maths
// on ISO dates (YYYY-MM-DD) and turning rows into SQL insert statements.

// ── Random ──────────────────────────────────────────────────────────────

/** mulberry32: the same seed gives the same data on every run. */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Whole number from min to max, both included. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  float(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }

  weighted<T>(items: readonly T[], weight: (item: T) => number): T {
    const total = items.reduce((n, i) => n + weight(i), 0);
    let r = this.next() * total;
    for (const item of items) {
      r -= weight(item);
      if (r < 0) return item;
    }
    return items[items.length - 1];
  }

  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  digits(n: number): string {
    let s = "";
    for (let i = 0; i < n; i++) s += String(this.int(0, 9));
    return s;
  }

  letters(n: number, alphabet = "ABCDEFGHJKLMNPRSTVWXZ"): string {
    let s = "";
    for (let i = 0; i < n; i++) s += alphabet[this.int(0, alphabet.length - 1)];
    return s;
  }

  /** A version 4 UUID made from this random source, so ids repeat between runs. */
  uuid(): string {
    const hex = Array.from({ length: 32 }, () => this.int(0, 15).toString(16));
    hex[12] = "4";
    hex[16] = ((this.int(0, 15) & 0x3) | 0x8).toString(16);
    const h = hex.join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

// ── Dates (ISO strings, calendar days, no time zone) ────────────────────

const DAY = 86_400_000;
const parse = (s: string) => Date.parse(`${s}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (s: string, n: number) => iso(parse(s) + n * DAY);
export const daysBetween = (a: string, b: string) => Math.round((parse(b) - parse(a)) / DAY);
/** ISO weekday: 1 = Monday … 7 = Sunday. */
export const weekday = (s: string) => ((new Date(parse(s)).getUTCDay() + 6) % 7) + 1;
export const mondayOf = (s: string) => addDays(s, 1 - weekday(s));
export function monthStart(s: string, offset = 0): string {
  const d = new Date(parse(s));
  return iso(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1));
}
export const monthEnd = (s: string) => addDays(monthStart(s, 1), -1);
export const year = (s: string) => Number(s.slice(0, 4));
export const minDate = (a: string, b: string) => (a < b ? a : b);
export const maxDate = (a: string, b: string) => (a > b ? a : b);

export function amsterdamToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date());
}

const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_NL = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
export const monthLabel = (s: string) => `${MONTHS_EN[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}`;
export const monthLabelNl = (s: string) => `${MONTHS_NL[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}`;

/** "07:30" plus minutes, as "HH:MM". */
export function addMinutes(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Dutch public holidays in the seeded range (no deliveries for most partners). */
export const HOLIDAYS = new Set([
  "2024-12-25", "2024-12-26",
  "2025-01-01", "2025-04-21", "2025-04-26", "2025-05-05", "2025-05-29", "2025-06-09", "2025-12-25", "2025-12-26",
  "2026-01-01", "2026-04-06", "2026-04-27", "2026-05-14", "2026-05-25", "2026-12-25", "2026-12-26",
  "2027-01-01", "2027-03-29", "2027-04-27", "2027-05-06", "2027-05-17", "2027-12-25", "2027-12-26",
]);

// ── SQL ─────────────────────────────────────────────────────────────────

/** A value written into the SQL as is (a cast, an array, a timestamp expression). */
export type Raw = { raw: string };
export type Value = string | number | boolean | null | undefined | Raw;
export type Row = Record<string, Value>;

export const raw = (sql: string): Raw => ({ raw: sql });
export const ts = (date: string, hhmm: string) => raw(`'${date} ${hhmm}:00 Europe/Amsterdam'::timestamptz`);
export const smallints = (values: number[]) => raw(`'{${values.join(",")}}'::smallint[]`);
export const numerics = (values: number[]) => raw(`'{${values.join(",")}}'::numeric[]`);
export const json = (value: unknown) => raw(`${quote(JSON.stringify(value))}::jsonb`);

export function quote(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

export function literal(v: Value): string {
  if (v === undefined) return "default";
  if (v === null) return "null";
  if (typeof v === "object") return v.raw;
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  return quote(v);
}

/** Rows per table, inserted in the order the tables were first added. */
export class Tables {
  readonly rows = new Map<string, Row[]>();

  add(table: string, row: Row): Row {
    let list = this.rows.get(table);
    if (!list) this.rows.set(table, (list = []));
    list.push(row);
    return row;
  }

  count(table: string): number {
    return this.rows.get(table)?.length ?? 0;
  }
}

/**
 * Turns the rows into requests of at most maxBytes each. Every request turns
 * off the user triggers (audit log, touch) of the tables it fills and turns
 * them back on at its end, so the audit log is not flooded with thousands of
 * "System" inserts. A request runs as one transaction: if it fails, the
 * triggers stay on.
 */
export function toRequests(tables: Tables, order: string[], maxBytes: number): string[] {
  const requests: string[] = [];
  let body: string[] = [];
  let size = 0;
  let touched = new Set<string>();

  const flush = () => {
    if (!body.length) return;
    const names = [...touched].map((t) => `public.${t}`);
    const off = names.map((t) => `alter table ${t} disable trigger user;`).join("\n");
    const on = names.map((t) => `alter table ${t} enable trigger user;`).join("\n");
    requests.push(`${off}\n${body.join("\n")}\n${on}\n`);
    body = [];
    size = 0;
    touched = new Set();
  };

  for (const table of order) {
    const rows = tables.rows.get(table);
    if (!rows?.length) continue;
    const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    const head = `insert into public.${table} (${columns.map((c) => `"${c}"`).join(", ")}) values\n`;
    let tuples: string[] = [];
    let tupleBytes = 0;
    const emit = () => {
      if (!tuples.length) return;
      body.push(`${head}${tuples.join(",\n")};`);
      size += head.length + tupleBytes;
      touched.add(table);
      tuples = [];
      tupleBytes = 0;
    };
    for (const row of rows) {
      const tuple = `(${columns.map((c) => literal(row[c])).join(", ")})`;
      if (size + head.length + tupleBytes + tuple.length > maxBytes) {
        emit();
        flush();
      }
      tuples.push(tuple);
      tupleBytes += tuple.length + 2;
    }
    emit();
  }
  flush();
  return requests;
}
