/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";
import type en from "../en/partners";

/** Dutch: The Partners page. Same keys as ../en/partners.ts. */
const nl: typeof en = {
  req: {
    allFilled: "Alles ingevuld",
    openFrom: (n, when) => `${n} open vanaf ${when}`,
    toFillBy: (n, when) => `${n} in te vullen vóór ${when}`,
  },
  depotCount: (n) => count(n, "depot", "depots"),
  manager: (name) => `Accountmanager: ${name}`,
  notAssigned: "niet toegewezen",
  contractRenews: (date) => `Contract wordt verlengd op ${date}`,
  noRenewal: "Geen verlengdatum",
  tiles: {
    partners: "Partnerbedrijven",
    depots: "Depots",
    placed: "Geplaatste chauffeurs",
    avgFill: "Gemiddelde bezetting",
  },
  card: {
    activeDrivers: "Actieve chauffeurs",
    stillToFill: "Nog in te vullen",
    fillRate: "Bezetting",
    view: "Partner bekijken",
  },
  addPartner: "Partnerbedrijf toevoegen",
  rates: {
    title: "Standaardtarieven",
    none: "Niet ingesteld",
    from: (date) => `vanaf ${date}`,
    edit: "Wijzigen",
    view: "Bekijken",
    editLabel: (partner) => `Standaardtarieven van ${partner}`,
    dialogTitle: (partner) => `Standaardtarieven ${partner}`,
    intro:
      "Wat een chauffeur per eenheid van elke regel op de facturen van deze partner krijgt, als die er geen eigen tarief voor heeft. Laat een regel leeg als chauffeurs er niets voor krijgen.",
    validFrom: "Geldt vanaf",
    validFromNote:
      "Een wijziging geldt vanaf deze maand; eerdere maanden houden hun tarieven. Het eerste tarief van een regel geldt ook voor de maanden ervoor.",
    noLines: "Nog geen overzichten van deze partner: de factuurregels verschijnen hier zodra er een is geïmporteerd.",
    save: "Tarieven opslaan",
    close: "Sluiten",
    saved: (partner) => `Standaardtarieven ${partner} opgeslagen`,
    invalid: "Een tarief moet een getal tussen 0 en 1000 zijn.",
    noAccess: "Je mag geen tarieven wijzigen.",
    notReady: "Standaardtarieven vragen de nieuwste database-update.",
    couldNotSave: (m) => `Kon de tarieven niet opslaan: ${m}`,
  },
  depotsHeading: "Depots",
  depotNoun: { one: "depot", many: "depots" },
  depotsInRegion: (n) => `${count(n, "depot", "depots")} in de regio Amsterdam`,
  searchLabel: "Depots zoeken",
  searchPlaceholder: "Depot, gebied, contactpersoon…",
  requests: "Aanvragen",
  reqFilter: {
    all: "Alle",
    urgent: "Dringend",
    open: "Open",
    ok: "Bezet",
  },
  cols: {
    depot: "Depot",
    area: "Gebied",
    drivers: "Chauffeurs",
    shiftStart: "Start dienst",
    contact: "Contactpersoon depot",
    requests: "Aanvragen",
    actions: "Acties",
  },
  empty: {
    match: (q) => `Geen depots gevonden voor "${q}"`,
    filtered: "Geen depots met deze aanvragen",
    filteredBody: "Probeer een ander depot, gebied of contactpersoon, of wis de filters.",
    noneTitle: "Nog geen depots",
    noneBody: "Zodra deze partner depots heeft, zie je hier hun aanvragen voor chauffeurs en de bezetting.",
  },
  errors: {
    loadPartners: (m) => `Kon de partners niet laden: ${m}`,
    loadDepots: (m) => `Kon de depots niet laden: ${m}`,
    loadPlacements: (m) => `Kon de plaatsingen niet laden: ${m}`,
    loadRequests: (m) => `Kon de aanvragen niet laden: ${m}`,
    loadRoster: (m) => `Kon het rooster niet laden: ${m}`,
  },
};

export default nl;
