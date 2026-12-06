/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/payroll";

/** Dutch: The Payroll page. Same keys as ../en/payroll.ts. */
const nl: typeof en = {
  noAccess: "Je hebt geen toegang tot salaris",
  noAccessBody: "Loonperiodes zijn loongegevens. Iemand met volledige toegang kan je toegang geven via Instellingen → Team.",
  periodName: (year, period) => `${year} · periode ${period}`,
  periodTile: (year, period) => `Periode ${period} · ${year}`,
  colPeriod: "Periode",
  colEmployer: "Werkgever",
  colDates: "Data",
  colStatus: "Status",
  colExported: "Geëxporteerd",
  colLines: "Loonregels",
  dates: (from, to) => `${from} – ${to}`,
  tileOpen: "Open periodes",
  tileCurrent: "Huidige periode",
  tileLastExported: "Laatst geëxporteerd",
  tilePaidUntil: "Chauffeurs zien betaald tot",
  none: "—",
  explainer:
    "Staat een periode op Exported of Closed, dan zien chauffeurs de weken die erin eindigen als ‘Betaald’ in de chauffeursapp. Zet hem terug op Open om dat ongedaan te maken.",
  newPeriod: "Nieuwe periode",
  newPeriodTitle: "Nieuwe loonperiode",
  year: "Jaar",
  period: "Periodenummer",
  markExported: "Markeer als geëxporteerd",
  close: "Periode sluiten",
  reopen: "Weer openen",
  saved: (name) => `${name} opgeslagen`,
  added: (name) => `${name} toegevoegd`,
  emptyTitle: "Nog geen loonperiodes",
  emptyText: "Voeg de eerste periode toe. Chauffeurs zien weken als betaald zodra hun periode is geëxporteerd.",
  nothingMatches: "Niets gevonden",
  tryAnother: "Probeer een andere status of een ander jaar.",
  clearFilters: "Filters wissen",
  status: "Status",
  yearFilter: "Jaar",
  periodsNoun: { one: "periode", many: "periodes" },
  errDuplicate: "Deze werkgever heeft deze periode al voor dit jaar.",
  errOrder: "De einddatum kan niet voor de begindatum liggen.",
  errNoAccess: "Alleen wie Salaris mag bewerken, kan periodes toevoegen.",
  errFailed: (message) => `De periode kon niet worden toegevoegd: ${message}`,
};

export default nl;
