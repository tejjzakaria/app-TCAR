/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { num } from "@/lib/dates";

/** English: A driver's profile page. Dutch is in ../nl/driver.ts with the same keys. */
const en = {
  loadFailed: (msg: string) => `Could not load the driver: ${msg}`,
  loadProfileFailed: (msg: string) => `Could not load the driver profile: ${msg}`,

  eyebrow: "PEOPLE · DRIVERS",
  allDrivers: "All drivers",
  /** "12,5 h" */
  hours: (n: number) => `${num(n, 1)} h`,
  /** Dates of a placement, contract…: "3 Mar 2024 – now", "until 1 Jan 2027". */
  range: {
    open: (from: string) => `${from} – now`,
    until: (to: string) => `until ${to}`,
    none: "Dates not on file",
  },
  tiles: {
    hours: "Hours, last 4 weeks",
    shifts: "Shifts on file",
    finesOpen: "Fines and damage open",
    partnersNow: "Partners now",
    holidayLeftYear: (year: number) => `Holiday left, ${year}`,
    holidayLeft: "Holiday left",
    docsToFix: "Documents to fix",
  },

  header: {
    call: "Call",
    email: "Email",
    phone: "Phone",
    workEmail: "Work email",
    licence: "Licence",
    automaticOnly: (licences: string) => `${licences} (automatic only)`,
    since: "With us since",
    left: "Left",
    languages: "Languages",
    available: "Available",
    /** "Shiftbase ID" */
    externalId: (system: string) => `${system} ID`,
  },

  flagsTitle: "To check",
  alreadyChecked: (n: number) => `${n} already checked.`,

  placements: {
    title: "Partners and placements",
    none: "Not placed with a partner yet.",
    partnerId: (ref: string) => `Partner ID ${ref}`,
    now: "Now",
    starting: "Starting",
    ended: "Ended",
  },
  docs: {
    title: "Documents",
    none: "No documents on file.",
    numberEndsIn: (last4: string) => `Number ends in ${last4}`,
  },
  vehicles: {
    title: "Vehicle and fuel cards",
    none: "No vehicle or fuel card on file.",
    route: (route: string) => `route ${route}`,
    drivingNow: "Driving now",
    before: "Before",
    fuelCard: "Fuel card",
    forPlate: (plate: string) => `For ${plate}`,
    issued: (date: string) => `Issued ${date}`,
    returnedLower: (date: string) => `returned ${date}`,
  },
  items: {
    title: "Uniform and equipment",
    none: "Nothing handed out on file.",
    issued: (date: string) => `Issued ${date}`,
    deposit: (amount: string) => `deposit ${amount}`,
    charged: (amount: string) => `charged ${amount}`,
    returned: (date: string) => `Returned ${date}`,
    withDriver: "With driver",
  },
  noMoney: {
    title: "Contracts, pay and private details",
    body: "You are not allowed to see contracts, housing, fines and damage or leave.",
  },
  contracts: {
    title: "Contracts",
    none: "No contracts on file.",
    /** The type is a stored value ("Fixed term"). */
    contract: (number: number, type: string) => `Contract ${number} · ${type}`,
    hoursPerWeek: (h: number) => `${num(h, 1)} h a week`,
    current: "Current",
  },
  housing: {
    title: "Housing",
    none: "No housing through Team Cargo.",
    perWeek: (amount: string) => `${amount} / week`,
  },
  charges: {
    title: "Fines and damage",
    none: "No fines or damage on file.",
    /** After the amount in bold: "€ 120,00 still to deduct". */
    stillToDeduct: "still to deduct",
    nothingToDeduct: "Nothing left to deduct",
    allDeductions: "All deductions",
    open: (amount: string) => `${amount} open`,
    older: (n: number) => `+${n} older`,
  },
  leave: {
    title: "Leave",
    titleYear: (year: number) => `Leave ${year}`,
    none: "No leave balance on file.",
    atv: "ATV (shorter working week)",
    /** "160 h entitled + 8 h carried over − 4 h adjusted · 40 h taken" (hours already formatted). */
    detail: (p: { entitled: string; carried: string | null; adjusted: { sign: "+" | "−"; hours: string } | null; taken: string }) =>
      `${p.entitled} entitled${p.carried ? ` + ${p.carried} carried over` : ""}${p.adjusted ? ` ${p.adjusted.sign} ${p.adjusted.hours} adjusted` : ""} · ${p.taken} taken`,
    left: (hours: string) => `${hours} left`,
    otherYears: "Other years on the Leave page.",
  },
  private: {
    title: "Private details",
    intro: "Only people allowed to see private details see this. Showing a full number is written to the activity log.",
    none: "No private details on file.",
    dateOfBirth: "Date of birth",
    nationality: "Nationality",
    outsideEu: (nationality: string) => `${nationality} (outside the EU)`,
    address: "Address",
    privateEmail: "Private email",
    id: "ID",
    idValidUntil: "ID valid until",
    workPermit: "Work permit",
    workPermitUntil: (permit: string, date: string) => `${permit} until ${date}`,
    rni: "RNI registration",
    emergency: "Emergency contact",
    show: "Show",
    hide: "Hide",
  },
  shifts: {
    title: "Recent shifts",
    latest: (shown: number, total: number) => `latest ${num(shown)} of ${num(total)}`,
    source: "Source",
    allSources: "All sources",
    emptyTitle: "No shifts on file",
    emptyText: "Shifts from Shiftbase, Kenjo and partners show up here.",
    cols: {
      date: "Date",
      partnerDepot: "Partner · depot",
      route: "Route",
      time: "Time",
      break: "Break",
      hours: "Hours",
      source: "Source",
      approved: "Approved",
    },
    breakMinutes: (m: number) => `${m} min`,
    approved: "Approved",
    notYet: "Not yet",
    /** Used in "Showing 1–25 of 200 shifts". */
    noun: { one: "shift", many: "shifts" },
  },
};

export default en;
