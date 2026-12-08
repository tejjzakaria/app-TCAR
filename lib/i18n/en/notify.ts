/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";

/** English: notifications built on the server (app/(app)/shell.ts). Dutch is in ../nl/notify.ts with the same keys. */
const en = {
  badge: (partner: string) => `${partner} badge`,
  docExpired: (type: string) => `${type} expired`,
  docExpiresToday: (type: string) => `${type} expires today`,
  docExpiresIn: (type: string, days: number) => `${type} expires in ${count(days, "day", "days")}`,
  /** "Daan de Vries · valid until 10 Dec 2026" */
  docBody: (driver: string, expired: boolean, date: string) => `${driver} · ${expired ? "expired" : "valid until"} ${date}`,
  newApplication: "New application",
  mfaReset: "Two-step sign-in reset asked",
  mfaResetBody: (name: string) => `${name} can't use their authenticator. Reset it in Settings → Team.`,
  via: (name: string, source: string) => `${name} · via ${source}`,
  aDepot: "a depot",
  shiftsOpen: (open: number, where: string) => `${count(open, "shift", "shifts")} still open at ${where}`,
  /** "Sat 5 Dec · 2 of 3 filled" */
  shiftsBody: (day: string, filled: number, needed: number) => `${day} · ${filled} of ${needed} filled`,
  driversNeeded: (where: string, open: number) => `${where} still needs ${count(open, "driver", "drivers")}`,
  requestBody: (day: string, filled: number, needed: number) => `Starting ${day} · ${filled} of ${needed} placed`,
  invoiceOverdue: (number: string) => `Invoice ${number} is overdue`,
  partner: "Partner",
  invoiceBody: (partner: string, amount: string, due: string) => `${partner} · ${amount} · due ${due}`,
  flags: (n: number) => `${count(n, "review flag", "review flags")} to check`,
  flagsBody: "Things the spreadsheet import was not sure about",
  /** "Ahmed El Idrissi called in sick" */
  sick: (driver: string) => `${driver} called in sick`,
  /** "From Mon 7 Dec · back: not sure · 1 shift released · call back" */
  sickBody: (from: string, back: string, released: number, callback: boolean) =>
    `From ${from} · back: ${back} · ${count(released, "shift", "shifts")} released${callback ? " · call back" : ""}`,
  sickBack: { unsure: "not sure", next_day: "the next day", days: "in 2–3 days", week: "next week" } as Record<string, string>,
  /** "Ahmed El Idrissi asks for leave" */
  leaveAsk: (driver: string) => `${driver} asks for leave`,
  /** "Holiday · Mon 21 Dec – Wed 23 Dec" */
  leaveAskBody: (kind: string, range: string) => `${kind} · ${range}`,
  leaveKind: { Holiday: "Holiday", ATV: "ATV", Unpaid: "Unpaid" } as Record<string, string>,
  /** "Swap: Ahmed El Idrissi → Sara Bakker" */
  swapAsk: (from: string, to: string) => `Swap: ${from} → ${to}`,
  /** "Ahmed El Idrissi disputes a fine of € 104,00" */
  fineDispute: (driver: string, amount: string) => `${driver} disputes a fine of ${amount}`,
  docSent: (type: string) => `${type} sent for review`,
  docSentBody: (driver: string) => `${driver} photographed it in the driver app`,
  /** "New damage on V-482-TK" */
  vanDamage: (plate: string) => `New damage on ${plate}`,
  /** "Ahmed Bakker · Scratch on the left door" */
  vanDamageBody: (driver: string, note: string | null) => (note ? `${driver} · ${note}` : `${driver} reported it in the van check`),
  /** "Not the planned van: V-482-TK" */
  vanOther: (plate: string) => `Not the planned van: ${plate}`,
  /** "Ahmed Bakker · planned: V-123-AB" */
  vanOtherBody: (driver: string, planned: string | null) => (planned ? `${driver} · planned: ${planned}` : `${driver} · no van was planned`),
};

export default en;
