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
  errors: {
    invalid: "Ongeldige documenten.",
    sendFailed: "Het verzoek kon niet worden verstuurd. Probeer het opnieuw.",
    notFound: "Document niet gevonden.",
    loadFailed: (msg: string) => `Documenten konden niet worden geladen: ${msg}`,
  },
};

export default nl;
