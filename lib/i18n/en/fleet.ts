/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * English: The Fleet page. Dutch is in ../nl/fleet.ts with the same keys.
 * Vehicle class, ownership and vehicle/fuel-card status are stored values and stay as they are.
 */
const en = {
  tiles: {
    onRoad: "Vehicles on the road",
    deadlines: "APK or RVV due in 30 days",
    idle: "Active vehicles without a driver",
    cards: "Fuel cards in use",
  },
  tabsLabel: "Fleet",
  /** For the table footers: "Showing 1–25 of 40 vehicles". */
  nouns: {
    vehicles: { one: "vehicle", many: "vehicles" },
    assignments: { one: "assignment", many: "assignments" },
    cards: { one: "fuel card", many: "fuel cards" },
  },
  tabs: {
    vehicles: "Vehicles",
    assignments: "Who drove what",
    cards: "Fuel cards",
  },
  /** Before a date: "Expired 3 Dec 2026", "Due 10 Jan 2027". */
  expired: "Expired",
  due: "Due",
  clearAll: "Clear search and filters",
  tryAnother: "Try another plate or name, or clear the filters.",
  status: "Status",
  vehicles: {
    cols: {
      vehicle: "Vehicle",
      driverNow: "Driver now",
      depotRoute: "Depot · route",
      ownership: "Owned or rented",
      rent: "Rent a month",
      apk: "APK until",
      rvv: "RVV until",
      insurer: "Insurer",
      status: "Status",
    },
    noOne: "No one",
    /** "+3 more" */
    more: (n: number) => `+${n} more`,
    searchLabel: "Search vehicles",
    searchPlaceholder: "Plate, model, driver…",
    type: "Type",
    ownership: "Owned or rented",
    show: "Show",
    focus: {
      all: "Everything",
      deadlines: "APK or RVV due",
      idle: "Without a driver",
    },
    emptyTitle: "No vehicles yet",
    noMatchTitle: "No vehicles match",
    emptyText: "Vans and trucks from the Fleet sheet show up here.",
  },
  assignments: {
    searchLabel: "Search assignments",
    searchPlaceholder: "Plate, driver, route…",
    when: "When",
    whenOpts: { all: "All", current: "Now", past: "Before" },
    cols: {
      vehicle: "Vehicle",
      driver: "Driver",
      depot: "Depot",
      route: "Route",
      from: "From",
      until: "Until",
    },
    now: "Now",
    emptyTitle: "No assignments yet",
    noMatchTitle: "Nothing matches",
    emptyText: "Which driver had which vehicle shows up here.",
  },
  cards: {
    searchLabel: "Search fuel cards",
    searchPlaceholder: "Last 4 digits, driver, plate…",
    provider: "Provider",
    /** A card without a provider: "Fuel card ···· 1234". */
    fuelCard: "Fuel card",
    cols: {
      card: "Card",
      driver: "Driver",
      vehicle: "Vehicle",
      issued: "Issued",
      returned: "Returned",
      note: "Note",
      status: "Status",
    },
    emptyTitle: "No fuel cards yet",
    noMatchTitle: "No fuel cards match",
    emptyText: "Fuel cards show up here with the last four digits only.",
    tryAnother: "Try another search, or clear the filters.",
  },
};

export default en;
