/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";
import type en from "../en/notify";

/** Dutch: notifications built on the server (app/(app)/shell.ts). Same keys as ../en/notify.ts. */
const nl: typeof en = {
  badge: (partner) => `${partner}-pas`,
  docExpired: (type) => `${type} verlopen`,
  docExpiresToday: (type) => `${type} verloopt vandaag`,
  docExpiresIn: (type, days) => `${type} verloopt over ${count(days, "dag", "dagen")}`,
  docBody: (driver, expired, date) => `${driver} · ${expired ? "verlopen op" : "geldig tot"} ${date}`,
  newApplication: "Nieuwe sollicitatie",
  mfaReset: "Reset van tweestapsverificatie gevraagd",
  mfaResetBody: (name) => `${name} kan de authenticator niet gebruiken. Reset hem in Instellingen → Team.`,
  via: (name, source) => `${name} · via ${source}`,
  aDepot: "een depot",
  shiftsOpen: (open, where) => `${count(open, "dienst", "diensten")} nog open bij ${where}`,
  shiftsBody: (day, filled, needed) => `${day} · ${filled} van ${needed} ingevuld`,
  driversNeeded: (where, open) => `${where} heeft nog ${count(open, "chauffeur", "chauffeurs")} nodig`,
  requestBody: (day, filled, needed) => `Start ${day} · ${filled} van ${needed} geplaatst`,
  invoiceOverdue: (number) => `Factuur ${number} is te laat`,
  partner: "Partner",
  invoiceBody: (partner, amount, due) => `${partner} · ${amount} · vervaldatum ${due}`,
  flags: (n) => `${count(n, "controlemelding", "controlemeldingen")} te bekijken`,
  flagsBody: "Punten waar de spreadsheet-import niet zeker van was",
  sick: (driver) => `${driver} heeft zich ziek gemeld`,
  sickBody: (from, back, released, callback) =>
    `Vanaf ${from} · terug: ${back} · ${count(released, "dienst", "diensten")} vrijgegeven${callback ? " · terugbellen" : ""}`,
  sickBack: { unsure: "weet nog niet", next_day: "de dag erna", days: "over 2–3 dagen", week: "volgende week" },
  leaveAsk: (driver) => `${driver} vraagt verlof aan`,
  leaveAskBody: (kind, range) => `${kind} · ${range}`,
  leaveKind: { Holiday: "Vakantie", ATV: "ATV", Unpaid: "Onbetaald" },
  swapAsk: (from, to) => `Ruil: ${from} → ${to}`,
  fineDispute: (driver, amount) => `${driver} betwist een boete van ${amount}`,
  docSent: (type) => `${type} verstuurd ter controle`,
  docSentBody: (driver) => `${driver} heeft hem gefotografeerd in de chauffeursapp`,
  vanDamage: (plate) => `Nieuwe schade aan ${plate}`,
  vanDamageBody: (driver, note) => (note ? `${driver} · ${note}` : `${driver} meldde het bij de buscheck`),
  vanOther: (plate) => `Niet de ingeplande bus: ${plate}`,
  vanOtherBody: (driver, planned) => (planned ? `${driver} · ingepland: ${planned}` : `${driver} · er was geen bus ingepland`),
};

export default nl;
