/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** The domain of drivers' app logins. */
export const LOGIN_DOMAIN = "teamcargo.nl";

/** Name particles that belong to the last name: "El Merroun" → "elmerroun", "van Dijk" → "vandijk". */
const PARTICLES = new Set(
  "van von de der den het ter ten te op in el al ben bin ibn abu la le da di du dos das del della mac mc".split(" "),
);

/** Letters NFKD does not split into a plain letter and an accent. */
const FOLD: Record<string, string> = { ı: "i", ß: "ss", ø: "o", æ: "ae", œ: "oe", đ: "d", ł: "l", þ: "th", ð: "d" };

/** "Çağlar" → "caglar": lower case, accents off, only a–z, 0–9 and hyphens. */
function plain(word: string): string {
  return word
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[ıßøæœđłþð]/g, (c) => FOLD[c] ?? c)
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^-+|-+$/g, "");
}

/**
 * The login email made from a driver's name: first initial, a dot and the last
 * name, at teamcargo.nl. "Zakaria Tejjani" → "z.tejjani@teamcargo.nl",
 * "Mounssif El Merroun" → "m.elmerroun@teamcargo.nl". Middle names are left
 * out; a single name is used whole. Null when the name has no usable letters.
 */
export function loginEmailFor(fullName: string): string | null {
  const words = fullName.trim().split(/\s+/).map(plain).filter(Boolean);
  if (words.length === 0) return null;
  if (words.length === 1) return `${words[0]}@${LOGIN_DOMAIN}`;
  let from = words.length - 1;
  while (from > 1 && PARTICLES.has(words[from - 1])) from--;
  return `${words[0][0]}.${words.slice(from).join("")}@${LOGIN_DOMAIN}`;
}
