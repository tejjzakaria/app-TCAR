/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Reads a sheet of an .xlsx file as rows of cell text: the first one, or one
// by name. Enough for the exports partners send (FedEx's package list) and
// pivot tables saved with their values: plain values, shared or inline
// strings, any namespace prefix. Dates stay Excel serial numbers. Only the
// parts needed are unpacked, so a large workbook with many sheets stays cheap.

import "server-only";
import { inflateRawSync } from "node:zlib";

export class XlsxError extends Error {}

/** The files inside a zip archive, by name, each unpacked when first asked for. */
function unzip(buf: Buffer): Map<string, () => Buffer> {
  // End of central directory: the last "PK\x05\x06" in the file.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--)
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new XlsxError("not a zip file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, () => Buffer>();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new XlsxError("broken zip directory");
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new XlsxError("broken zip entry");
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    if (method === 0) out.set(name, () => raw);
    else if (method === 8) {
      let done: Buffer | null = null;
      out.set(name, () => (done ??= inflateRawSync(raw)));
    }
  }
  return out;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e],
  );

/** The text of every <t> inside a piece of XML, joined. */
const texts = (xml: string) => [...xml.matchAll(/<(?:\w+:)?t(?:\s[^>]*?)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => decode(m[1])).join("");

/** "AB12" → 27 */
function column(ref: string) {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

/** A workbook's sheet names, in order, and any sheet's rows (the first when no name is given). */
export function openXlsx(file: Buffer): { sheets: string[]; rows: (name?: string) => string[][] } {
  const files = unzip(file);
  const text = (name: string) => files.get(name)?.()?.toString("utf8") ?? null;
  const workbook = text("xl/workbook.xml") ?? "";
  const rels = text("xl/_rels/workbook.xml.rels");
  const list = [...workbook.matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)].map((m) => ({
    name: decode(m[0].match(/\sname="([^"]*)"/)?.[1] ?? ""),
    rid: m[0].match(/\s(?:\w+:)?id="([^"]+)"/)?.[1] ?? null,
  }));
  let shared: string[] | null = null;

  const rows = (name?: string) => {
    const entry = name === undefined ? list[0] : list.find((x) => x.name === name);
    if (name !== undefined && !entry) throw new XlsxError(`no sheet ${name}`);
    let path = "xl/worksheets/sheet1.xml";
    if (entry?.rid && rels) {
      const rel = [...rels.matchAll(/<(?:\w+:)?Relationship\s[^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${entry.rid}"`));
      const target = rel?.match(/Target="([^"]+)"/)?.[1];
      if (target) path = target.startsWith("/") ? target.slice(1) : target.startsWith("xl/") ? target : `xl/${target}`;
    }
    const sheet = text(path);
    if (sheet === null) throw new XlsxError("no sheet");
    shared ??= [...(text("xl/sharedStrings.xml") ?? "").matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => texts(m[1]));
    return sheetRows(sheet, shared);
  };
  return { sheets: list.map((x) => x.name), rows };
}

/** The first sheet's rows; each row is its cells' text, "" where a cell is empty. */
export function readFirstSheet(file: Buffer): string[][] {
  return openXlsx(file).rows();
}

/** A sheet's XML as rows of cell text. */
function sheetRows(sheet: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  for (const rm of sheet.matchAll(/<(?:\w+:)?row(?:\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const row: string[] = [];
    let next = 0;
    for (const cm of (rm[1] ?? "").matchAll(/<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const attrs = cm[1] ?? "";
      const body = cm[2] ?? "";
      const ref = attrs.match(/\sr="([A-Z]+\d*)"/)?.[1];
      const type = attrs.match(/\st="([^"]+)"/)?.[1];
      const v = body.match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
      let value = "";
      if (type === "s" && v !== undefined) value = shared[Number(v)] ?? "";
      else if (type === "inlineStr") value = texts(body);
      else if (v !== undefined) value = decode(v);
      const at = ref ? column(ref) : next;
      while (row.length < at) row.push("");
      row[at] = value;
      next = at + 1;
    }
    rows.push(row);
  }
  return rows;
}
