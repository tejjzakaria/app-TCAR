/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";
import type en from "../en/drivers";

/** Dutch: The Drivers list. Same keys as ../en/drivers.ts. */
const nl: typeof en = {
  doc: {
    missing: "Ontbreekt",
    done: "Geregeld",
    valid: "Geldig",
    expired: (date) => `Verlopen op ${date}`,
    expiresIn: (days) => `Verloopt over ${count(days, "dag", "dagen")}`,
  },
  left: {
    days: (n) => count(n, "dag", "dagen"),
    expired: "verlopen",
    missing: "ontbreekt",
  },
  loadFailed: (msg) => `Kon de chauffeurs niet laden: ${msg}`,
  loadPartnersFailed: (msg) => `Kon de partners niet laden: ${msg}`,

  flagKinds: {
    "Guessed match": "Vermoedelijke koppeling",
    "Worked out": "Afgeleid",
    "Approximate date": "Geschatte datum",
    Merged: "Samengevoegd",
    "Left out": "Weggelaten",
  },
  flagsIntro: "Uit de spreadsheet-import: koppelingen en gegevens waar de import niet zeker van was.",
  markChecked: "Markeren als gecontroleerd",
  toCheck: (n) => `${n} te controleren`,
  toCheckHeading: "TE CONTROLEREN",

  allPartners: "Alle partners",
  docFilters: {
    problem: "Verlopen of ontbrekend",
    expiring: "Verloopt binnen 30 dagen",
    complete: "Compleet",
  },
  openProfile: "Profiel openen",
  call: "Bellen",
  tiles: {
    total: "Chauffeurs in totaal",
    tomorrow: (n) => `${n} morgen`,
  },
  statusTabs: "Status van chauffeur",
  searchLabel: "Chauffeurs zoeken",
  searchPlaceholder: "Naam, telefoon, partner, route…",
  documents: "Documenten",
  needsReview: "Te controleren",
  needsReviewTitle: "Chauffeurs met iets uit de spreadsheet-import om te controleren",
  partner: "Partner",
  export: "Exporteren",
  cols: {
    driver: "Chauffeur",
    partners: "Partners",
    licence: "Rijbewijs",
    documents: "Documenten",
    status: "Status",
  },
  empty: {
    noMatch: (q) => `Geen chauffeurs gevonden voor "${q}"`,
    noDocGroup: "Geen chauffeurs in deze documentgroep",
    allChecked: "Alles gecontroleerd",
    noPartner: (partner) => `Geen chauffeurs die voor ${partner} werken`,
    noneYet: "Nog geen chauffeurs",
    noStatus: (status) => `Geen chauffeurs met status ${status}`,
    clear: "Zoekopdracht en filters wissen",
    noMatchBody: "Probeer een andere naam, telefoonnummer, partner of route, of wis de filters.",
    allCheckedBody: "Niets meer te controleren voor deze chauffeurs.",
    noPartnerBody: "Geen chauffeur met deze status heeft een lopende plaatsing bij deze partner.",
    noneYetBody: "Chauffeurs die je toevoegt of aanneemt via sollicitaties verschijnen hier.",
    noStatusBody: "Geen chauffeur heeft op dit moment deze status.",
  },
  docsComplete: "Compleet",
  noun: { one: "chauffeur", many: "chauffeurs" },
  preview: "Voorbeeld van chauffeur",
  noneSelected: "Geen chauffeur geselecteerd",
  noneSelectedBody: "Kies een chauffeur uit de lijst om de gegevens te zien.",
  facts: {
    licence: "Rijbewijs",
    since: "Bij ons sinds",
    phone: "Telefoon",
    languages: "Talen",
  },
  partnersHeading: "PARTNERS",
  notPlacedWithPartner: "Niet geplaatst bij een partner",
  notPlaced: "Niet geplaatst",
  from: (date) => `Vanaf ${date}`,
  fromLower: (date) => `vanaf ${date}`,
  more: (n) => `+${n} meer`,
  documentsHeading: "DOCUMENTEN",
  route: "Route",

  actions: {
    notAllowedPrivate: "Je mag geen privégegevens zien.",
    unknownDriver: "Onbekende chauffeur.",
    unknownField: "Onbekend veld.",
    loadDetailFailed: (msg) => `Kon het gegeven niet laden: ${msg}`,
    notOnFile: "Niet bekend.",
    logFailed: "Kon het bekijken niet vastleggen, dus het gegeven blijft verborgen.",
    decryptFailed: "Dit gegeven kon niet worden ontsleuteld. Controleer PII_ENCRYPTION_KEY.",
    notAllowedFlags: "Je mag controlemeldingen niet als gecontroleerd markeren.",
    unknownFlag: "Onbekende controlemelding.",
    saveFailed: "Opslaan mislukt. Probeer het opnieuw.",
    alreadyChecked: "Al gecontroleerd, of niet gevonden.",
  },
};

export default nl;
