/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** The six van check photos, in the order the app asks for them (as in the database). */
export const PHOTO_KINDS = ["front", "back", "left", "right", "interior", "dashboard"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

/** How a check found its van. Only "qr" now; "plate" and "typed" are earlier checks. */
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

/** What every windshield QR code from Fleet starts with. */
const QR_PREFIX = "TEAMCARGO";

/**
 * What a van's windshield QR code holds: "TEAMCARGO:V-482-TK:3F9A0C17B2DE",
 * the plate and the van's own code (vehicles.qr_code). Only a sticker from
 * Fleet has the code, so only it starts a van check (driver_van_check_scan).
 */
export function vanQrText(plate: string, code: string): string {
  return `${QR_PREFIX}:${showPlate(plate)}:${code}`;
}

/**
 * Whether a scanned QR code is worth sending to the database: a sticker from
 * Fleet, or an old one that held just the plate ("V-482-TK"; the database
 * accepts it until the van's new sticker is scanned). The database decides
 * whether it belongs to a van.
 */
export function looksLikeVanQr(text: string): boolean {
  const raw = text.trim().toUpperCase();
  if (raw.startsWith(`${QR_PREFIX}:`)) return /^TEAMCARGO:[A-Z0-9-]{4,12}:[0-9A-Z]{8,16}$/.test(raw);
  const plate = cleanPlate(raw);
  return /^[A-Z0-9 -]{4,12}$/.test(raw) && /^[A-Z0-9]{4,10}$/.test(plate) && /[A-Z]/.test(plate) && /[0-9]/.test(plate);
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
