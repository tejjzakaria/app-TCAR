/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** The six van check photos, in the order the app asks for them (as in the database). */
export const PHOTO_KINDS = ["front", "back", "left", "right", "interior", "dashboard"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

export type CheckMethod = "plate" | "qr" | "typed";

/** "v-482 tk" → "V482TK": letters and digits only, as plates are stored. */
export function cleanPlate(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * A Dutch plate with its dashes for reading ("V482TK" → "V-482-TK"): a dash
 * wherever letters and digits meet, and in the middle of a run of four.
 * Anything else is returned as it is.
 */
export function showPlate(plate: string): string {
  const groups = plate.match(/[A-Z]+|[0-9]+/g);
  if (!groups || plate.length !== 6) return plate;
  const parts = groups.length === 2 ? groups.flatMap((g) => (g.length === 4 ? [g.slice(0, 2), g.slice(2)] : [g])) : groups;
  return parts.length === 3 ? parts.join("-") : plate;
}

/** What the QR sticker in each van holds: a link that opens the van check with that van. */
export function vanLink(origin: string, plate: string): string {
  return `${origin}/driver/check?van=${encodeURIComponent(plate)}`;
}

/** The plate in a scanned QR code: our link, or a bare plate. Null when it is neither. */
export function plateFromQr(text: string): string | null {
  const raw = text.trim();
  try {
    const url = new URL(raw);
    const van = url.searchParams.get("van");
    return van && /^[A-Z0-9]{4,10}$/.test(cleanPlate(van)) ? cleanPlate(van) : null;
  } catch {
    // A bare plate: letters and digits (both), with dashes or spaces at most.
    const plate = cleanPlate(raw);
    return /^[A-Za-z0-9 -]{4,12}$/.test(raw) && /[A-Z]/.test(plate) && /[0-9]/.test(plate) ? plate : null;
  }
}

/** "07:42" in Dutch time, from a timestamp. */
export function nlClock(ts: string | Date): string {
  return new Date(ts).toLocaleTimeString("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit", hour12: false });
}

/** "02:05:09" for a number of seconds. */
export function hms(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}
