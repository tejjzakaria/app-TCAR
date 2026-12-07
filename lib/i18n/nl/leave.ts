/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/leave";

/** Dutch: The Leave page. Same keys as ../en/leave.ts. */
const nl: typeof en = {
  noAccessTitle: "Je hebt geen toegang tot verlofsaldi",
  noAccessBody:
    "Vakantie- en ATV-uren zijn salarisgegevens. Iemand met volledige toegang kan je toegang geven via Instellingen → Team.",
  entitledTitle: (entitled: string, carried: string, adjusted: string) =>
    `${entitled} u recht, ${carried} u meegenomen, ${adjusted} u gecorrigeerd`,
  monthHours: (month: string, hours: string) => `${month}: ${hours} u`,
  editHoliday: "Vakantiesaldo bewerken",
  editAtv: "ATV-saldo bewerken",
  columns: {
    driver: "Chauffeur",
    status: "Status",
    holidayEntitled: "Recht vakantie",
    taken: "Opgenomen",
    holidayLeft: "Vakantie over",
    atvEntitled: "Recht ATV",
    atvLeft: "ATV over",
  },
  tiles: {
    withBalance: (year: string) => `Chauffeurs met een saldo in ${year}`,
    holidayLeft: "Vakantie-uren over",
    atvLeft: "ATV-uren over",
    over: "Chauffeurs boven hun saldo",
  },
  year: "Jaar",
  csvHolidayTaken: "Vakantie opgenomen",
  csvAtvTaken: "ATV opgenomen",
  search: "Verlof zoeken",
  searchPlaceholder: "Chauffeur…",
  show: "Tonen",
  filter: {
    all: "Iedereen",
    working: "Nu aan het werk",
    over: "Boven hun saldo",
    unused: "Nog geen vakantie opgenomen",
  },
  emptyTitle: "Nog geen verlofsaldi",
  emptyText: "Vakantie- en ATV-saldi uit de salarisadministratie verschijnen hier.",
  noMatchTitle: "Niets gevonden",
  noMatchText: "Probeer een andere naam of wis de filters.",
  clearAll: "Zoekopdracht en filters wissen",
  pager: { one: "chauffeur", many: "chauffeurs" },
  footerNote: " · Uren. Wijs een getal aan voor de details.",
};

export default nl;
