/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";
import en from "@/lib/i18n/en/fleet";
import type { Locale } from "@/lib/i18n/locale";
import nl from "@/lib/i18n/nl/fleet";
import { showPlate, vanQrText } from "@/lib/van-check";

/**
 * The windshield stickers: A4 sheets (landscape) with four stickers each and
 * dashed lines to cut along. A sticker has the Team Cargo logo, the number
 * plate in large type, the make and model and the kind of vehicle, and the
 * same QR code three times in a row, so a scratched or dirty code still leaves
 * others to scan.
 *
 * The QR code holds "TEAMCARGO:<plate>:<the van's code>" (vanQrText). Only a
 * sticker from Fleet has the code, so only it starts a van check. It is no
 * link: a link would open the browser instead of the Home Screen app, where
 * the driver is not signed in.
 *
 * The texts come from the fleet dictionaries, in the portal's language first
 * and the other language under it. Built in the browser (see downloadQrSigns)
 * so nothing is stored.
 */

export type SignVan = { plate: string; code: string; model?: string | null; vehicleClass?: string | null };
export type SignAssets = { display: ArrayBuffer; body: ArrayBuffer; bodyBold: ArrayBuffer; mark: ArrayBuffer };
type StickerText = (typeof en)["sticker"];

const MM = 72 / 25.4;
const PAGE_W = 297 * MM; // A4, landscape
const PAGE_H = 210 * MM;
const CELL_W = PAGE_W / 2; // four stickers to a sheet
const CELL_H = PAGE_H / 2;
/** White around each sticker inside its cell, so a printer's margin never cuts into it. */
const INSET = 5 * MM;
const CARD_W = CELL_W - 2 * INSET; // 138.5 mm
const CARD_H = CELL_H - 2 * INSET; // 95 mm
const PAD = 6 * MM;

const INK = rgb(0.059, 0.09, 0.071); // #0F1712
const MUTED = rgb(0.31, 0.357, 0.325); // #4F5B53
const GREEN = rgb(0, 0.467, 0.235); // #00773C
const DEEP = rgb(0, 0.408, 0.22); // #006838
const MINT = rgb(0.784, 0.902, 0.82); // #C8E6D1
const LINE = rgb(0.86, 0.898, 0.871); // #DBE5DE
const CUT = rgb(0.6, 0.64, 0.61);
const PLATE = rgb(0.969, 0.776, 0); // #F7C600
const EU = rgb(0.078, 0.231, 0.62); // #143B9E
const WHITE = rgb(1, 1, 1);

type Fonts = { display: PDFFont; body: PDFFont; bodyBold: PDFFont; plate: PDFFont };

/** A rounded rectangle as an SVG path, for drawSvgPath (y grows downwards from the given corner). */
const rounded = (w: number, h: number, r: number) =>
  `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;

/** The same, with only the bottom corners rounded. */
const roundedBottom = (w: number, h: number, r: number) => `M0 0H${w}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}Z`;

/** The largest size up to `max` at which the text fits `width`. */
const fit = (text: string, font: PDFFont, max: number, width: number) => Math.min(max, (max * width) / font.widthOfTextAtSize(text, max));

/** Text centred on x, with its baseline at y. */
function centred(page: PDFPage, text: string, font: PDFFont, size: number, y: number, color: ReturnType<typeof rgb>, x: number) {
  page.drawText(text, { x: x - font.widthOfTextAtSize(text, size) / 2, y, size, font, color });
}

/** The QR code's dark modules, as runs of rectangles, in a square of `size` with its top-left at (x, top). */
function drawQr(page: PDFPage, text: string, x: number, top: number, size: number) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "Q" });
  const n = qr.modules.size;
  const m = size / n;
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!qr.modules.get(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && qr.modules.get(r, c)) c++;
      // A hair wider and taller, so neighbouring modules never show a seam.
      page.drawRectangle({ x: x + start * m, y: top - (r + 1) * m - 0.05, width: (c - start) * m + 0.05, height: m + 0.1, color: INK });
    }
  }
}

/** A Dutch number plate, `w` by `h` with its top-left at (x, top): yellow, black edge, blue EU band with NL. */
function drawPlate(page: PDFPage, plate: string, fonts: Fonts, x: number, top: number, w: number, h: number) {
  const k = h / (17 * MM);
  const r = 2.2 * MM * k;
  const band = 7 * MM * k;
  page.drawSvgPath(rounded(w, h, r), { x, y: top, color: PLATE, borderColor: INK, borderWidth: 1.4 });
  page.drawSvgPath(`M${r} 0H${band}V${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`, {
    x: x + 0.7,
    y: top - 0.7,
    color: EU,
    scale: (h - 1.4) / h,
  });
  // The ring of stars, as twelve dots.
  const cx = x + 0.7 + band / 2 - 0.3;
  const cy = top - h * 0.36;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    page.drawCircle({ x: cx + Math.cos(a) * 1.27 * MM * k, y: cy + Math.sin(a) * 1.27 * MM * k, size: 0.45 * k, color: PLATE });
  }
  centred(page, "NL", fonts.plate, 7 * k, top - h + 2.4 * MM * k, WHITE, cx);

  const text = showPlate(plate);
  const size = fit(text, fonts.plate, h * 0.62, w - band - 6 * MM);
  centred(page, text, fonts.plate, size, top - h / 2 - size * 0.36, INK, x + band + (w - band) / 2);
}

/**
 * The make and model in up to two lines that fit `width`: one line as large
 * as it fits (down to 9 pt), else split at a space, else smaller still.
 */
function modelLines(text: string, font: PDFFont, width: number): { lines: string[]; size: number } {
  const one = fit(text, font, 12, width);
  if (one >= 9) return { lines: [text], size: one };
  const words = text.split(/\s+/);
  let best: { lines: string[]; size: number } = { lines: [text], size: Math.max(6, one) };
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const size = Math.min(10, ...lines.map((l) => fit(l, font, 10, width)));
    if (size > best.size) best = { lines, size };
  }
  return best;
}

/** A small pill with text, its top-left at (x, top). Returns its width. */
function pill(page: PDFPage, text: string, font: PDFFont, size: number, x: number, top: number, fill = MINT, ink = DEEP) {
  const h = 5.2 * MM;
  const w = font.widthOfTextAtSize(text, size) + 5 * MM;
  page.drawSvgPath(rounded(w, h, h / 2), { x, y: top, color: fill });
  page.drawText(text, { x: x + 2.5 * MM, y: top - h / 2 - size * 0.35, size, font, color: ink });
  return w;
}

/** "BUSCHECK · VAN CHECK", or one of them when both languages say the same. */
const both = (a: string, b: string) => (a === b ? a : `${a} · ${b}`);

/** One sticker, with its top-left corner at (x0, top). */
function drawSticker(page: PDFPage, van: SignVan, x0: number, top: number, fonts: Fonts, mark: PDFImage, main: StickerText, alt: StickerText) {
  page.drawSvgPath(rounded(CARD_W, CARD_H, 4 * MM), { x: x0, y: top, color: WHITE, borderColor: LINE, borderWidth: 0.8 });

  // Logo: the cube mark and TEAM CARGO.
  const markH = 8 * MM;
  const markW = (mark.width / mark.height) * markH;
  const logoTop = top - PAD;
  page.drawImage(mark, { x: x0 + PAD, y: logoTop - markH, width: markW, height: markH });
  const wordSize = 10.5;
  const wordY = logoTop - markH / 2 - wordSize * 0.36;
  const team = "TEAM ";
  page.drawText(team, { x: x0 + PAD + markW + 2.4 * MM, y: wordY, size: wordSize, font: fonts.display, color: INK });
  page.drawText("CARGO", {
    x: x0 + PAD + markW + 2.4 * MM + fonts.display.widthOfTextAtSize(team, wordSize),
    y: wordY,
    size: wordSize,
    font: fonts.display,
    color: GREEN,
  });

  // What it is for, top right.
  const label = both(main.label, alt.label);
  const labelSize = 6.5;
  const labelW = fonts.bodyBold.widthOfTextAtSize(label, labelSize) + 5 * MM;
  pill(page, label, fonts.bodyBold, labelSize, x0 + CARD_W - PAD - labelW, logoTop - markH / 2 + 2.6 * MM);

  // The plate, and beside it the make and model and the kind of vehicle.
  const plateTop = top - 18 * MM;
  const plateW = 70 * MM;
  const plateH = 18 * MM;
  drawPlate(page, van.plate, fonts, x0 + PAD, plateTop, plateW, plateH);

  const infoX = x0 + PAD + plateW + 5 * MM;
  const infoW = x0 + CARD_W - PAD - infoX;
  const model = van.model?.trim();
  const kind = van.vehicleClass?.trim();
  const kindText = kind ? both(main.classes[kind] ?? kind, alt.classes[kind] ?? kind).toUpperCase() : null;
  const block: { lines: string[]; size: number } | null = model ? modelLines(model, fonts.display, infoW) : null;
  const lineH = block ? block.size * 1.25 : 0;
  const blockH = (block ? block.lines.length * lineH : 0) + (block && kindText ? 2 * MM : 0) + (kindText ? 5.2 * MM : 0);
  // Centred on the plate's height.
  let y = plateTop - (plateH - blockH) / 2;
  if (block) {
    for (const line of block.lines) {
      page.drawText(line, { x: infoX, y: y - block.size * 0.95, size: block.size, font: fonts.display, color: INK });
      y -= lineH;
    }
    if (kindText) y -= 2 * MM;
  }
  if (kindText) {
    const size = Math.min(6.5, fit(kindText, fonts.bodyBold, 6.5, infoW - 5 * MM));
    pill(page, kindText, fonts.bodyBold, size, infoX, y, rgb(0.95, 0.965, 0.955), MUTED);
  }

  // The same QR code three times, evenly spread, each with white around it.
  const qr = 32 * MM;
  const qrTop = top - 42 * MM;
  const text = vanQrText(van.plate, van.code);
  for (let i = 0; i < 3; i++) {
    const cx = x0 + (CARD_W * (2 * i + 1)) / 6;
    drawQr(page, text, cx - qr / 2, qrTop, qr);
  }

  // How: a green band along the bottom, both languages.
  const band = 15 * MM;
  const bandTop = top - CARD_H + band;
  page.drawSvgPath(roundedBottom(CARD_W, band, 4 * MM), { x: x0, y: bandTop, color: DEEP });
  const room = CARD_W - 2 * PAD;
  const line1 = `${main.scan}  ·  ${main.how}`;
  const line2 = `${alt.scan}  ·  ${alt.how}`;
  const mid = x0 + CARD_W / 2;
  centred(page, line1, fonts.bodyBold, fit(line1, fonts.bodyBold, 9, room), bandTop - 6.4 * MM, WHITE, mid);
  if (line2 !== line1) centred(page, line2, fonts.body, fit(line2, fonts.body, 7.5, room), bandTop - 11 * MM, MINT, mid);
}

/** Dashed lines between the four stickers on a sheet. */
function drawCutLines(page: PDFPage) {
  const style = { thickness: 0.5, color: CUT, dashArray: [3, 3] };
  page.drawLine({ start: { x: CELL_W, y: 0 }, end: { x: CELL_W, y: PAGE_H }, ...style });
  page.drawLine({ start: { x: 0, y: CELL_H }, end: { x: PAGE_W, y: CELL_H }, ...style });
}

/** The two languages: the portal's first, then the other. */
function texts(locale: Locale): { main: StickerText; alt: StickerText } {
  return locale === "nl" ? { main: nl.sticker, alt: en.sticker } : { main: en.sticker, alt: nl.sticker };
}

/** Four stickers to an A4 sheet, in the order given (left to right, top to bottom). */
export async function buildQrSigns(vans: SignVan[], assets: SignAssets, locale: Locale): Promise<Uint8Array> {
  const { main, alt } = texts(locale);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(vans.length === 1 ? `QR ${showPlate(vans[0].plate)}` : main.docTitle);
  doc.setAuthor("Team Cargo");
  const fonts: Fonts = {
    display: await doc.embedFont(assets.display, { subset: true }),
    body: await doc.embedFont(assets.body, { subset: true }),
    bodyBold: await doc.embedFont(assets.bodyBold, { subset: true }),
    plate: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  const mark = await doc.embedPng(assets.mark);
  for (let i = 0; i < vans.length; i += 4) {
    const page = doc.addPage([PAGE_W, PAGE_H]);
    drawCutLines(page);
    vans.slice(i, i + 4).forEach((van, slot) => {
      const col = slot % 2;
      const row = Math.floor(slot / 2);
      drawSticker(page, van, col * CELL_W + INSET, PAGE_H - row * CELL_H - INSET, fonts, mark, main, alt);
    });
  }
  return doc.save();
}

/** Builds the stickers and saves the PDF: `QR V-482-TK.pdf`, or `QR stickers.pdf` for several. */
export async function downloadQrSigns(vans: SignVan[], locale: Locale): Promise<void> {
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
  const bytes = await buildQrSigns(vans, { display, body, bodyBold, mark }, locale);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = vans.length === 1 ? `QR ${showPlate(vans[0].plate)}.pdf` : `${texts(locale).main.docTitle}.pdf`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
