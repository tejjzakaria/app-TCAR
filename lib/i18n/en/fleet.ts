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
    checks: { one: "van check", many: "van checks" },
  },
  tabs: {
    vehicles: "Vehicles",
    assignments: "Who drove what",
    cards: "Fuel cards",
    checks: "Van checks",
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
    /** In a van's menu: its windshield QR code as a PDF. */
    qrSign: "QR code (PDF)",
    /** "QR codes (12)": every van shown that is in use, one A6 page each. */
    qrSigns: (n: number) => `QR codes (${n})`,
    qrSignsHint:
      "A6 PDF with a QR code for each van shown that is Active or Off road. Stick it on the inside of the windshield, facing out. Drivers scan it with the app before their shift.",
    qrFailed: "Could not make the PDF. Try again.",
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
    assign: {
      action: "Assign driver",
      change: "Change driver",
      /** In the Driver column of a card nobody has. */
      short: "Assign",
      title: (card: string) => `Who has ${card}?`,
      intro: "Fill-ups on a card come off the pay of the driver who has it, when they pay their own fuel.",
      driver: "Driver",
      noOne: "No one",
      fillUps: "Fill-ups already on this card",
      leave: "Leave them as they are",
      /** "From November 2026: 12 fill-ups, € 1.411,69" */
      from: (month: string, n: number, total: string) => `From ${month}: ${n} ${n === 1 ? "fill-up" : "fill-ups"}, ${total}`,
      fromNote: "Those fill-ups move to the driver you choose.",
      loading: "Looking up fill-ups…",
      none: "No fill-ups on this card in the last 12 months.",
      couldNotLoad: "Could not look up the fill-ups on this card.",
      /** "Now: Jan de Vries and 5 with no driver." */
      now: (who: string[], unlinked: number) => {
        const parts = [...who, ...(unlinked ? [`${unlinked} with no driver`] : [])];
        return `Now: ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0]}.`;
      },
      cancel: "Cancel",
      save: "Save",
      saved: (card: string, driver: string | null, moved: number) =>
        `${card} ${driver ? `given to ${driver}` : "taken back"}${moved ? `, ${moved} ${moved === 1 ? "fill-up" : "fill-ups"} moved` : ""}.`,
      noAccess: "You cannot change fuel cards.",
      invalid: "That is not a valid choice.",
      noDriver: "That driver no longer exists.",
      couldNotSave: "The card could not be saved. Try again.",
      couldNotMove: "The card was saved, but its fill-ups could not be moved. Try again.",
    },
  },
  checks: {
    searchLabel: "Search van checks",
    searchPlaceholder: "Plate, driver, route…",
    show: "Show",
    focus: { all: "All checks", action: "Needs follow-up", damage: "New damage", other: "Not the planned van", open: "Not finished" },
    cols: {
      day: "Day",
      driver: "Driver",
      van: "Van",
      route: "Depot · route",
      photos: "Photos",
      damage: "Damage",
      clock: "Clocked",
      followUp: "Follow-up",
    },
    /** "Planned: V-123-AB" */
    planned: (plate: string) => `Planned: ${plate}`,
    notPlanned: "Not the planned van",
    noPlan: "No van planned",
    methods: { plate: "Plate scanned", qr: "QR scanned", typed: "Plate typed" } as Record<string, string>,
    damage: "New damage",
    noDamage: "None",
    open: "Not finished",
    /** "07:02 – 15:31" */
    clockRange: (from: string, to: string | null) => (to ? `${from} – ${to}` : `${from} – …`),
    notClocked: "Not clocked in",
    view: "Photos",
    /** Dialog title: "V-482-TK · Ahmed Bakker" */
    dialogTitle: (plate: string, driver: string) => `${plate} · ${driver}`,
    kinds: {
      front: "Front",
      back: "Back",
      left: "Left side",
      right: "Right side",
      interior: "Interior",
      dashboard: "Dashboard",
    } as Record<string, string>,
    loading: "Loading photos…",
    noPhoto: "No photo",
    photoError: "The photos could not be opened. Try again.",
    close: "Close",
    note: "Damage note",
    emptyTitle: "No van checks yet",
    emptyText: "Van checks from the driver app show up here: the van, six photos and any new damage.",
    noMatchTitle: "No van checks match",
    tryAnother: "Try another search, or clear the filters.",
    last: "Last 60 days.",
    markHandled: "Mark handled",
    undoHandled: "Undo",
    /** "Handled · 7 Dec · anna@teamcargo.nl" */
    handled: (when: string, who: string | null) => `Handled · ${when}${who ? ` · ${who}` : ""}`,
    handleFailed: "Could not save. Try again.",
    nothingToDo: "—",
  },
};

export default en;
