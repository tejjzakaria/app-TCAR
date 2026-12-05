/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * Partners and depots as the sheets name them. The partners already exist in
 * the database; the depots below are created by the import when missing.
 * Check them before the first real import: placements, shifts and vehicles
 * hang off these depots.
 */

export const PARTNERS = ["amazon", "dpd", "fedex", "gls", "transmission"] as const;
export type PartnerId = (typeof PARTNERS)[number];

/** How each partner is written for people, as on the Partners page. */
export const PARTNER_NAMES: Record<string, string> = {
  amazon: "Amazon",
  dpd: "DPD",
  fedex: "FedEx",
  gls: "GLS",
  transmission: "Transmission",
};

/** "Fedex Vracht", "DPD-50", "Gls Amsterdam 220", "AMAZON" → partner id. */
export function partnerFromText(v: string | null | undefined): PartnerId | null {
  if (!v) return null;
  const s = v.toLowerCase();
  if (s.includes("fedex")) return "fedex";
  if (s.includes("gls")) return "gls";
  if (s.includes("dpd")) return "dpd";
  if (s.includes("transmission")) return "transmission";
  if (s.includes("amazon")) return "amazon";
  return null;
}

export type Depot = {
  id: string;
  partner_id: PartnerId;
  city: string;
  district: string;
  shift_times: string;
  shift_window: string;
  sort: number;
};

/**
 * One depot per partner, plus GLS Utrecht. Where the sheets show the place:
 * FedEx reports location AMSA, Amazon's fleet export station DNL1, Transmission
 * box trucks leave from Almere. DPD's depot is not in the sheets.
 */
export const DEPOTS: Depot[] = [
  { id: "fedex-ams", partner_id: "fedex", city: "Amsterdam", district: "AMSA", shift_times: "", shift_window: "", sort: 1 },
  { id: "gls-ams", partner_id: "gls", city: "Amsterdam", district: "", shift_times: "", shift_window: "", sort: 2 },
  { id: "gls-utr", partner_id: "gls", city: "Utrecht", district: "", shift_times: "", shift_window: "", sort: 3 },
  { id: "dpd", partner_id: "dpd", city: "DPD depot", district: "", shift_times: "", shift_window: "", sort: 4 },
  { id: "transmission-alm", partner_id: "transmission", city: "Almere", district: "", shift_times: "", shift_window: "", sort: 5 },
  { id: "amazon-dnl1", partner_id: "amazon", city: "Amsterdam", district: "DNL1", shift_times: "", shift_window: "", sort: 6 },
];

/** The depot for a partner, using the city when the text names one ("Gls Utrecht 320"). */
export function depotFor(partner: PartnerId | string | null, textHint?: string | null): string | null {
  if (!partner) return null;
  if (partner === "gls" && textHint && /utrecht/i.test(textHint)) return "gls-utr";
  return DEPOTS.find((d) => d.partner_id === partner)?.id ?? null;
}
