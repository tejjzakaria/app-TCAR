/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** Every driver document type the database accepts, in the order screens list them. */
export const DOC_TYPES = [
  "ID card",
  "Passport",
  "Driving licence",
  "Residence permit",
  "VOG certificate",
  "BSN registration",
  "KIWA statement",
  "NIWO certificate",
  "Dangerous goods training",
  "Partner badge",
  "Selfie",
] as const;

export type DocType = (typeof DOC_TYPES)[number];

/** Sort position of a document type; unknown types go last. */
export function docOrder(type: string): number {
  const i = (DOC_TYPES as readonly string[]).indexOf(type);
  return i === -1 ? DOC_TYPES.length : i;
}

/**
 * How a document is named on screen: a badge carries its partner ("FedEx badge").
 * Pass `badge` (e.g. a message function) to name it in the reader's language;
 * without it the English pattern is used. The stored type itself stays English.
 */
export function docLabel(
  type: string,
  partner?: { name: string } | null,
  badge: (partner: string) => string = (p) => `${p} badge`,
): string {
  return type === "Partner badge" && partner?.name ? badge(partner.name) : type;
}

/**
 * How a document kind read from a scan is stored: there is no passport type
 * (a passport is the ID document) and a BSN letter is the BSN registration.
 */
export function storedDocType(kind: string): DocType {
  if (kind === "Passport") return "ID card";
  if (kind === "BSN letter") return "BSN registration";
  return kind as DocType;
}

/** Identity documents keep only the last 4 characters of their number; the others keep it as a reference. */
export const IDENTITY_TYPES: readonly DocType[] = ["ID card", "Passport", "Driving licence", "Residence permit", "BSN registration"];

/**
 * What a driver's login can ask for before the app opens, in the order the
 * app asks: the private email, a selfie, a passport or ID card (either one
 * counts), then documents. Badges need a partner, so they are left out.
 */
export const LOGIN_ASKS = [
  "Private email",
  "Selfie",
  "Passport or ID card",
  "Driving licence",
  "Residence permit",
  "VOG certificate",
  "BSN registration",
  "KIWA statement",
  "NIWO certificate",
  "Dangerous goods training",
] as const;

/** Ticked for a new login: what every driver sends first. */
export const LOGIN_ASKS_DEFAULT: readonly string[] = ["Private email", "Selfie", "Passport or ID card"];

/** Sort position of an ask; those no longer offered go last. */
export function askOrder(ask: string): number {
  const i = (LOGIN_ASKS as readonly string[]).indexOf(ask);
  return i === -1 ? LOGIN_ASKS.length : i;
}
