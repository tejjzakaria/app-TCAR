/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count, plural } from "@/lib/i18n/count";
import type en from "../en/planning";

/** Dutch: The Planning page. Same keys as ../en/planning.ts. */
const nl: typeof en = {
  weekLabel: (n) => `Week ${n}`,
  tiles: {
    needed: "Diensten deze week",
    open: "Nog open diensten",
    covered: "Bezet",
  },
  prevWeek: "Vorige week",
  nextWeek: "Volgende week",
  noRoster: "Geen rooster",
  noWeeks: "Nog geen weken gepland",
  depot: "Depot",
  cell: {
    noShifts: "Geen diensten",
    open: (gap) => `${gap} open`,
    covered: "Bezet",
    tipNone: (depot, day) => `${depot}, ${day}: geen diensten`,
    tipOpen: (depot, day, filled, needed) => `${depot}, ${day}: ${filled} van ${needed} ${plural(needed, "dienst", "diensten")} bezet`,
    tipFull: (depot, day, needed) =>
      needed === 1 ? `${depot}, ${day}: de enige dienst is bezet` : `${depot}, ${day}: alle ${needed} diensten bezet`,
  },
  empty: {
    noDepotsTitle: "Nog geen depots",
    noDepotsBody: "Voeg depots toe aan een partner om hier hun diensten te plannen.",
    noRosterTitle: "Nog geen rooster gepland",
    noRosterBody: "Zodra een week is gepland, zie je hier de diensten per depot.",
  },
  legend: {
    full: "Volledig bezet",
    open: "Open diensten",
    none: "Geen diensten",
  },
  openShifts: "Open diensten",
  openIntro: "Wijs chauffeurs toe uit de beschikbare pool. Het rooster wordt meteen bijgewerkt.",
  noOpenTitle: "Geen open diensten",
  noOpenBody: "Elke dienst deze week heeft een chauffeur.",
  filledCount: (n) => `${n} bezet`,
  openCount: (n) => `${count(n, "dienst", "diensten")} open`,
  assigned: "Toegewezen",
  assign: "Toewijzen uit pool",
  unreachable: "Kon de server niet bereiken. Probeer het opnieuw.",
  errors: {
    unknownDepot: "Onbekend depot.",
    invalidDay: "Ongeldige dag.",
    readRoster: (m) => `Kon het rooster niet lezen: ${m}`,
    gone: "Die dienst staat niet meer op het rooster.",
    invalidFilled: "Ongeldig aantal bezette diensten.",
    saveRoster: (m) => `Kon het rooster niet opslaan: ${m}`,
    loadDepots: (m) => `Kon de depots niet laden: ${m}`,
    loadRoster: (m) => `Kon het rooster niet laden: ${m}`,
    loadWeeks: (m) => `Kon de weken niet laden: ${m}`,
  },
};

export default nl;
