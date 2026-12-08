/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * Whether what the camera sees sits in the guide, from a small copy of the
 * picture (a few thousand pixels, read a few times a second). Simple image
 * checks, no face or document recognition: they only light the guide green,
 * they never stop a photo from being taken.
 */

/** Where the guide's frame is in the camera picture, in the video's own pixels. */
export type Box = { x: number; y: number; w: number; h: number };

/**
 * The part of the video shown inside an element on screen. The video fills
 * the screen with object-fit: cover, and a selfie is shown mirrored.
 * `grow` adds room around it (0.1 = a tenth of the width and height on each side).
 */
export function boxInVideo(video: HTMLVideoElement, el: Element, mirrored: boolean, grow = 0): Box | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;
  const v = video.getBoundingClientRect();
  const f = el.getBoundingClientRect();
  const scale = Math.max(v.width / vw, v.height / vh);
  // Not laid out yet (or hidden): nothing to measure.
  if (!(scale > 0) || !f.width || !f.height) return null;
  const left = v.left + (v.width - vw * scale) / 2;
  const top = v.top + (v.height - vh * scale) / 2;
  // Mirrored on screen: the frame's left edge shows the video's right side.
  const fl = mirrored ? v.left + v.right - f.right : f.left;
  let x = (fl - left) / scale - (f.width / scale) * grow;
  let y = (f.top - top) / scale - (f.height / scale) * grow;
  let w = (f.width / scale) * (1 + 2 * grow);
  let h = (f.height / scale) * (1 + 2 * grow);
  // Keep it inside the picture.
  if (x < 0) {
    w += x;
    x = 0;
  }
  if (y < 0) {
    h += y;
    y = 0;
  }
  w = Math.min(w, vw - x);
  h = Math.min(h, vh - y);
  if (!(w >= 8 && h >= 8)) return null;
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

/** The margin `docFits` expects around the frame in the picture it gets. */
export const DOC_MARGIN = 0.12;

/**
 * A document lines up with the frame: a clear, straight edge along each of
 * the frame's four sides. `gray` is the frame plus DOC_MARGIN on each side,
 * `w` × `h` pixels, brightness 0–255.
 */
export function docFits(gray: Uint8ClampedArray | number[], w: number, h: number): boolean {
  const at = (x: number, y: number) => gray[y * w + x];
  const x0 = Math.round((w * DOC_MARGIN) / (1 + 2 * DOC_MARGIN));
  const x1 = w - 1 - x0;
  const y0 = Math.round((h * DOC_MARGIN) / (1 + 2 * DOC_MARGIN));
  const y1 = h - 1 - y0;
  // How far from the frame line an edge may be: a little room to hold the phone.
  const band = Math.max(3, Math.round(Math.min(x1 - x0, y1 - y0) * 0.07));

  /** One side: at most points along it, the strongest edge across it is clear, and those edges form a line. */
  const side = (horizontal: boolean, line: number) => {
    const from = horizontal ? x0 : y0;
    const to = horizontal ? x1 : y1;
    // The corners are rounded: leave out the ends.
    const skip = Math.round((to - from) * 0.15);
    const found: number[] = [];
    let points = 0;
    for (let p = from + skip; p <= to - skip; p++) {
      points++;
      let best = 0;
      let bestAt = 0;
      for (let q = Math.max(1, line - band); q <= Math.min((horizontal ? h : w) - 2, line + band); q++) {
        const d = horizontal ? Math.abs(at(p, q + 1) - at(p, q - 1)) : Math.abs(at(q + 1, p) - at(q - 1, p));
        if (d > best) {
          best = d;
          bestAt = q;
        }
      }
      if (best >= 28) found.push(bestAt);
    }
    if (!points || found.length / points < 0.65) return false;
    const mean = found.reduce((s, v) => s + v, 0) / found.length;
    const spread = Math.sqrt(found.reduce((s, v) => s + (v - mean) ** 2, 0) / found.length);
    return spread <= band * 0.6;
  };

  return side(true, y0) && side(true, y1) && side(false, x0) && side(false, x1);
}

/** A pixel that looks like skin, in any skin tone (the usual YCbCr range). */
function skin(r: number, g: number, b: number) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return y > 40 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
}

/**
 * A face fills the outline: mostly skin inside the oval, centred in it, not
 * much skin beside it (too close or off to one side), and enough light.
 * `rgba` is exactly the frame, `w` × `h` pixels. The oval is the one GuideArt
 * draws for a face.
 */
export function faceFits(rgba: Uint8ClampedArray | number[], w: number, h: number): boolean {
  const cx = w * 0.5;
  const cy = h * 0.455;
  const rx = w * 0.27;
  const ry = h * 0.273;
  let inner = 0;
  let innerSkin = 0;
  let light = 0;
  let sx = 0;
  let sy = 0;
  let sn = 0;
  let besideAll = 0;
  let besideSkin = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];
      const isSkin = skin(r, g, b);
      const e = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (e <= 1 && isSkin) {
        sx += x;
        sy += y;
        sn++;
      }
      if (e <= 0.75 * 0.75) {
        inner++;
        if (isSkin) innerSkin++;
        light += 0.299 * r + 0.587 * g + 0.114 * b;
      }
      // Beside the face, at the height of the eyes and cheeks.
      if (Math.abs(x - cx) >= rx * 1.3 && y >= cy - ry * 0.6 && y <= cy + ry * 0.3) {
        besideAll++;
        if (isSkin) besideSkin++;
      }
    }
  if (!inner || !sn) return false;
  const lightMean = light / inner;
  return (
    innerSkin / inner >= 0.55 &&
    lightMean >= 50 &&
    lightMean <= 230 &&
    Math.abs(sx / sn - cx) <= w * 0.1 &&
    Math.abs(sy / sn - cy) <= h * 0.1 &&
    (besideAll === 0 || besideSkin / besideAll <= 0.4)
  );
}
