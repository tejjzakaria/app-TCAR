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
    incidents: { one: "incident", many: "incidents" },
  },
  tabs: {
    vehicles: "Vehicles",
    assignments: "Who drove what",
    cards: "Fuel cards",
    checks: "Van checks",
    incidents: "Incidents",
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
    /** "QR codes (12)": a sticker for every van shown that is in use, four to an A4 sheet. */
    qrSigns: (n: number) => `QR codes (${n})`,
    qrSignsHint:
      "PDF with a windshield sticker for each van shown that is Active or Off road, four to an A4 sheet: cut along the dashed lines. Stick it on the inside of the windshield, facing out. Drivers scan it with the app before their shift; only these stickers start a van check.",
    /** In the bulk bar: one PDF with a page for each ticked van. */
    qrSignsBulk: "QR codes (PDF)",
    qrFailed: "Could not make the PDF. Try again.",
    /** The database has no QR codes for the vans yet. */
    qrNotReady: "The vans have no QR codes yet: the database update for them has not been run.",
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
      titleMany: (n: number) => `Who has these ${n} cards?`,
      intro: "Fill-ups on a card come off the pay of the driver who has it, when they pay their own fuel.",
      driver: "Driver",
      noOne: "No one",
      fillUps: "Fill-ups already on this card",
      fillUpsMany: "Fill-ups already on these cards",
      leave: "Leave them as they are",
      /** "From November 2026: 12 fill-ups, € 1.411,69" */
      from: (month: string, n: number, total: string) => `From ${month}: ${n} ${n === 1 ? "fill-up" : "fill-ups"}, ${total}`,
      fromNote: "Those fill-ups move to the driver you choose.",
      loading: "Looking up fill-ups…",
      none: "No fill-ups on this card in the last 12 months.",
      noneMany: "No fill-ups on these cards in the last 12 months.",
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
      savedMany: (n: number, driver: string | null, moved: number) =>
        `${n} cards ${driver ? `given to ${driver}` : "taken back"}${moved ? `, ${moved} ${moved === 1 ? "fill-up" : "fill-ups"} moved` : ""}.`,
      /** Some of the ticked cards were saved before one failed. */
      partly: (done: number, total: number, error: string) => `${done} of ${total} cards saved. ${error}`,
      noAccess: "You cannot change fuel cards.",
      invalid: "That is not a valid choice.",
      noDriver: "That driver no longer exists.",
      couldNotSave: "The card could not be saved. Try again.",
      couldNotMove: "The card was saved, but its fill-ups could not be moved. Try again.",
    },
  },
  incidents: {
    searchLabel: "Search incidents",
    searchPlaceholder: "Plate, driver, depot, text…",
    show: "Show",
    focus: { all: "All incidents", open: "Open", handled: "Handled" },
    kinds: { damage: "Damage", accident: "Accident", complaint: "Complaint", no_show: "No-show", other: "Other" } as Record<string, string>,
    cols: { when: "Reported", kind: "What", depot: "Depot", van: "Van", driver: "Driver", note: "What happened", photos: "Photos", by: "Reported by", followUp: "Follow-up" },
    view: "View",
    noPhotos: "None",
    teamLeader: (name: string) => `${name} (team leader)`,
    markHandled: "Mark handled",
    undoHandled: "Undo",
    handled: (day: string) => `Handled ${day}`,
    handledMany: (n: number) => (n === 1 ? "1 incident marked handled." : `${n} incidents marked handled.`),
    handleFailed: "Could not save. Try again.",
    emptyTitle: "No incidents yet",
    emptyText: "Team leaders report damage, accidents, complaints and no-shows from the driver app. They show up here.",
    noMatchTitle: "No incidents match",
    tryAnother: "Try another search or filter.",
    dialogTitle: (kind: string, when: string) => `${kind} · ${when}`,
    close: "Close",
    loading: "Loading photos…",
    photoError: "The photos could not be opened. Try again.",
    last: "The last 12 months.",
  },
  checks: {
    searchLabel: "Search van checks",
    searchPlaceholder: "Plate, driver, route…",
    show: "Show",
    focus: { all: "All checks", action: "Needs follow-up", damage: "New damage", other: "Not the planned van", open: "Not finished", photos: "With photos" },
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
    qrOnly: "QR only",
    qrOnlyHint: "No photos asked that day (Settings → Van check)",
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
    handledMany: (n: number) => (n === 1 ? "1 van check marked handled." : `${n} van checks marked handled.`),
    // Extra columns of the CSV export.
    csvPlanned: "Planned van",
    csvClockIn: "Clocked in",
    csvClockOut: "Clocked out",
    csvHandled: "Handled at",
    csvHandledBy: "Handled by",
    nothingToDo: "—",
  },
  /** The RDW (Dutch vehicle register) import and a vehicle's details. */
  rdw: {
    import: "RDW import",
    importHint:
      "Load an RDW export (JSON, one entry per plate) to set each vehicle's make, model, APK, fuel, size and payload. Vehicles are matched by plate; plates that are not in the fleet yet are added as new vehicles.",
    importing: "Reading the RDW file…",
    /** After an import. */
    done: (n: number) => (n === 1 ? "RDW details set on 1 vehicle." : `RDW details set on ${n} vehicles.`),
    noDataFor: (plates: string) => `The RDW has nothing on ${plates}.`,
    /** "Added 4 new vehicles: V-13-PTS, …" */
    added: (n: number, plates: string) => (n === 1 ? `Added 1 new vehicle: ${plates}.` : `Added ${n} new vehicles: ${plates}.`),
    /** Plates not in the fleet that the RDW knew nothing about: not added. */
    skipped: (plates: string) => `Not added, as the RDW has nothing on them: ${plates}.`,
    /** "VFJ-32-D, V-13-PTS and 4 more" */
    list: (plates: string[]) => (plates.length > 5 ? `${plates.slice(0, 5).join(", ")} and ${plates.length - 5} more` : plates.join(", ")),
    nothingMatched: "Nothing to set: the RDW has no details for the plates in that file.",
    notRdw: "That is not an RDW export. Choose the JSON file with one entry per plate (Kenteken, Merk, …).",
    notReady: "The database is not ready for RDW details yet. Apply the latest migration first.",
    noAccess: "You cannot change vehicles.",
    couldNotSave: "The RDW details could not be saved. Try again.",
    couldNotRead: "That file could not be read.",
  },
  details: {
    /** In a vehicle's menu and as the plate's tooltip. */
    open: "Vehicle details",
    close: "Close",
    electric: "Electric",
    /** Highlight tiles. */
    apk: "APK until",
    since: "On the road since",
    /** "7 years" */
    age: (years: number) => (years < 1 ? "Less than a year" : years === 1 ? "1 year" : `${years} years`),
    payload: "Payload",
    listPrice: "List price",
    fleet: "In the fleet",
    driverNow: "Driver now",
    depotRoute: "Depot · route",
    ownership: "Owned or rented",
    rent: "Rent a month",
    insurer: "Insurer",
    rvv: "RVV until",
    notes: "Notes",
    vehicle: "Vehicle",
    category: "Category",
    body: "Body",
    axlesWheels: "Axles · wheels",
    axles: (n: number) => `${n} ${n === 1 ? "axle" : "axles"}`,
    wheels: (n: number) => `${n} ${n === 1 ? "wheel" : "wheels"}`,
    cylinders: "Cylinders",
    kind: "Kind",
    fitting: "Fitting",
    colour: "Colour",
    seats: "Seats",
    size: "Size and load",
    emptyMass: "Empty mass",
    maxMass: "Maximum mass",
    maxTrainMass: "Maximum with trailer",
    power: "Power",
    engineCc: "Engine size",
    co2: "CO₂ (WLTP)",
    /** An open recall at the RDW: the maker still has to fix something. */
    recall: "Open recall",
    recallHint: "The RDW has an open recall for this vehicle: book it in with the dealer.",
    odometer: "Odometer check",
    odometers: { Logisch: "Logical", Onlogisch: "Not logical", "Geen oordeel": "No judgement" } as Record<string, string>,
    length: "Length",
    width: "Width",
    wheelbase: "Wheelbase",
    engine: "Engine and emissions",
    fuel: "Fuel",
    euroClass: "Emission class",
    zero: "Zero emission",
    use: "Use (WLTP)",
    useNedc: "Use (NEDC)",
    range: "Range (WLTP)",
    rangeNedc: "Range (NEDC)",
    particulates: "Particulates",
    approval: "EU approval",
    register: "Registration",
    firstAdmission: "First admitted",
    lastRegistration: "In current name since",
    insured: "Insured (WAM)",
    yes: "Yes",
    no: "No",
    bpm: "Gross BPM",
    /** Footer: "From the RDW register, loaded 7 Dec 2026." */
    source: (when: string) => `From the RDW register, loaded ${when}.`,
    openRdw: "Open at RDW",
    noRdw: "No RDW details yet. Load an RDW export with RDW import on the Vehicles tab.",
    rdwEmpty: (when: string) => `The RDW had no details for this plate (checked ${when}).`,
    /** RDW vehicle categories. */
    categories: {
      M1: "Car",
      N1: "Light goods vehicle, up to 3.500 kg",
      N2: "Medium goods vehicle, 3.500 to 12.000 kg",
      N3: "Heavy goods vehicle, over 12.000 kg",
      L1: "Moped",
      L3: "Motorcycle",
    } as Record<string, string>,
    /** RDW values shown in English; others stay as the RDW writes them. */
    fuels: {
      Diesel: "Diesel",
      Benzine: "Petrol",
      Elektriciteit: "Electric",
      LPG: "LPG",
      CNG: "CNG",
      Waterstof: "Hydrogen",
    } as Record<string, string>,
    bodies: {
      Bestelwagen: "Van",
      Vrachtwagen: "Truck",
      Opleggertrekker: "Tractor unit",
      Stationwagen: "Estate",
    } as Record<string, string>,
    unknownFuel: "Fuel not known",
  },
  /** The Fuel filter on the Vehicles tab. */
  fuelFilter: "Fuel",

  /**
   * The windshield sticker (PDF). It shows both languages: the portal's
   * language first, then the other one in smaller type.
   */
  sticker: {
    /** The PDF's title and file name for several vans. */
    docTitle: "QR stickers",
    /** The pill at the top right. */
    label: "VAN CHECK",
    /** The first half of the line in the green band. */
    scan: "Scan before your shift",
    /** The second half: where to find it in the driver app. */
    how: "Open the app › Start van check",
    /** vehicles.vehicle_class (stored in English). Anything else shows as stored. */
    classes: { Van: "Van", "Box truck": "Box truck", Car: "Car" } as Record<string, string>,
  },
};

export default en;
