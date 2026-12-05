/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

/**
 * A small read-only .xlsx/.xlsm reader: just enough to pull cell values out of
 * the back-office workbooks, with no dependency to install. Formulas are read
 * as their last computed value, and macros are never run (they are not read).
 */

/** A date or time cell, as Excel stores it: days since 1899-12-30. */
export class ExcelDate {
  readonly serial: number;
  constructor(serial: number) {
    this.serial = serial;
  }
  /** "2026-12-05", or null when the cell holds only a time. */
  get date(): string | null {
    if (this.serial < 1) return null;
    return new Date(Math.round((Math.floor(this.serial) - 25569) * 86400000)).toISOString().slice(0, 10);
  }
  /** Minutes after midnight. */
  get minutes(): number {
    return Math.round((this.serial - Math.floor(this.serial)) * 1440) % 1440;
  }
}

export type Cell = string | number | boolean | ExcelDate | null;

type ZipEntry = { name: string; method: number; size: number; offset: number };

function zipEntries(buf: Buffer): Map<string, ZipEntry> {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("Not an Excel file (no zip directory).");
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = new Map<string, ZipEntry>();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Damaged zip directory.");
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    out.set(name, { name, method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function unzip(buf: Buffer, e: ZipEntry): string {
  const nameLen = buf.readUInt16LE(e.offset + 26);
  const extraLen = buf.readUInt16LE(e.offset + 28);
  const start = e.offset + 30 + nameLen + extraLen;
  const data = buf.subarray(start, start + e.size);
  if (e.method === 0) return data.toString("utf8");
  if (e.method === 8) return inflateRawSync(data).toString("utf8");
  throw new Error(`Unsupported compression in ${e.name}.`);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function unescapeXml(s: string): string {
  return s
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, code: string) => {
      if (code[0] === "#")
        return String.fromCodePoint(code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10));
      return ENTITIES[code] ?? m;
    })
    .replace(/_x([0-9A-F]{4})_/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/** The text of an <si> or <is> element, without phonetic hints. */
function richText(xml: string): string {
  const plain = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let out = "";
  for (const m of plain.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) out += m[1];
  return unescapeXml(out);
}

function attr(attrs: string, name: string): string | undefined {
  return new RegExp(`\\b${name}="([^"]*)"`).exec(attrs)?.[1];
}

function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);

function isDateFormat(code: string): boolean {
  const bare = code
    .replace(/"[^"]*"/g, "")
    .replace(/\\./g, "")
    .replace(/\[[^\]]*\]/g, "");
  return /[dmyhs]/i.test(bare) && !/^[#0.,%\s]*$/.test(bare);
}

export class Workbook {
  private buf: Buffer;
  private entries: Map<string, ZipEntry>;
  private shared: string[] = [];
  private dateStyles: boolean[] = [];
  private sheetPaths = new Map<string, string>();

  constructor(path: string) {
    this.buf = readFileSync(path);
    this.entries = zipEntries(this.buf);
    const read = (name: string) => {
      const e = this.entries.get(name);
      return e ? unzip(this.buf, e) : "";
    };

    for (const m of read("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)) this.shared.push(richText(m[1]));

    const styles = read("xl/styles.xml");
    const custom = new Map<number, string>();
    for (const m of styles.matchAll(/<numFmt\b([^>]*)\/?>/g)) {
      const id = Number(attr(m[1], "numFmtId"));
      custom.set(id, unescapeXml(attr(m[1], "formatCode") ?? ""));
    }
    const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? "";
    for (const m of xfs.matchAll(/<xf\b([^>]*)\/?>/g)) {
      const id = Number(attr(m[1], "numFmtId") ?? 0);
      this.dateStyles.push(BUILTIN_DATE_FORMATS.has(id) || (custom.has(id) && isDateFormat(custom.get(id)!)));
    }

    const rels = new Map<string, string>();
    for (const m of read("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      const target = attr(m[1], "Target") ?? "";
      rels.set(attr(m[1], "Id") ?? "", target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    }
    for (const m of read("xl/workbook.xml").matchAll(/<sheet\b([^>]*)\/?>/g)) {
      const name = unescapeXml(attr(m[1], "name") ?? "");
      const rid = attr(m[1], "r:id") ?? "";
      if (rels.has(rid)) this.sheetPaths.set(name, rels.get(rid)!);
    }
  }

  get sheetNames(): string[] {
    return [...this.sheetPaths.keys()];
  }

  /** Every row of a sheet as an array of cells (index 0 = column A). Row 1 is rows[0]. */
  rows(sheet: string): Cell[][] {
    const path = this.sheetPaths.get(sheet);
    const entry = path ? this.entries.get(path) : undefined;
    if (!entry) throw new Error(`Sheet "${sheet}" not found.`);
    const xml = unzip(this.buf, entry);
    const out: Cell[][] = [];
    for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const rowNumber = Number(attr(rm[1], "r") ?? out.length + 1);
      const row: Cell[] = [];
      for (const cm of (rm[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cm[1];
        const body = cm[2] ?? "";
        const ref = attr(attrs, "r");
        const col = ref ? columnIndex(ref) : row.length;
        row[col] = this.value(attrs, body);
      }
      for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = null;
      out[rowNumber - 1] = row;
    }
    for (let i = 0; i < out.length; i++) if (!out[i]) out[i] = [];
    return out;
  }

  private value(attrs: string, body: string): Cell {
    const type = attr(attrs, "t") ?? "n";
    const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
    switch (type) {
      case "s":
        return v === undefined ? null : (this.shared[Number(v)] ?? null);
      case "inlineStr":
        return richText(/<is>([\s\S]*?)<\/is>/.exec(body)?.[1] ?? "");
      case "str":
        return v === undefined ? null : unescapeXml(v);
      case "b":
        return v === "1";
      case "e":
        return null; // #N/A, #REF!, #VALUE!, ...: no value
      case "d": {
        if (!v) return null;
        const ms = Date.parse(v.length <= 10 ? `${v}T00:00:00Z` : `${v}Z`);
        return Number.isNaN(ms) ? null : new ExcelDate(ms / 86400000 + 25569);
      }
      default: {
        if (v === undefined || v === "") return null;
        const n = Number(v);
        if (Number.isNaN(n)) return null;
        const style = Number(attr(attrs, "s") ?? 0);
        return this.dateStyles[style] ? new ExcelDate(n) : n;
      }
    }
  }
}

/**
 * Rows as objects keyed by header text. The header row is 1-based like Excel.
 * Columns whose header matches `skip` are never read (passwords, PINs).
 */
export function table(
  wb: Workbook,
  sheet: string,
  headerRow: number,
  skip: RegExp = /pin|wachtwoord|password|login/i,
): { row: number; get: (header: string) => Cell }[] {
  const rows = wb.rows(sheet);
  const header = (rows[headerRow - 1] ?? []).map((h) => (h === null ? "" : String(h).replace(/\s+/g, " ").trim()));
  const index = new Map<string, number>();
  header.forEach((h, i) => {
    if (h && !skip.test(h) && !index.has(h)) index.set(h, i);
  });
  const out: { row: number; get: (header: string) => Cell }[] = [];
  for (let r = headerRow; r < rows.length; r++) {
    const cells = rows[r];
    if (!cells.some((c) => c !== null && c !== "")) continue;
    out.push({
      row: r + 1,
      get(h: string) {
        if (skip.test(h)) throw new Error(`Column "${h}" holds credentials and is never read.`);
        const i = index.get(h);
        if (i === undefined) throw new Error(`Sheet "${sheet}" has no column "${h}".`);
        return cells[i] ?? null;
      },
    });
  }
  return out;
}
