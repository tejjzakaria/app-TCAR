/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { existsSync, readFileSync } from "node:fs";
import { normName, stableId } from "./clean.ts";

/**
 * Shared state of one import run: the people from the Employee list, the
 * matcher that links rows in other sheets to them, the rows to write per table,
 * and everything the review report needs to show.
 */

export type Row = Record<string, string | number | boolean | null | number[]>;

export type Person = {
  /** The driver's id in the database. */
  id: string;
  /** Nr in the Employee list (of the newest row when someone appears twice). */
  nr: number;
  /** Every Employee list Nr that turned out to be this person. */
  nrs: number[];
  fullName: string;
  names: string[]; // normalized ways this person is written
  emails: Set<string>;
  adp: Set<string>;
  timesheet: Set<string>;
  statusRaw: string | null;
  startedOn: string | null;
  leftOn: string | null;
  leaveReason: string | null;
  modifiedOn: string | null;
  /** Partner ids this person worked for, from any sheet. */
  partners: Set<string>;
  /** The last day with any work record. */
  lastWork: string | null;
  onRoster: boolean;
  onPayroll: boolean;
  /** First and last day worked, per partner id. */
  work: Map<string, { first: string; last: string }>;
  /** Current route per partner id, when a sheet says so. */
  routes: Map<string, string>;
  /** Driver fields read from the Employee list, used when the driver row is built. */
  details: Row;
};

export type FlagKind = "Guessed match" | "Worked out" | "Approximate date" | "Merged" | "Left out";

export type IssueKind = "unmatched" | "ambiguous" | "guessed" | "skipped";
export type Issue = { source: string; rows: number[]; kind: IssueKind; name: string; detail: string };

export type MatchHints = {
  name?: string | null;
  email?: string | null;
  adp?: string | null;
  timesheet?: string | null;
  /** Prefer people employed on this day when a name fits more than one person. */
  onDate?: string | null;
  /** Restrict first-name-only matching to people of this partner. */
  partner?: string | null;
  /** Allow a match on first name alone (Transmission sheets). Always reported for review. */
  firstNameOnly?: boolean;
};

export class Import {
  readonly people: Person[] = [];
  readonly tables = new Map<string, Map<string, Row>>();
  private issueMap = new Map<string, Issue>();
  private cache = new Map<string, { person: Person | null; guess: string | null }>();
  /** How the last match() was made, when it was a guess ("first name only", "part of the name"). */
  private currentGuess: string | null = null;
  private lastGuess: { person: Person; how: string; name: string } | null = null;
  private flagAcc = new Map<string, { driverId: string; kind: FlagKind; source: string; n: number; text: (n: number) => string }>();
  readonly counts = new Map<string, { read: number; imported: number }>();
  readonly notes: string[] = [];
  readonly today: string;

  private byEmail = new Map<string, Person>();
  private byAdp = new Map<string, Person>();
  private byTimesheet = new Map<string, Person>();
  private byName = new Map<string, Person[]>();
  private byTokens = new Map<string, Person[]>();
  private byNr = new Map<number, Person>();
  private overrides = new Map<string, number | "skip">();
  private silent = false;

  constructor(today: string, overridesFile: string) {
    this.today = today;
    if (existsSync(overridesFile)) {
      const lines = readFileSync(overridesFile, "utf8").split(/\r?\n/).slice(1);
      for (const line of lines) {
        const cells = parseCsvLine(line);
        if (cells.length < 3 || !cells[0]) continue;
        const target = cells[2].trim().toLowerCase();
        const nr = Number(target);
        if (target === "skip") this.overrides.set(overrideKey(cells[0], cells[1]), "skip");
        else if (Number.isInteger(nr) && nr > 0) this.overrides.set(overrideKey(cells[0], cells[1]), nr);
      }
    }
  }

  get overrideCount(): number {
    return this.overrides.size;
  }

  addPerson(p: Person): void {
    this.people.push(p);
    for (const nr of p.nrs) this.byNr.set(nr, p);
    this.index(p);
  }

  /** Adds identifiers learned from another sheet (an ADP number, a work email) to a person. */
  learn(p: Person, ids: { email?: string | null; adp?: string | null; timesheet?: string | null }): void {
    if (ids.email && !this.byEmail.has(ids.email)) {
      p.emails.add(ids.email);
      this.byEmail.set(ids.email, p);
    }
    if (ids.adp && !this.byAdp.has(ids.adp)) {
      p.adp.add(ids.adp);
      this.byAdp.set(ids.adp, p);
    }
    if (ids.timesheet && !this.byTimesheet.has(ids.timesheet)) {
      p.timesheet.add(ids.timesheet);
      this.byTimesheet.set(ids.timesheet, p);
    }
  }

  private index(p: Person): void {
    for (const e of p.emails) if (!this.byEmail.has(e)) this.byEmail.set(e, p);
    for (const a of p.adp) if (!this.byAdp.has(a)) this.byAdp.set(a, p);
    for (const t of p.timesheet) if (!this.byTimesheet.has(t)) this.byTimesheet.set(t, p);
    for (const n of p.names) {
      push(this.byName, n, p);
      push(this.byTokens, tokenKey(n), p);
    }
  }

  /**
   * Finds the person a row is about. Tries, in order: a reviewed match from
   * matches.csv, email, ADP number, timesheet number, the exact name, the same
   * name in another order, then a name with a middle name more or less. Rows
   * that fit nobody, or more than one person, are listed for review.
   */
  match(source: string, row: number, h: MatchHints): Person | null {
    const key = [
      source,
      h.name ?? "",
      h.email ?? "",
      h.adp ?? "",
      h.timesheet ?? "",
      h.onDate ?? "",
      h.partner ?? "",
      h.firstNameOnly ? 1 : 0,
    ].join("|");
    this.lastGuess = null;
    let hit = this.cache.get(key);
    if (hit) {
      if (!hit.person && h.name) this.repeatIssue(source, row, h.name);
    } else {
      this.currentGuess = null;
      hit = { person: this.find(source, row, h), guess: this.currentGuess };
      this.cache.set(key, hit);
    }
    if (hit.person && hit.guess && h.name) {
      const how = hit.guess;
      const name = h.name.trim();
      this.lastGuess = { person: hit.person, how, name };
      this.flag(
        hit.person,
        "Guessed match",
        source,
        `${how}|${normName(name)}`,
        (n) => `"${name}" in ${source}${n > 1 ? ` (${n} rows)` : ""} was linked to this driver on ${how}. Check it is the same person.`,
      );
    }
    return hit.person;
  }

  /**
   * Adds to a review flag on a driver. Flags with the same key are one flag
   * with a count ("34 rows"); the message is written when the import ends.
   */
  flag(p: Person, kind: FlagKind, source: string, key: string, text: (n: number) => string): void {
    const id = `${p.id}|${kind}|${source}|${key}`;
    const f = this.flagAcc.get(id);
    if (f) f.n++;
    else this.flagAcc.set(id, { driverId: p.id, kind, source, n: 1, text });
  }

  /** The flags as rows for driver_flags. */
  flagRows(): Row[] {
    return [...this.flagAcc.entries()].map(([key, f]) => ({
      id: stableId("flag", key),
      driver_id: f.driverId,
      kind: f.kind,
      source: f.source,
      message: f.text(f.n).slice(0, 500),
      row_count: f.n,
    }));
  }

  /** Looks a person up without reporting anything: for a first pass that only learns numbers. */
  peek(h: MatchHints): Person | null {
    this.silent = true;
    try {
      return this.find("", 0, h);
    } finally {
      this.silent = false;
    }
  }

  /** A cached miss still adds its row to the issue it raised the first time. */
  private repeatIssue(source: string, row: number, name: string): void {
    for (const kind of ["unmatched", "ambiguous"] as const) {
      const issue = this.issueMap.get(`${source}|${kind}|${normName(name) || name}|`);
      if (issue) {
        issue.rows.push(row);
        return;
      }
    }
  }

  private find(source: string, row: number, h: MatchHints): Person | null {
    const name = h.name?.trim() || null;
    if (name) {
      const o = this.overrides.get(overrideKey(source, name)) ?? this.overrides.get(overrideKey("*", name));
      if (o === "skip") return null;
      if (typeof o === "number") {
        const p = this.byNr.get(o);
        if (p) return p;
        this.issue(source, row, "unmatched", name, `matches.csv points to Nr ${o}, which is not in the Employee list`);
        return null;
      }
    }
    if (h.email && this.byEmail.has(h.email)) return this.byEmail.get(h.email)!;
    if (h.adp && this.byAdp.has(h.adp)) return this.byAdp.get(h.adp)!;
    if (h.timesheet && this.byTimesheet.has(h.timesheet)) return this.byTimesheet.get(h.timesheet)!;
    if (!name) return null;

    const n = normName(name);
    if (!n) return null;
    const pick = (candidates: Person[] | undefined, how: string): Person | null | "ambiguous" => {
      if (!candidates || candidates.length === 0) return null;
      const unique = [...new Set(candidates)];
      if (unique.length === 1) return unique[0];
      const chosen = this.byDate(unique, h.onDate);
      if (chosen) return chosen;
      const list = unique
        .slice(0, 6)
        .map((p) => `${p.fullName} (Nr ${p.nr})`)
        .join(", ");
      this.issue(source, row, "ambiguous", name, `${how} fits ${unique.length} people: ${list}${unique.length > 6 ? ", …" : ""}`);
      return "ambiguous";
    };

    let r = pick(this.byName.get(n), "name");
    if (r === "ambiguous") return null;
    if (r) return r;
    r = pick(this.byTokens.get(tokenKey(n)), "name in another order");
    if (r === "ambiguous") return null;
    if (r) return r;

    const tokens = n.split(" ");
    if (tokens.length >= 2) {
      // "Mohamed El Amrani" ↔ "Mohamed Said El Amrani": all words of the shorter name appear in the longer one.
      const loose = this.people.filter((p) => p.names.some((pn) => subsetEither(tokens, pn.split(" "))));
      r = pick(loose, "part of the name");
      if (r === "ambiguous") return null;
      if (r) {
        this.issue(source, row, "guessed", name, `matched to ${r.fullName} (Nr ${r.nr}) on part of the name`);
        this.currentGuess = "part of the name";
        return r;
      }
    }

    if (h.firstNameOnly && tokens.length === 1) {
      // First the partner's own drivers; when none fits, anyone employed on that day.
      const firstIs = (p: Person) => p.names.some((pn) => pn.split(" ")[0] === tokens[0]);
      const employed = (p: Person) => !h.onDate || ((!p.startedOn || p.startedOn <= h.onDate) && (!p.leftOn || p.leftOn >= h.onDate));
      let pool = this.people.filter((p) => firstIs(p) && (!h.partner || p.partners.has(h.partner)));
      if (pool.length === 0) pool = this.people.filter((p) => firstIs(p) && employed(p));
      r = pick(pool, "first name");
      if (r === "ambiguous") return null;
      if (r) {
        this.issue(source, row, "guessed", name, `matched to ${r.fullName} (Nr ${r.nr}) on first name only`);
        this.currentGuess = "first name only";
        return r;
      }
    }

    this.issue(source, row, "unmatched", name, "no one in the Employee list with this name");
    return null;
  }

  private byDate(candidates: Person[], day: string | null | undefined): Person | null {
    if (!day) return null;
    const employed = candidates.filter((p) => (!p.startedOn || p.startedOn <= day) && (!p.leftOn || p.leftOn >= day));
    return employed.length === 1 ? employed[0] : null;
  }

  /** Problems are grouped per sheet and name, with the rows they occur on. */
  issue(source: string, row: number, kind: IssueKind, name: string, detail: string): void {
    if (this.silent) return;
    const key = `${source}|${kind}|${normName(name) || name}|${kind === "skipped" ? detail : ""}`;
    const found = this.issueMap.get(key);
    if (found) found.rows.push(row);
    else this.issueMap.set(key, { source, rows: [row], kind, name, detail });
  }

  get issues(): Issue[] {
    return [...this.issueMap.values()];
  }

  /** Records that a person worked on a day (for working out who is active). */
  worked(p: Person, day: string | null, partner?: string | null): void {
    if (!day || day > this.today) return;
    if (!p.lastWork || day > p.lastWork) p.lastWork = day;
    if (!partner) return;
    p.partners.add(partner);
    const w = p.work.get(partner);
    if (!w) p.work.set(partner, { first: day, last: day });
    else {
      if (day < w.first) w.first = day;
      if (day > w.last) w.last = day;
    }
  }

  /** Adds a row to a table; a later row with the same id replaces the earlier one. */
  add(table: string, row: Row, key = "id"): void {
    // Shifts and partner work linked by a guess say so on the row itself.
    if (this.lastGuess && row.driver_id === this.lastGuess.person.id && (table === "shifts" || table === "partner_work")) {
      row.note = [row.note, `Driver matched on ${this.lastGuess.how}: check`].filter(Boolean).join(" · ");
      this.lastGuess = null;
    }
    let t = this.tables.get(table);
    if (!t) this.tables.set(table, (t = new Map()));
    t.set(String(row[key]), row);
  }

  rows(table: string): Row[] {
    return [...(this.tables.get(table)?.values() ?? [])];
  }

  count(source: string, read: number, imported: number): void {
    const c = this.counts.get(source) ?? { read: 0, imported: 0 };
    c.read += read;
    c.imported += imported;
    this.counts.set(source, c);
  }

  person(nr: number): Person | undefined {
    return this.byNr.get(nr);
  }
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  const list = m.get(k);
  if (list) list.push(v);
  else m.set(k, [v]);
}

function tokenKey(n: string): string {
  return n.split(" ").sort().join(" ");
}

function subsetEither(a: string[], b: string[]): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < 2) return false;
  const pool = [...long];
  for (const t of short) {
    const i = pool.indexOf(t);
    if (i < 0) return false;
    pool.splice(i, 1);
  }
  return true;
}

function overrideKey(source: string, name: string): string {
  return `${source.trim().toLowerCase()}|${normName(name)}`;
}

export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === "," || ch === ";") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

export function csvCell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
