/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** Every driver document type the database accepts, in the order screens list them. */
export const DOC_TYPES = [
  "ID card",
  "Driving licence",
  "Residence permit",
  "VOG certificate",
  "BSN registration",
  "KIWA statement",
  "NIWO certificate",
  "Dangerous goods training",
  "Partner badge",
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
export const IDENTITY_TYPES: readonly DocType[] = ["ID card", "Driving licence", "Residence permit", "BSN registration"];
