/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** Lower case, without accents and extra spaces: "Ömer  Çelik" → "omer celik". */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * True when every word of the search appears somewhere in the fields, in any
 * order: "fedex 420" finds a FedEx driver on route 420. An empty search matches.
 * Phone numbers also match without spaces or the country code ("0612…").
 */
export function matches(query: string, ...fields: (string | number | null | undefined)[]): boolean {
  // "06 2536 1663" is one phone number, not three words.
  const phoneLike = /^\+?[\d\s\-()]{6,}$/.test(query.trim());
  const words = phoneLike ? [query.replace(/[\s\-()]/g, "")] : fold(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const text = fold(fields.filter((f) => f !== null && f !== undefined && f !== "").join(" • "));
  const digits = text.replace(/\D/g, "");
  // A short number ("420") is a route or a count: do not find it inside a phone number.
  const withoutPhones = text.replace(/\+?\d{8,}/g, " ");
  return words.every((w) => {
    if (/^\d{1,5}$/.test(w)) return withoutPhones.includes(w);
    if (text.includes(w)) return true;
    const d = w.replace(/\D/g, "");
    // "0612345678" ↔ "+31 6 12345678": compare digits without the leading 0 / 31.
    return d.length >= 4 && d.length === w.replace(/[\s+\-()]/g, "").length && digits.includes(d.replace(/^(00)?31|^0/, ""));
  });
}
