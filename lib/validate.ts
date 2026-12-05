/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** Checks shared by forms in the browser and server actions. */

/** A Dutch BSN: 9 digits that pass the "elfproef" (eleven test). */
export function isBsn(value: string): boolean {
  const d = value.replace(/[\s.-]/g, "");
  if (!/^\d{8,9}$/.test(d)) return false;
  const n = d.padStart(9, "0");
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += +n[i] * (9 - i);
  sum -= +n[8];
  return sum % 11 === 0 && n !== "000000000";
}

/** An IBAN with a valid checksum (ISO 13616, mod 97). */
export function isIban(value: string): boolean {
  const s = value.replace(/[\s.-]/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const moved = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const v = ch >= "A" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const digit of v) rem = (rem * 10 + +digit) % 97;
  }
  return rem === 1;
}

/** "nl91abna0417164300" → "NL91 ABNA 0417 1643 00". */
export const formatIban = (value: string) =>
  value
    .replace(/[\s.-]/g, "")
    .toUpperCase()
    .replace(/(.{4})/g, "$1 ")
    .trim();

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
