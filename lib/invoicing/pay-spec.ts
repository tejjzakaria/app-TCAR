/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { eur, num } from "@/lib/dates";

/**
 * A driver's pay specification for one partner statement: an A4 statement
 * from Team Cargo to the driver with the pay per route (and the services
 * behind it), what comes off it (van rent, fuel, fines, advance) and what is
 * left to pay. Not a VAT invoice: amounts are without VAT, and it says so.
 *
 * Built in the browser from what the statement page already shows (see
 * downloadPaySpec), so nothing is stored.
 */

export type PaySpecLine = { date: string | null; description: string; quantity: number | null; rate: number; amount: number };
export type PaySpecRoute = { code: string; label: string | null; pay: number | null; lines: PaySpecLine[] };
export type PaySpec = {
  company: { name: string; address: string | null; kvk: string | null; email: string | null; phone: string | null } | null;
  driver: { name: string; address: string[]; ibanLast4: string | null };
  partner: string;
  statementNumber: string | null;
  period: string;
  /** The day it is made, already formatted ("7 dec 2026"). */
  date: string;
  routes: PaySpecRoute[];
  pay: number;
  vanRent: number;
  fuel: number;
  fines: number;
  advance: number;
};
export type PaySpecTexts = {
  title: string;
  date: string;
  from: string;
  to: string;
  kvk: string;
  partner: string;
  statement: string;
  period: string;
  routes: string;
  colWork: string;
  colQty: string;
  colRate: string;
  colAmount: string;
  pay: string;
  vanRent: string;
  fuel: string;
  fines: string;
  advance: string;
  toPay: string;
  /** Below the total when it is negative: the driver owes Team Cargo `amount`. */
  owed: (amount: string) => string;
  noVat: string;
  paidTo: (last4: string) => string;
  noPay: string;
  page: (n: number, total: number) => string;
};
export type PaySpecAssets = { display: ArrayBuffer; body: ArrayBuffer; bodyBold: ArrayBuffer; mark: ArrayBuffer };

const MM = 72 / 25.4;
const W = 210 * MM; // A4
const H = 297 * MM;
const X0 = 18 * MM;
const X1 = W - 18 * MM;
const BOTTOM = 24 * MM;

const INK = rgb(0.059, 0.09, 0.071); // #0F1712
const MUTED = rgb(0.31, 0.357, 0.325); // #4F5B53
const GREEN = rgb(0, 0.467, 0.235); // #00773C
const DEEP = rgb(0, 0.408, 0.22); // #006838
const SOFT = rgb(0.937, 0.965, 0.945); // #EFF6F1
const LINE = rgb(0.86, 0.898, 0.871); // #DBE5DE
const CRIT = rgb(0.698, 0.133, 0.133); // #B22222

type Fonts = { display: PDFFont; body: PDFFont; bold: PDFFont };

// Columns of the work table: right edges of quantity, rate and amount.
const COL_AMOUNT = X1;
const COL_RATE = X1 - 30 * MM;
const COL_QTY = X1 - 56 * MM;
const WORK_W = COL_QTY - 18 * MM - X0;

const money = (v: number) => eur(v, 2);

/** The text, shortened with "…" until it fits in `maxW`. */
function fit(text: string, font: PDFFont, size: number, maxW: number) {
  if (font.widthOfTextAtSize(text, size) <= maxW) return text;
  let s = text;
  while (s.length > 1 && font.widthOfTextAtSize(`${s}…`, size) > maxW) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

/** Plain text that the embedded fonts can show: no line breaks or tabs. */
const clean = (s: string) => s.replace(/[\r\n\t]+/g, " ").trim();

function right(page: PDFPage, text: string, font: PDFFont, size: number, x: number, y: number, color = INK) {
  page.drawText(text, { x: x - font.widthOfTextAtSize(text, size), y, size, font, color });
}

/** The Team Cargo mark and wordmark, with the top of the mark at `top`. */
function drawBrand(page: PDFPage, fonts: Fonts, mark: PDFImage, top: number, h: number) {
  const w = (mark.width / mark.height) * h;
  page.drawImage(mark, { x: X0, y: top - h, width: w, height: h });
  const size = h * 0.5;
  const y = top - h / 2 - size * 0.36;
  page.drawText("TEAM", { x: X0 + w + 2.4 * MM, y, size, font: fonts.display, color: INK });
  page.drawText("CARGO", {
    x: X0 + w + 2.4 * MM + fonts.display.widthOfTextAtSize("TEAM ", size),
    y,
    size,
    font: fonts.display,
    color: GREEN,
  });
}

/** Draws the specification; returns the PDF bytes. */
export async function buildPaySpec(spec: PaySpec, t: PaySpecTexts, assets: PaySpecAssets): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${t.title} ${spec.driver.name}${spec.statementNumber ? ` ${spec.statementNumber}` : ""}`);
  doc.setAuthor(spec.company?.name ?? "Team Cargo");
  const fonts: Fonts = {
    display: await doc.embedFont(assets.display, { subset: true }),
    body: await doc.embedFont(assets.body, { subset: true }),
    bold: await doc.embedFont(assets.bodyBold, { subset: true }),
  };
  const mark = await doc.embedPng(assets.mark);

  let page = doc.addPage([W, H]);
  let y = H - 18 * MM;

  // ── Header: brand left, title and date right ─────────────────────────────
  drawBrand(page, fonts, mark, y, 10 * MM);
  right(page, t.title, fonts.display, 17, X1, y - 6 * MM);
  right(page, `${t.date} ${spec.date}`, fonts.body, 9, X1, y - 11 * MM, MUTED);
  y -= 22 * MM;

  // ── From / to ───────────────────────────────────────────────────────────
  const colW = (X1 - X0) / 2 - 6 * MM;
  const block = (x: number, label: string, title: string, lines: string[]) => {
    page.drawText(label.toUpperCase(), { x, y, size: 7.5, font: fonts.bold, color: DEEP });
    page.drawText(fit(clean(title), fonts.bold, 11, colW), { x, y: y - 5.6 * MM, size: 11, font: fonts.bold, color: INK });
    lines.forEach((l, i) =>
      page.drawText(fit(clean(l), fonts.body, 9, colW), { x, y: y - 10.6 * MM - i * 4.4 * MM, size: 9, font: fonts.body, color: MUTED }),
    );
    return 10.6 * MM + Math.max(0, lines.length - 1) * 4.4 * MM;
  };
  const c = spec.company;
  const fromLines = c
    ? [c.address, [c.email, c.phone].filter(Boolean).join("  ·  "), c.kvk ? `${t.kvk} ${c.kvk}` : null].filter((l): l is string => !!l)
    : [];
  const toLines = [...spec.driver.address];
  const used = Math.max(block(X0, t.from, c?.name ?? "Team Cargo", fromLines), block(X0 + colW + 12 * MM, t.to, spec.driver.name, toLines));
  y -= used + 10 * MM;

  // ── Statement facts in a soft band ─────────────────────────────────────
  const facts: [string, string][] = [
    [t.partner, spec.partner],
    [t.statement, spec.statementNumber ?? "—"],
    [t.period, spec.period],
    [t.routes, String(spec.routes.length)],
  ];
  const bandH = 14 * MM;
  page.drawRectangle({ x: X0, y: y - bandH, width: X1 - X0, height: bandH, color: SOFT });
  // Statement numbers can be long ("GLS-SB-202602-715"); the route count is short.
  const weights = [1, 1.35, 1.1, 0.55];
  const unit = (X1 - X0 - 5 * MM) / weights.reduce((a, b) => a + b, 0);
  let x = X0 + 5 * MM;
  facts.forEach(([label, value], i) => {
    const w = weights[i] * unit;
    const size = Math.max(8, Math.min(10, (10 * (w - 4 * MM)) / fonts.bold.widthOfTextAtSize(clean(value), 10)));
    page.drawText(label.toUpperCase(), { x, y: y - 5.2 * MM, size: 7, font: fonts.bold, color: DEEP });
    page.drawText(fit(clean(value), fonts.bold, size, w - 4 * MM), { x, y: y - 10.4 * MM, size, font: fonts.bold, color: INK });
    x += w;
  });
  y -= bandH + 10 * MM;

  // ── Work: each route with its pay, and the services behind it ──────────
  const tableHead = () => {
    page.drawText(t.colWork, { x: X0, y, size: 8, font: fonts.bold, color: MUTED });
    right(page, t.colQty, fonts.bold, 8, COL_QTY, y, MUTED);
    right(page, t.colRate, fonts.bold, 8, COL_RATE, y, MUTED);
    right(page, t.colAmount, fonts.bold, 8, COL_AMOUNT, y, MUTED);
    y -= 2.6 * MM;
    page.drawLine({ start: { x: X0, y }, end: { x: X1, y }, thickness: 0.8, color: INK });
    y -= 5.4 * MM;
  };
  /** Room for `need` more points on this page, else a new page (with the table head again while in the table). */
  const room = (need: number, head = true) => {
    if (y - need >= BOTTOM) return;
    page = doc.addPage([W, H]);
    y = H - 18 * MM;
    if (head) tableHead();
  };

  tableHead();
  for (const r of spec.routes) {
    room(5.4 * MM + Math.min(r.lines.length, 1) * 4.6 * MM);
    const name = [r.code, r.label].filter(Boolean).join("  ·  ");
    page.drawText(fit(clean(name), fonts.bold, 10, COL_QTY - X0), { x: X0, y, size: 10, font: fonts.bold, color: INK });
    if (r.pay === null) right(page, t.noPay, fonts.body, 9, COL_AMOUNT, y, MUTED);
    else right(page, money(r.pay), fonts.bold, 10, COL_AMOUNT, y);
    y -= 5 * MM;
    for (const l of r.lines) {
      room(4.6 * MM);
      const what = [l.date, l.description].filter(Boolean).join("  ·  ");
      page.drawText(fit(clean(what), fonts.body, 8.5, WORK_W), { x: X0 + 4 * MM, y, size: 8.5, font: fonts.body, color: MUTED });
      if (l.quantity !== null) right(page, num(l.quantity, 2), fonts.body, 8.5, COL_QTY, y, MUTED);
      right(page, money(l.rate), fonts.body, 8.5, COL_RATE, y, MUTED);
      right(page, money(l.amount), fonts.body, 8.5, COL_AMOUNT, y, MUTED);
      y -= 4.4 * MM;
    }
    y -= 1.4 * MM;
    page.drawLine({ start: { x: X0, y: y + 2.6 * MM }, end: { x: X1, y: y + 2.6 * MM }, thickness: 0.5, color: LINE });
    y -= 2.2 * MM;
  }

  // ── Totals: pay, what comes off, what is left ──────────────────────────
  const deductions: [string, number][] = [
    [t.vanRent, spec.vanRent],
    [t.fuel, spec.fuel],
    [t.fines, spec.fines],
    [t.advance, spec.advance],
  ];
  const toPay = Math.round((spec.pay - deductions.reduce((s, [, v]) => s + v, 0)) * 100) / 100;
  const notes = [t.noVat, ...(spec.driver.ibanLast4 && toPay > 0 ? [t.paidTo(spec.driver.ibanLast4)] : [])];
  room(4 * MM + 7 * 5.6 * MM + 12 * MM + notes.length * 4.6 * MM, false);
  y -= 4 * MM;
  const labelX = X1 - 78 * MM;
  const row = (label: string, value: string, bold = false, color = INK) => {
    page.drawText(label, { x: labelX, y, size: 10, font: bold ? fonts.bold : fonts.body, color: bold ? INK : MUTED });
    right(page, value, bold ? fonts.bold : fonts.body, 10, COL_AMOUNT, y, color);
    y -= 5.6 * MM;
  };
  row(t.pay, money(spec.pay), true);
  for (const [label, v] of deductions) row(label, v > 0 ? `− ${money(v)}` : money(0));
  y += 1.6 * MM;
  page.drawLine({ start: { x: labelX, y }, end: { x: X1, y }, thickness: 0.8, color: INK });
  y -= 7.4 * MM;
  const owed = toPay < 0;
  page.drawText(t.toPay, { x: labelX, y, size: 12, font: fonts.display, color: INK });
  right(page, money(toPay), fonts.display, 13, COL_AMOUNT, y, owed ? CRIT : GREEN);
  y -= 12 * MM;
  if (owed) {
    page.drawText(t.owed(money(-toPay)), { x: X0, y, size: 9, font: fonts.bold, color: CRIT, maxWidth: X1 - X0 });
    y -= 5 * MM;
  }
  for (const n of notes) {
    page.drawText(n, { x: X0, y, size: 8.5, font: fonts.body, color: MUTED, maxWidth: X1 - X0 });
    y -= 4.6 * MM;
  }

  // ── Footer on every page ─────────────────────────────────────────────────
  const pages = doc.getPages();
  const foot = [c?.name ?? "Team Cargo", c?.kvk ? `${t.kvk} ${c.kvk}` : null, c?.email].filter(Boolean).join("  ·  ");
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: X0, y: 14 * MM }, end: { x: X1, y: 14 * MM }, thickness: 0.5, color: LINE });
    p.drawText(fit(clean(foot), fonts.body, 7.5, X1 - X0 - 30 * MM), { x: X0, y: 10 * MM, size: 7.5, font: fonts.body, color: MUTED });
    right(p, t.page(i + 1, pages.length), fonts.body, 7.5, X1, 10 * MM, MUTED);
  });

  return doc.save();
}

/** Builds the specification and saves it as `<fileName>.pdf`. */
export async function downloadPaySpec(spec: PaySpec, t: PaySpecTexts, fileName: string): Promise<void> {
  const get = (path: string) =>
    fetch(path).then((r) => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.arrayBuffer();
    });
  const [display, body, bodyBold, mark] = await Promise.all([
    get("/fonts/sign/unbounded-latin-700-normal.woff"),
    get("/fonts/sign/inter-latin-400-normal.woff"),
    get("/fonts/sign/inter-latin-600-normal.woff"),
    get("/brand/mark.png"),
  ]);
  const bytes = await buildPaySpec(spec, t, { display, body, bodyBold, mark });
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileName.replace(/[\\/:*?"<>|]+/g, " ").trim()}.pdf`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
