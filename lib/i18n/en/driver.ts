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
    changeIban: "Change",
    addIban: "Add bank account",
    ibanTitle: "Bank account",
    ibanLabel: "IBAN",
    ibanHint: "Pay goes to this account. A new number replaces the old one; the change is written to the activity log.",
    ibanBad: "That is not a valid IBAN. Check the number.",
    ibanNotAllowed: "Only people allowed to edit private details can change the bank account.",
    ibanFailed: "Could not save the bank account. Try again.",
    ibanSaved: "Bank account saved",
  },
  payslips: {
    title: "Payslips",
    add: "Add payslip",
    month: "Month",
    net: "Net pay (€)",
    paidOn: "Paid on",
    file: "File (PDF or photo)",
    choose: "Choose file…",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    none: "No payslips yet. Added ones show in the driver app under Hours.",
    /** "€ 2.384,10 net" */
    netValue: (amount: string) => `${amount} net`,
    paidValue: (date: string) => `paid ${date}`,
    open: "Open",
    remove: "Remove",
    confirmDelete: (month: string) => `Remove the payslip for ${month}?`,
    deleteBody: "The driver no longer sees it in the app. The file is deleted.",
    needMonth: "Pick the month.",
    badAmount: "The net pay is not a number.",
    needFile: "Choose the payslip file.",
    badType: "Use a PDF, JPG or PNG file.",
    tooBig: "The file is larger than 10 MB.",
    failed: "Could not save the payslip. Try again.",
    openFailed: "Could not open the payslip.",
    saved: (month: string) => `Payslip for ${month} saved`,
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
  /** The driver app: who has access, invite and remove. */
  app: {
    button: "Driver app",
    title: "Driver app",
    /** Shown on the button when the driver uses the app. */
    using: "Using the app",
    intro: "The driver signs in to the app with this email and password. No email is sent: give them the login yourself.",
    invited: (date: string) => `Login made ${date}, not signed in yet.`,
    lastSignIn: (ago: string) => `Last signed in ${ago}.`,
    email: "Login email",
    emailHint: "Usually the driver's work email. Not a team member's email.",
    password: "Password",
    newPassword: "New password",
    passwordHint: "At least 8 characters.",
    keepPassword: "Leave empty to keep the current password.",
    generate: "Generate",
    inactive: "Only drivers who work with us can use the app.",
    noRights: 'You need Drivers "edit" to give app access.',
    create: "Create login",
    save: "Save login",
    revoke: "Remove access",
    revokeTitle: "Remove app access?",
    revokeBody: (name: string) => `${name} is signed out on every phone and can no longer sign in. You can make a new login later.`,
    saved: "Login saved. Give the driver the app address, the email and the password.",
    copy: "Copy login",
    copied: "Login copied",
    /** What "Copy login" puts on the clipboard, to paste into a message to the driver. */
    shareText: (url: string, email: string, password: string): string =>
      [`Team Cargo driver app: ${url}`, `Email: ${email}`, password ? `Password: ${password}` : ""].filter(Boolean).join("\n"),
    removed: "App access removed.",
    errors: {
      denied: 'You need Drivers "edit" to give app access.',
      unknown: "Unknown driver.",
      email: "Enter a valid email address.",
      password: "Set a password for the new login.",
      weak: "The password needs at least 8 characters (at most 72). Supabase may also refuse very common passwords.",
      staff: "This email belongs to a team member. Use another email for the driver.",
      inactive: "Only drivers who work with us can use the app.",
      taken: "Another sign-in account already uses this email.",
      session: "Your session has ended. Sign in again.",
      notDeployed: "The invite-driver function is not deployed on this Supabase project yet.",
      unreachable: "Could not reach the invite service. Try again.",
    },
  },

};

export default en;
