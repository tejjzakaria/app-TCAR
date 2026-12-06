/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";
import type en from "../en/documents";

/** Dutch: The Documents page. Same keys as ../en/documents.ts. */
const nl: typeof en = {
  badge: (partner: string) => `${partner}-badge`,
  requestedToday: "Vandaag aangevraagd",
  requestedOn: (day: string) => `Aangevraagd · ${day}`,
  expiresIn: (date: string, days: number) => `${date} · ${count(days, "dag", "dagen")}`,
  status: {
    crit: "Verloopt binnenkort",
    warn: "Verloopt",
    expired: "Verlopen",
    missing: "Ontbreekt",
    valid: "Geldig",
  },
  action: {
    renew: "Verlenging aanvragen",
    newCopy: "Nieuw exemplaar aanvragen",
    upload: "Upload aanvragen",
    view: "Bekijken",
  },
  stats: {
    valid: "Geldige documenten",
    expiring: "Verlopen binnen 30 dagen",
    expired: "Verlopen",
    missing: "Ontbreekt",
  },
  titles: {
    attention: "Actie nodig",
    expiring: "Verlopen binnen 30 dagen",
    expired: "Verlopen",
    missing: "Ontbreekt",
    valid: "Geldige documenten (laatste uploads)",
  },
  filterTiles: "Documenten filteren",
  allTypes: "Alle soorten",
  search: "Documenten zoeken",
  searchPlaceholder: "Chauffeur, document, nummer…",
  reminder: "Herinnering",
  reminderAll: "Alle",
  reminderNo: "Nog niet verstuurd",
  reminderYes: "Al verstuurd",
  type: "Soort",
  sendThese: (n: number) => `Herinnering sturen naar deze ${n}`,
  sendAll: "Alle herinneringen sturen",
  columns: {
    driver: "Chauffeur",
    document: "Document",
    number: "Nummer",
    expires: "Verloopt",
    status: "Status",
    action: "Actie",
    actions: "Acties",
  },
  noMatch: (q: string) => `Geen documenten gevonden voor “${q}”`,
  nothingNeedsAction: "Geen actie nodig",
  noneHere: "Geen documenten",
  clearAll: "Zoekopdracht en filters wissen",
  showAttention: "Toon wat actie nodig heeft",
  noMatchText: "Probeer een andere chauffeur, document of nummer, of wis de filters.",
  allValidText: "De documenten van alle chauffeurs zijn geldig. Verlopende en ontbrekende documenten verschijnen hier.",
  noFilterMatch: "Geen documenten voor dit filter.",
  pager: { one: "document", many: "documenten" },
  footer: "Chauffeurs krijgen automatisch een herinnering 30, 14 en 3 dagen voordat een document verloopt.",
  sent: {
    title: (n: number) => `${n} verstuurd door ${n === 1 ? "een chauffeur" : "chauffeurs"}`,
    hint: "Gefotografeerd in de chauffeursapp. Controleer ze en zet ze in het dossier.",
    when: (ago: string) => `verstuurd ${ago}`,
    photos: (n: number): string => (n === 1 ? "1 foto" : `${n} foto's`),
    onFileUntil: (date: string) => `in dossier tot ${date}`,
    review: "Controleren",
    dialogTitle: (doc: string, driver: string) => `${doc} van ${driver}`,
    photosFailed: "De foto's konden niet worden geopend.",
    photoAlt: (n: number, doc: string) => `${doc}, foto ${n}`,
    issuedOn: "Afgegeven op",
    expiresOn: "Geldig tot",
    expiresOnOptional: "Geldig tot (als het erop staat)",
    reason: "Reden als je hem terugstuurt",
    reasonHint: "De chauffeur ziet dit in de app.",
    reasonPh: "bijv. de foto is onscherp",
    replaces: "Goedkeuren vervangt het document in het dossier. Controleer daarna de laatste 4 cijfers op de pagina van de chauffeur.",
    needExpiry: "Vul de datum in tot wanneer hij geldig is.",
    beforeIssue: "Geldig tot ligt voor de afgiftedatum.",
    needReason: "Zeg waarom je hem terugstuurt: de chauffeur ziet het.",
    alreadyReviewed: "Iemand heeft deze al gecontroleerd.",
    failed: "Opslaan lukte niet. Probeer het opnieuw.",
    cancel: "Annuleren",
    reject: "Terugsturen",
    accept: "Goedkeuren en in dossier zetten",
    accepted: (doc: string, driver: string) => `${doc} van ${driver} staat in het dossier`,
    rejected: (doc: string, driver: string) => `${doc} teruggestuurd naar ${driver}`,
  },
  errors: {
    invalid: "Ongeldige documenten.",
    sendFailed: "Het verzoek kon niet worden verstuurd. Probeer het opnieuw.",
    notFound: "Document niet gevonden.",
    loadFailed: (msg: string) => `Documenten konden niet worden geladen: ${msg}`,
  },
};

export default nl;
