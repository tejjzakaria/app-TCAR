/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { num } from "@/lib/dates";
import type en from "../en/driver";

/** Dutch: A driver's profile page. Same keys as ../en/driver.ts. */
const nl: typeof en = {
  loadFailed: (msg) => `Kon de chauffeur niet laden: ${msg}`,
  loadProfileFailed: (msg) => `Kon het chauffeursprofiel niet laden: ${msg}`,

  eyebrow: "MENSEN · CHAUFFEURS",
  allDrivers: "Alle chauffeurs",
  hours: (n) => `${num(n, 1)} u`,
  range: {
    open: (from) => `${from} – nu`,
    until: (to) => `tot ${to}`,
    none: "Data niet bekend",
  },
  tiles: {
    hours: "Uren, laatste 4 weken",
    shifts: "Diensten bekend",
    finesOpen: "Boetes en schade open",
    partnersNow: "Partners nu",
    holidayLeftYear: (year) => `Vakantie over, ${year}`,
    holidayLeft: "Vakantie over",
    docsToFix: "Documenten in orde te maken",
  },

  header: {
    call: "Bellen",
    email: "E-mailen",
    phone: "Telefoon",
    workEmail: "Werk-e-mailadres",
    licence: "Rijbewijs",
    automaticOnly: (licences) => `${licences} (alleen automaat)`,
    since: "Bij ons sinds",
    left: "Vertrokken",
    languages: "Talen",
    available: "Beschikbaar",
    externalId: (system) => `${system}-ID`,
  },

  flagsTitle: "Te controleren",
  alreadyChecked: (n) => `${n} al gecontroleerd.`,

  placements: {
    title: "Partners en plaatsingen",
    none: "Nog niet geplaatst bij een partner.",
    partnerId: (ref) => `Partner-ID ${ref}`,
    now: "Nu",
    starting: "Begint",
    ended: "Afgelopen",
  },
  docs: {
    title: "Documenten",
    none: "Geen documenten bekend.",
    numberEndsIn: (last4) => `Nummer eindigt op ${last4}`,
  },
  vehicles: {
    title: "Voertuig en tankpassen",
    none: "Geen voertuig of tankpas bekend.",
    route: (route) => `route ${route}`,
    drivingNow: "Rijdt nu",
    before: "Eerder",
    fuelCard: "Tankpas",
    forPlate: (plate) => `Voor ${plate}`,
    issued: (date) => `Uitgegeven op ${date}`,
    returnedLower: (date) => `ingeleverd op ${date}`,
  },
  items: {
    title: "Kleding en uitrusting",
    none: "Niets uitgegeven bekend.",
    issued: (date) => `Uitgegeven op ${date}`,
    deposit: (amount) => `borg ${amount}`,
    charged: (amount) => `in rekening gebracht ${amount}`,
    returned: (date) => `Ingeleverd op ${date}`,
    withDriver: "Bij chauffeur",
  },
  noMoney: {
    title: "Contracten, loon en privégegevens",
    body: "Je mag geen contracten, huisvesting, boetes en schade of verlof zien.",
  },
  contracts: {
    title: "Contracten",
    none: "Geen contracten bekend.",
    contract: (number, type) => `Contract ${number} · ${type}`,
    hoursPerWeek: (h) => `${num(h, 1)} u per week`,
    current: "Huidig",
  },
  housing: {
    title: "Huisvesting",
    none: "Geen huisvesting via Team Cargo.",
    perWeek: (amount) => `${amount} per week`,
  },
  charges: {
    title: "Boetes en schade",
    none: "Geen boetes of schade bekend.",
    stillToDeduct: "nog in te houden",
    nothingToDeduct: "Niets meer in te houden",
    allDeductions: "Alle inhoudingen",
    open: (amount) => `${amount} open`,
    older: (n) => `+${n} ouder`,
  },
  leave: {
    title: "Verlof",
    titleYear: (year) => `Verlof ${year}`,
    none: "Geen verlofsaldo bekend.",
    atv: "ATV (kortere werkweek)",
    detail: (p) =>
      `${p.entitled} recht${p.carried ? ` + ${p.carried} overgezet` : ""}${p.adjusted ? ` ${p.adjusted.sign} ${p.adjusted.hours} aangepast` : ""} · ${p.taken} opgenomen`,
    left: (hours) => `${hours} over`,
    otherYears: "Andere jaren op de pagina Verlof.",
  },
  private: {
    title: "Privégegevens",
    intro: "Alleen wie privégegevens mag zien, ziet dit. Het tonen van een volledig nummer wordt vastgelegd in het activiteitenlog.",
    none: "Geen privégegevens bekend.",
    dateOfBirth: "Geboortedatum",
    nationality: "Nationaliteit",
    outsideEu: (nationality) => `${nationality} (buiten de EU)`,
    address: "Adres",
    privateEmail: "Privé-e-mailadres",
    id: "ID",
    idValidUntil: "ID geldig tot",
    workPermit: "Werkvergunning",
    workPermitUntil: (permit, date) => `${permit} tot ${date}`,
    rni: "RNI-inschrijving",
    emergency: "Contact bij nood",
    show: "Tonen",
    hide: "Verbergen",
  },
  shifts: {
    title: "Recente diensten",
    latest: (shown, total) => `laatste ${num(shown)} van ${num(total)}`,
    source: "Bron",
    allSources: "Alle bronnen",
    emptyTitle: "Geen diensten bekend",
    emptyText: "Diensten uit Shiftbase, Kenjo en van partners verschijnen hier.",
    cols: {
      date: "Datum",
      partnerDepot: "Partner · depot",
      route: "Route",
      time: "Tijd",
      break: "Pauze",
      hours: "Uren",
      source: "Bron",
      approved: "Goedgekeurd",
    },
    breakMinutes: (m) => `${m} min`,
    approved: "Goedgekeurd",
    notYet: "Nog niet",
    noun: { one: "dienst", many: "diensten" },
  },
};

export default nl;
