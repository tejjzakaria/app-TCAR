/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * A phone number in international form ("+31612345678"), or null. Dutch numbers
 * without a country code get +31: "06 1234 5678", "6 1234 5678" and
 * "0031 6 1234 5678" all become "+31612345678". Same rules as the send-links
 * and invite-driver Edge Functions, so the app and the texts agree.
 */
export function e164(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let n = raw.replace(/[\s().-]/g, "");
  if (n.startsWith("00")) n = `+${n.slice(2)}`;
  else if (/^0[1-9]\d{8}$/.test(n)) n = `+31${n.slice(1)}`;
  else if (/^6\d{8}$/.test(n)) n = `+31${n}`;
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : null;
}

/** "+31612345678" → "+31 6 1234 5678"; other countries stay as they are. */
export function prettyPhone(n: string): string {
  const m = /^\+31(6)(\d{4})(\d{4})$/.exec(n);
  return m ? `+31 ${m[1]} ${m[2]} ${m[3]}` : n;
}
