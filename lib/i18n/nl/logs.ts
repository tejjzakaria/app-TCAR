/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { capFirst, num } from "@/lib/dates";
import type en from "../en/logs";

/** The subject (what an entry is about, shown in bold) after a space, when there is one. */
const sp = (s?: string) => (s ? ` ${s}` : "");

/** Dutch: The activity log. Same keys as ../en/logs.ts. */
const nl: typeof en = {
  areas: {
    drivers: ["chauffeur", "chauffeurs"],
    driver_private: ["privégegevens", "privégegevens"],
    driver_documents: ["document", "documenten"],
    driver_contracts: ["contract", "contracten"],
    driver_external_ids: ["systeemnummer", "systeemnummers"],
    driver_charges: ["inhouding", "inhoudingen"],
    driver_charge_payments: ["termijn", "termijnen"],
    driver_items: ["item in bruikleen", "items in bruikleen"],
    driver_housing: ["huisvesting", "huisvestingsgegevens"],
    driver_logins: ["toegang tot de chauffeursapp", "toegang tot de chauffeursapp"],
    document_submissions: ["document uit de app", "documenten uit de app"],
    sick_reports: ["ziekmelding", "ziekmeldingen"],
    shift_clocks: ["inklokking", "inklokkingen"],
    van_checks: ["buscheck", "buschecks"],
    payslips: ["loonstrook", "loonstroken"],
    applications: ["sollicitatie", "sollicitaties"],
    placements: ["plaatsing", "plaatsingen"],
    partners: ["partner", "partners"],
    depots: ["depot", "depots"],
    partner_requests: ["aanvraag", "aanvragen"],
    roster_days: ["roosterdag", "roosterdagen"],
    depot_week: ["standaardweek", "standaardweken"],
    plan_shifts: ["geplande dienst", "geplande diensten"],
    plan_weeks: ["gepubliceerde week", "gepubliceerde weken"],
    timesheets: ["urenstaat", "urenstaten"],
    shifts: ["dienst", "diensten"],
    vehicles: ["voertuig", "voertuigen"],
    vehicle_assignments: ["voertuigtoewijzing", "voertuigtoewijzingen"],
    fuel_cards: ["tankpas", "tankpassen"],
    invoices: ["factuur", "facturen"],
    partner_statements: ["partneroverzicht", "partneroverzichten"],
    partner_statement_routes: ["overzichtsroute", "overzichtsroutes"],
    partner_statement_lines: ["overzichtsregel", "overzichtsregels"],
    partner_statement_driver_costs: ["bushuur, tank, boetes en voorschot van een chauffeur", "bushuur, tank, boetes en voorschot van chauffeurs"],
    partner_work: ["partnerwerkregel", "partnerwerkregels"],
    pay_codes: ["looncode", "looncodes"],
    payroll_periods: ["loonperiode", "loonperiodes"],
    payroll_lines: ["loonregel", "loonregels"],
    leave_balances: ["verlofsaldo", "verlofsaldi"],
    leave_taken: ["verlofboeking", "verlofboekingen"],
    bank_transactions: ["banktransactie", "banktransacties"],
    team_members: ["teamlid", "teamleden"],
    company_settings: ["bedrijfsgegevens", "bedrijfsgegevens"],
    profiles: ["profiel", "profielen"],
    notification_prefs: ["meldingsinstelling", "meldingsinstellingen"],
    report_months: ["rapportmaand", "rapportmaanden"],
    partner_retention: ["retentiecijfer", "retentiecijfers"],
  },

  groups: {
    people: "Chauffeurs en sollicitanten",
    work: "Partners en planning",
    hours: "Uren en diensten",
    fleet: "Voertuigen en tankpassen",
    money: "Facturatie en bank",
    payroll: "Salaris, verlof en inhoudingen",
    settings: "Team en instellingen",
    session: "Inloggen",
  },
  types: {
    all: "Alles",
    added: "Toegevoegd",
    changed: "Gewijzigd",
    deleted: "Verwijderd",
    viewed: "Privégegevens bekeken",
    signin: "Inloggen en beveiliging",
    files: "Geopende bestanden",
  },
  periods: { all: "Altijd", today: "Vandaag", "7d": "Afgelopen 7 dagen", "30d": "Afgelopen 30 dagen" },

  // "Chauffeur Jan de Vries toegevoegd": the subject sits between the noun and the verb.
  added: (one: string, s?: string) => `${capFirst(one)}${sp(s)} toegevoegd`,
  addedMany: (n: number, many: string, s?: string) => `${num(n)} ${many} toegevoegd${s ? ` (${s})` : ""}`,
  changed: (one: string, s?: string) => `${capFirst(one)}${sp(s)} gewijzigd`,
  deleted: (one: string, s?: string) => `${capFirst(one)}${sp(s)} verwijderd`,
  deletedMany: (n: number, many: string, s?: string) => `${num(n)} ${many} verwijderd${s ? ` (${s})` : ""}`,
  viewed: (field: string, s?: string) => `${capFirst(field)}${s ? ` van ${s}` : ""} bekeken`,
  privateFields: { bsn: "BSN", iban: "IBAN", id_number: "ID-nummer", other: "privégegevens" },
  events: {
    signed_in: "Ingelogd",
    signed_out: "Uitgelogd",
    mfa_enrolled: "Tweestapsverificatie ingesteld",
    mfa_failed: "Verkeerde authenticatorcode ingevoerd",
    password_changed: "Wachtwoord gewijzigd",
    mfa_reset_requested: "Reset van tweestapsverificatie gevraagd",
    mfa_reset: "Tweestapsverificatie gereset van",
    opened_file: "Bestand geopend",
  },
  otherEvent: "Iets gedaan",
  event: (name: string, s?: string) => `${name}${s ? `: ${s}` : ""}`,
  openedStatement: (s?: string) => `PDF van partneroverzicht${sp(s)} geopend`,

  filledIn: (fields: string) => `Ingevulde velden: ${fields}. Waarden worden nooit gelogd.`,
  changedFields: (fields: string) => `Gewijzigde velden: ${fields}. Waarden worden nooit gelogd.`,
  neverLogged: "Waarden worden nooit gelogd.",
  importedAtOnce: "In één keer geïmporteerd.",
  deletedAtOnce: "In één keer verwijderd.",
  during: (what: string) =>
    what === "setup" ? "Tijdens het instellen." : what === "sign-in" ? "Tijdens het inloggen." : `Tijdens ${what}.`,

  fields: {
    bsn: "BSN",
    iban: "IBAN",
    id_number: "ID-nummer",
    address: "Adres",
    file: "Bestand",
  },
  last4: (field: string) => `${field} (laatste 4)`,
  yes: "Ja",
  no: "Nee",
  system: "Systeem",
  systemPerson: "Systeem (imports, database)",
  errors: {
    load: (msg: string) => `Het activiteitenlog kon niet worden geladen: ${msg}`,
    people: (msg: string) => `De personen in het log konden niet worden geladen: ${msg}`,
  },

  noAccessTitle: "Je hebt geen toegang tot het activiteitenlog",
  noAccessBody:
    "Het activiteitenlog laat zien wat iedereen in het team heeft gedaan. Iemand met volledige toegang kan je toegang geven via Instellingen → Team.",
  tiles: {
    label: "Vandaag",
    actions: "Acties vandaag",
    signIns: "Inlogmomenten vandaag",
    views: "Privégegevens bekeken vandaag",
    deletions: "Verwijderingen vandaag",
  },
  activity: "Activiteit",
  search: "Zoek in het log op naam of onderwerp",
  searchPlaceholder: "Naam, chauffeur, kenteken…",
  person: "Persoon",
  everyone: "Iedereen",
  area: "Onderdeel",
  allAreas: "Alle onderdelen",
  type: "Soort",
  when: "Wanneer",
  noMatchTitle: "Niets gevonden met deze filters",
  noMatchText: "Probeer een andere persoon, een ander onderdeel of een andere periode.",
  emptyTitle: "Nog niets gelogd",
  emptyText: "Inlogmomenten, wijzigingen, verwijderingen en bekeken privégegevens verschijnen hier zodra ze gebeuren.",
  columns: { time: "Tijd", who: "Wie", what: "Wat", details: "Details" },
  showDetails: "Details tonen",
  hideDetails: "Details verbergen",
  changedTo: "gewijzigd in",
  outsidePortal: "Buiten het portaal gewijzigd (import of database)",
  pager: { one: "regel", many: "regels" },
  footer:
    "Elke toevoeging, wijziging en verwijdering wordt door de database zelf vastgelegd, samen met inlogmomenten, geopende bestanden en bekeken privégegevens. Niemand kan het log bewerken of verwijderen. Waarden van privégegevens (BSN, IBAN, ID-nummer, adres) worden er nooit in opgeslagen.",
};

export default nl;
