/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";
import { showPlate } from "@/lib/van-check";

/**
 * The QR sign for a van's windshield: an A6 page with the Team Cargo logo, a
 * large QR code, the number plate and how to scan it, in Dutch and English.
 *
 * The QR code holds just the plate ("V-482-TK"). A phone camera shows the
 * plate; the driver app's van check reads it (see plateFromQr). A link would
 * open the browser instead of the Home Screen app, where the driver is not
 * signed in.
 *
 * Built in the browser (see downloadQrSigns) so nothing is stored.
 */

export type SignVan = { plate: string; model?: string | null };
export type SignAssets = { display: ArrayBuffer; body: ArrayBuffer; bodyBold: ArrayBuffer; mark: ArrayBuffer };

const MM = 72 / 25.4;
const W = 105 * MM; // A6
const H = 148 * MM;

const INK = rgb(0.059, 0.09, 0.071); // #0F1712
const MUTED = rgb(0.31, 0.357, 0.325); // #4F5B53
const GREEN = rgb(0, 0.467, 0.235); // #00773C
const DEEP = rgb(0, 0.408, 0.22); // #006838
const MINT = rgb(0.784, 0.902, 0.82); // #C8E6D1
const LINE = rgb(0.86, 0.898, 0.871); // #DBE5DE
const PLATE = rgb(0.969, 0.776, 0); // #F7C600
const EU = rgb(0.078, 0.231, 0.62); // #143B9E
const WHITE = rgb(1, 1, 1);

type Fonts = { display: PDFFont; body: PDFFont; bodyBold: PDFFont; plate: PDFFont };

/** A rounded rectangle as an SVG path, for drawSvgPath (y grows downwards from the given corner). */
const rounded = (w: number, h: number, r: number) =>
  `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;

/** Text centred on x, with its baseline at y. */
function centred(page: PDFPage, text: string, font: PDFFont, size: number, y: number, color = INK, x = W / 2) {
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

/** A Dutch number plate: yellow, black edge, blue EU band with NL. */
function drawPlate(page: PDFPage, plate: string, fonts: Fonts, top: number) {
  const w = 74 * MM;
  const h = 17 * MM;
  const x = (W - w) / 2;
  const band = 7 * MM;
  page.drawSvgPath(rounded(w, h, 2.2 * MM), { x, y: top, color: PLATE, borderColor: INK, borderWidth: 1.4 });
  page.drawSvgPath(
    `M${2.2 * MM} 0H${band}V${h}H${2.2 * MM}A${2.2 * MM} ${2.2 * MM} 0 0 1 0 ${h - 2.2 * MM}V${2.2 * MM}A${2.2 * MM} ${2.2 * MM} 0 0 1 ${2.2 * MM} 0Z`,
    { x: x + 0.7, y: top - 0.7, color: EU, scale: (h - 1.4) / h },
  );
  // The ring of stars, as twelve dots.
  const cx = x + 0.7 + band / 2 - 0.3;
  const cy = top - h * 0.36;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    page.drawCircle({ x: cx + Math.cos(a) * 2.3 * MM * 0.55, y: cy + Math.sin(a) * 2.3 * MM * 0.55, size: 0.45, color: PLATE });
  }
  centred(page, "NL", fonts.plate, 7, top - h + 2.4 * MM, WHITE, cx);

  const text = showPlate(plate);
  const room = w - band - 6 * MM;
  const size = Math.min(30, (30 * room) / fonts.plate.widthOfTextAtSize(text, 30));
  centred(page, text, fonts.plate, size, top - h / 2 - size * 0.36, INK, x + band + (w - band) / 2);
}

function drawSign(page: PDFPage, van: SignVan, fonts: Fonts, mark: PDFImage) {
  const pad = 9 * MM;
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: WHITE });

  // Logo: the cube mark and TEAM CARGO.
  const markH = 9.5 * MM;
  const markW = (mark.width / mark.height) * markH;
  const logoTop = H - 8 * MM;
  page.drawImage(mark, { x: pad, y: logoTop - markH, width: markW, height: markH });
  const wordSize = 11.5;
  const wordY = logoTop - markH / 2 - wordSize * 0.36;
  const team = "TEAM ";
  page.drawText(team, { x: pad + markW + 2.6 * MM, y: wordY, size: wordSize, font: fonts.display, color: INK });
  page.drawText("CARGO", {
    x: pad + markW + 2.6 * MM + fonts.display.widthOfTextAtSize(team, wordSize),
    y: wordY,
    size: wordSize,
    font: fonts.display,
    color: GREEN,
  });

  // What to do.
  const label = "BUSCHECK · VAN CHECK";
  const labelSize = 6.5;
  const labelW = fonts.bodyBold.widthOfTextAtSize(label, labelSize) + 6 * MM;
  const labelTop = logoTop - markH - 5 * MM;
  page.drawSvgPath(rounded(labelW, 5.2 * MM, 2.6 * MM), { x: (W - labelW) / 2, y: labelTop, color: MINT });
  centred(page, label, fonts.bodyBold, labelSize, labelTop - 5.2 * MM / 2 - labelSize * 0.35, DEEP);
  centred(page, "Scan vóór je dienst", fonts.display, 15, labelTop - 12.5 * MM);
  centred(page, "Scan before your shift", fonts.body, 9.5, labelTop - 17.2 * MM, MUTED);

  // The QR code in a white card.
  const card = 57 * MM;
  const cardTop = labelTop - 21.5 * MM;
  page.drawSvgPath(rounded(card, card, 4 * MM), { x: (W - card) / 2, y: cardTop, color: WHITE, borderColor: LINE, borderWidth: 1 });
  const qr = card - 11 * MM;
  drawQr(page, showPlate(van.plate), (W - qr) / 2, cardTop - 5.5 * MM, qr);

  // The plate it belongs to.
  const plateTop = cardTop - card - 4.5 * MM;
  drawPlate(page, van.plate, fonts, plateTop);
  if (van.model) centred(page, van.model, fonts.body, 8.5, plateTop - 17 * MM - 4.4 * MM, MUTED);

  // How: a green band along the bottom.
  const band = 15 * MM;
  page.drawRectangle({ x: 0, y: 0, width: W, height: band, color: DEEP });
  centred(page, "Open de app  ›  Start buscheck  ›  QR-code", fonts.bodyBold, 8.5, band - 6.2 * MM, WHITE);
  centred(page, "Open the app  ›  Start van check  ›  QR code", fonts.body, 7.5, band - 10.6 * MM, MINT);
}

/** One A6 page per van, in the order given. */
export async function buildQrSigns(vans: SignVan[], assets: SignAssets): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(vans.length === 1 ? `QR ${showPlate(vans[0].plate)}` : "QR signs");
  doc.setAuthor("Team Cargo");
  const fonts: Fonts = {
    display: await doc.embedFont(assets.display, { subset: true }),
    body: await doc.embedFont(assets.body, { subset: true }),
    bodyBold: await doc.embedFont(assets.bodyBold, { subset: true }),
    plate: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  const mark = await doc.embedPng(assets.mark);
  for (const van of vans) drawSign(doc.addPage([W, H]), van, fonts, mark);
  return doc.save();
}

/** Builds the signs and saves the PDF: `QR V-482-TK.pdf`, or `QR signs.pdf` for several. */
export async function downloadQrSigns(vans: SignVan[]): Promise<void> {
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
  const bytes = await buildQrSigns(vans, { display, body, bodyBold, mark });
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = vans.length === 1 ? `QR ${showPlate(vans[0].plate)}.pdf` : "QR signs.pdf";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
