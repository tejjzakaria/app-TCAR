/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import jsQR from "jsqr";

/** The browser's own barcode reader, where there is one (Chrome on Android). */
type Detector = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };
type DetectorClass = { new (options: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };

async function nativeDetector(): Promise<Detector | null> {
  const Ctor = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    const formats = (await Ctor.getSupportedFormats?.()) ?? [];
    return formats.includes("qr_code") ? new Ctor({ formats: ["qr_code"] }) : null;
  } catch {
    return null;
  }
}

/**
 * Square windows of the picture for jsQR to read, as [size, shift]: size as a
 * share of the picture's short side, shift as a share of the window, left or
 * right of the middle. jsQR fails when two or more codes are in its picture,
 * and the windshield sticker has three in a row, so each window should hold
 * just one: the middle ones first (where the guide is), then the same sizes
 * shifted left and right. With these, a code
 * reads from about 10% to 65% of the picture's height, centred or not (tried
 * on pictures of the sticker), where the whole frame alone rarely read.
 */
const WINDOWS: [number, number][] = [
  [0.45, 0],
  [0.32, 0],
  [0.65, 0],
  [0.22, 0],
  [0.9, 0],
  ...[0.45, 0.32, 0.65, 0.22, 0.9].flatMap((f): [number, number][] => [
    [f, -1 / 3],
    [f, 1 / 3],
  ]),
];

/**
 * A reader for QR codes in the camera's picture: `read(video)` gives the text
 * of a code in the current frame, or null.
 *
 * It uses the phone's own barcode reader where the browser has one (it finds
 * several codes at once). Elsewhere (iPhone) each call reads the next window
 * of WINDOWS with jsQR, and the whole frame once a round. A window is at most
 * 640 pixels, so a call takes a few tens of milliseconds and the app reads
 * many times a second.
 */
export async function qrReader(): Promise<(video: HTMLVideoElement) => Promise<string | null>> {
  const native = await nativeDetector();
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let next = 0;

  return async (video) => {
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return null;
    if (native) {
      try {
        const found = await native.detect(video);
        return found.find((f) => f.rawValue)?.rawValue ?? null;
      } catch {
        // Fall back to jsQR for this frame.
      }
    }
    if (!ctx) return null;
    const round = next++ % (WINDOWS.length + 1);
    let [sx, sy, sw, sh] = [0, 0, w, h];
    if (round < WINDOWS.length) {
      const [size, shift] = WINDOWS[round];
      const side = Math.round(Math.min(w, h) * size);
      sx = Math.min(w - side, Math.max(0, Math.round((w - side) / 2 + shift * side)));
      sy = Math.round((h - side) / 2);
      sw = sh = side;
    }
    const scale = Math.min(1, 640 / Math.max(sw, sh));
    canvas.width = Math.round(sw * scale);
    canvas.height = Math.round(sh * scale);
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
  };
}
