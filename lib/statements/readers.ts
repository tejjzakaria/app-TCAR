/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * The partners whose statements have a reader of their own: instructions for
 * reading their PDF and a daily report that says who drove what (DPD), or
 * several Excel files read together (FedEx). Any other partner's statement
 * goes through the general reader.
 */
export const READERS = {
  dpd: {
    /** The partner's name or id, as stored. */
    match: /\bdpd\b/i,
    /** Asks for the partner's daily report next to the invoice. */
    daily: true,
    /** Takes several files at once. */
    many: false,
  },
  fedex: {
    match: /\bfed\s*ex\b/i,
    daily: false,
    /** FedEx's package export and its Stop Activity Reports (one per day), dropped together. */
    many: true,
  },
} as const;

export type ReaderKey = keyof typeof READERS;

/** The reader for a partner, or null for the general one. */
export function readerFor(partner: { id: string; name: string } | null | undefined): ReaderKey | null {
  if (!partner) return null;
  for (const [key, r] of Object.entries(READERS) as [ReaderKey, (typeof READERS)[ReaderKey]][])
    if (r.match.test(partner.name) || r.match.test(partner.id)) return key;
  return null;
}
