/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/fleet";

/** Dutch: The Fleet page. Same keys as ../en/fleet.ts. */
const nl: typeof en = {
  tiles: {
    onRoad: "Voertuigen op de weg",
    deadlines: "APK of RVV binnen 30 dagen",
    idle: "Actieve voertuigen zonder chauffeur",
    cards: "Tankpassen in gebruik",
  },
  tabsLabel: "Wagenpark",
  nouns: {
    vehicles: { one: "voertuig", many: "voertuigen" },
    assignments: { one: "toewijzing", many: "toewijzingen" },
    cards: { one: "tankpas", many: "tankpassen" },
  },
  tabs: {
    vehicles: "Voertuigen",
    assignments: "Wie reed wat",
    cards: "Tankpassen",
  },
  expired: "Verlopen",
  due: "Vervalt",
  clearAll: "Zoekopdracht en filters wissen",
  tryAnother: "Probeer een ander kenteken of andere naam, of wis de filters.",
  status: "Status",
  vehicles: {
    cols: {
      vehicle: "Voertuig",
      driverNow: "Huidige chauffeur",
      depotRoute: "Depot · route",
      ownership: "Eigendom of huur",
      rent: "Huur per maand",
      apk: "APK tot",
      rvv: "RVV tot",
      insurer: "Verzekeraar",
      status: "Status",
    },
    noOne: "Niemand",
    more: (n) => `+${n} meer`,
    searchLabel: "Voertuigen zoeken",
    searchPlaceholder: "Kenteken, model, chauffeur…",
    type: "Type",
    ownership: "Eigendom of huur",
    show: "Toon",
    focus: {
      all: "Alles",
      deadlines: "APK of RVV verloopt",
      idle: "Zonder chauffeur",
    },
    emptyTitle: "Nog geen voertuigen",
    noMatchTitle: "Geen voertuigen gevonden",
    emptyText: "Bestelbussen en vrachtwagens uit de wagenparksheet verschijnen hier.",
  },
  assignments: {
    searchLabel: "Toewijzingen zoeken",
    searchPlaceholder: "Kenteken, chauffeur, route…",
    when: "Wanneer",
    whenOpts: { all: "Alle", current: "Nu", past: "Eerder" },
    cols: {
      vehicle: "Voertuig",
      driver: "Chauffeur",
      depot: "Depot",
      route: "Route",
      from: "Van",
      until: "Tot",
    },
    now: "Nu",
    emptyTitle: "Nog geen toewijzingen",
    noMatchTitle: "Niets gevonden",
    emptyText: "Hier zie je welke chauffeur welk voertuig had.",
  },
  cards: {
    searchLabel: "Tankpassen zoeken",
    searchPlaceholder: "Laatste 4 cijfers, chauffeur, kenteken…",
    provider: "Aanbieder",
    fuelCard: "Tankpas",
    cols: {
      card: "Pas",
      driver: "Chauffeur",
      vehicle: "Voertuig",
      issued: "Uitgegeven",
      returned: "Ingeleverd",
      note: "Notitie",
      status: "Status",
    },
    emptyTitle: "Nog geen tankpassen",
    noMatchTitle: "Geen tankpassen gevonden",
    emptyText: "Tankpassen verschijnen hier met alleen de laatste vier cijfers.",
    tryAnother: "Probeer een andere zoekopdracht of wis de filters.",
  },
};

export default nl;
