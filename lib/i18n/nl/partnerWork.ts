/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/partnerWork";

/** Dutch: The Partner work page. Same keys as ../en/partnerWork.ts. */
const nl: typeof en = {
  noAccess: "Je hebt geen toegang tot partnerwerk",
  noAccessBody:
    "Wat FedEx en Transmission per route en dag betaalden, is financiële informatie. Iemand met volledige toegang kan je toegang geven via Instellingen → Team.",
  couldNotLoadMonths: (msg) => `Maanden konden niet worden geladen: ${msg}`,
  emptyTitle: "Nog geen partnerwerk",
  emptyText: "FedEx-afrekeningen en Transmission-ritten verschijnen hier na de spreadsheetimport.",
  noneInMonth: (month) => `Geen partnerwerk in ${month}`,
  pickAnother: "Kies een andere maand.",
  nothingMatches: "Geen resultaten",
  tryAnother: "Probeer een andere route of naam, of wis de filters.",
  clearSearchFilters: "Zoekopdracht en filters wissen",
  total: (filtered) => (filtered ? "Totaal voor deze filters" : "Totaal"),
  colDate: "Datum",
  colPartnerDepot: "Partner · depot",
  colRoute: "Route",
  colDriver: "Chauffeur",
  colWhat: "Wat",
  colHours: "Uren",
  colStops: "Stops",
  colQtyRate: "Aantal × tarief",
  colAmount: "Bedrag",
  colSource: "Bron",
  colLines: "Regels",
  stopsTip: (delivered, billable) => `${delivered} afgeleverd, ${billable ?? "?"} factureerbaar`,
  notGiven: "Niet opgegeven",
  paidIn: (month) => `Betaald door partners in ${month}`,
  routesDriven: "Gereden routes (route × dag)",
  drivers: "Chauffeurs",
  unlinkedLines: "Regels zonder gekoppelde chauffeur",
  show: "Tonen",
  perRoute: "Per route en dag",
  everyLine: "Alle regels",
  search: "Partnerwerk zoeken",
  searchPlaceholder: "Route, chauffeur, activiteit…",
  partner: "Partner",
  allPartners: "Alle partners",
  source: "Bron",
  driver: "Chauffeur",
  linked: "Gekoppeld",
  notLinked: "Niet gekoppeld",
  routesNoun: { one: "route", many: "routes" },
  linesNoun: { one: "regel", many: "regels" },
  notLinkedTitle: "Niet gekoppeld aan een chauffeur in het portaal",
  notLinkedNote: "niet gekoppeld",
};

export default nl;
