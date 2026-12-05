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
};

export default en;
