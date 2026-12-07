/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";
import type en from "../en/hours";

/** Dutch: The Hours page. Same keys as ../en/hours.ts. */
const nl: typeof en = {
  weekLabel: (n) => `Week ${n}`,
  timesheet: "Urenstaat",
  allPartners: "Alle partners",
  noun: { one: "urenstaat", many: "urenstaten" },
  tiles: {
    loggedIn: (week) => `Uren geregistreerd in ${week}`,
    loggedThisWeek: "Uren geregistreerd deze week",
    awaiting: "Wacht op goedkeuring",
    approved: "Goedgekeurd",
    overtime: "Overuren",
  },
  hoursValue: (v) => `${v} u`,
  prevWeek: "Vorige week",
  nextWeek: "Volgende week",
  noTimesheets: "Geen urenstaten",
  noWeeks: "Nog geen weken geregistreerd",
  searchLabel: "Urenstaten zoeken",
  searchPlaceholder: "Chauffeur of partner…",
  status: "Status",
  partner: "Partner",
  filter: {
    all: "Alle",
    waiting: "Wacht op goedkeuring",
    approved: "Goedgekeurd",
    overtime: "Meer dan 40 uur",
  },
  approveAll: "Alle getoonde goedkeuren",
  exportPayroll: "Exporteren naar salarisadministratie",
  csvSource: "Bron",
  cols: {
    driver: "Chauffeur",
    partner: "Partner",
    total: "Totaal",
    status: "Status",
    action: "Actie",
    actions: "Acties",
  },
  empty: {
    noneTitle: "Geen urenstaten deze week",
    matchTitle: (q) => `Geen urenstaten gevonden voor "${q}"`,
    statusTitle: "Geen urenstaten met deze status",
    partnerTitle: "Geen urenstaten voor deze partner",
    clear: "Zoekopdracht en filters wissen",
    showAll: "Alle partners tonen",
    noneBody: "Uren verschijnen hier zodra chauffeurs ze voor deze week registreren.",
    narrowedBody: "Probeer een andere naam of wis de filters.",
    partnerBody: "Geen van de chauffeurs van deze partner heeft deze week uren geregistreerd.",
  },
  shiftsFrom: (n, source) => `${count(n, "dienst", "diensten")} · ${source}`,
  approvedChip: "Goedgekeurd",
  awaitingChip: "Wacht",
  approve: "Goedkeuren",
  undoApproval: "Goedkeuring intrekken",
  overtimeNote: "Meer dan 40 uur in een week wordt oranje getoond en als overuren uitbetaald.",
  unreachable: "Kon de server niet bereiken. Probeer het opnieuw.",
  errors: {
    invalidState: "Ongeldige goedkeuringsstatus.",
    invalidSelection: "Ongeldige selectie.",
    save: (m) => `Kon de goedkeuring niet opslaan: ${m}`,
    notFound: "Sommige urenstaten zijn niet gevonden.",
    notAllowedShifts: "Je mag geïmporteerde diensten niet goedkeuren.",
    loadPartners: (m) => `Kon de partners niet laden: ${m}`,
    loadTimesheets: (m) => `Kon de urenstaten niet laden: ${m}`,
    loadShifts: (m) => `Kon de diensten niet laden: ${m}`,
    loadPlacements: (m) => `Kon de plaatsingen niet laden: ${m}`,
  },
};

export default nl;
