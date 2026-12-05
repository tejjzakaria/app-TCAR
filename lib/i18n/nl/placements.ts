/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/placements";

/** Dutch: The Placements page. Same keys as ../en/placements.ts. */
const nl: typeof en = {
  ongoing: "Doorlopend",
  tip: (name, from, to) => `${name}: ${from} tot ${to}`,
  timelineRuns: (from, to) => `Tijdlijn loopt van ${from} tot ${to}`,
  status: {
    active: "Actief",
    starting: "Start binnenkort",
    ending: "Eindigt binnenkort",
    ended: "Beëindigd",
  },
  tabs: {
    active: "Actief",
    starting: "Start binnenkort",
    ending: "Eindigt binnenkort",
    ended: (year) => `Beëindigd in ${year}`,
  },
  tiles: {
    active: "Actieve plaatsingen",
    starting: "Start binnenkort",
    ending: "Eindigt binnenkort",
    ended: (year) => `Beëindigd in ${year}`,
  },
  tabsLabel: "Status van plaatsing",
  searchLabel: "Plaatsingen zoeken",
  searchPlaceholder: "Chauffeur of partner…",
  partner: "Partner",
  allPartners: "Alle partners",
  contract: "Contract",
  legend: {
    fixed: "Vaste einddatum",
    ongoing: "Doorlopend",
    today: "Vandaag",
  },
  cols: {
    driver: "Chauffeur",
    partnerDepot: "Partner · depot",
    type: "Type",
    start: "Start",
    end: "Einde",
    status: "Status",
    actions: "Acties",
  },
  empty: {
    match: (q) => `Geen plaatsingen gevonden voor "${q}"`,
    filtered: "Geen plaatsingen met deze filters",
    active: "Geen actieve plaatsingen",
    starting: "Geen plaatsingen die binnenkort starten",
    ending: "Geen plaatsingen die binnenkort eindigen",
    ended: (year) => `Geen plaatsingen beëindigd in ${year}`,
    clear: "Zoekopdracht en filters wissen",
    showActive: "Actieve plaatsingen tonen",
    narrowedBody: "Probeer een andere naam of partner, of wis de filters.",
    activeBody: "Zodra een chauffeur bij een partnerdepot begint, verschijnt de plaatsing hier.",
    endedBody: "Plaatsingen die dit jaar zijn afgerond, verschijnen hier.",
    soonBody: "Plaatsingen die de komende weken starten of eindigen, verschijnen hier.",
  },
  exportList: "Lijst exporteren",
  noun: { one: "plaatsing", many: "plaatsingen" },
  errors: {
    load: (m) => `Kon de plaatsingen niet laden: ${m}`,
  },
};

export default nl;
