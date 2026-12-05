/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";

/** English: The Planning page. Dutch is in ../nl/planning.ts with the same keys. */
const en = {
  /** "Week 49" */
  weekLabel: (n: number) => `Week ${n}`,
  tiles: {
    needed: "Drivers needed",
    planned: "Planned",
    open: "Still open",
    answered: "Answered availability",
    /** "12 of 40" */
    of: (a: number, b: number) => `${a} of ${b}`,
  },
  prevWeek: "Previous week",
  nextWeek: "Next week",
  thisWeek: "This week",
  standardWeek: "Standard week",
  fill: "Fill from usual",
  publish: "Publish week",
  /** "Publish 3 changes" */
  publishChanges: (n: number) => `Publish ${count(n, "change", "changes")}`,
  /** "Published Sat 5 Dec at 14:02 by Sara" */
  published: (when: string, by: string | null) => `Published ${when}${by ? ` by ${by}` : ""}`,
  notPublished: "Not published: drivers don't see this week yet.",
  readOnly: 'You can view the planning. Changing it needs Planning "edit".',

  depot: "Depot",
  cell: {
    /** "6/8" is the count; these are the words under it. */
    open: (n: number) => `${n} open`,
    full: "Full",
    over: (n: number) => `${n} extra`,
    none: "Nobody needed",
    changed: "Changed for this day",
    add: (depot: string, day: string) => `Plan a driver at ${depot} on ${day}`,
    settings: (depot: string, day: string) => `${depot} on ${day}: drivers needed and times`,
    shift: (name: string) => `${name}: change or remove`,
    warning: "Needs a look",
    changedSince: "Changed since publishing",
    noVan: "No van",
    noRoute: "No route",
  },
  legend: {
    full: "Full",
    open: "Drivers missing",
    warning: "Warning on a driver",
    changed: "Changed since publishing",
  },
  noStandard: "No depot has a standard week yet, so the board does not know how many drivers you need.",
  setStandard: "Set the standard week",
  empty: {
    noDepotsTitle: "No depots yet",
    noDepotsBody: "Add depots to a partner on the Partners page to plan drivers for them here.",
  },

  // ── Side panel ──
  panel: {
    title: "Drivers",
    dayLabel: "Day",
    search: "Search drivers",
    available: "Available, not planned",
    noAnswer: "No answer yet",
    unavailable: "Can't work",
    planned: "Planned",
    nobody: "Nobody here.",
    plan: "Plan",
    /** "Plan Jan on Sat 5 Dec" */
    planAt: (name: string, day: string) => `Plan ${name} on ${day}`,
    week: (name: string) => `${name}: availability and link`,
    notPlaced: "No placement this week",
    placedOnly: "Shows drivers with a placement this week. Find anyone else with + on the board.",
  },
  links: {
    title: "Availability links",
    /** "8 of 40 answered" */
    answered: (a: number, b: number) => `${a} of ${b} answered`,
    none: "No links for this week yet.",
    make: "Make links",
    /** "Make 12 links" */
    makeCount: (n: number) => `Make ${count(n, "link", "links")}`,
    made: (n: number) => (n === 0 ? "Every driver already has a link." : `Made ${count(n, "link", "links")}.`),
    intro:
      "Each driver placed this week gets a personal link to tap the days they can work. Copy a link from the driver's week; sending by SMS comes later.",
  },

  // ── Dialogs ──
  shift: {
    addTitle: "Plan a driver",
    editTitle: (name: string) => `${name}`,
    driver: "Driver",
    pickDriver: "Choose a driver…",
    groupHereYes: "Placed here, available",
    groupHereNoAnswer: "Placed here, no answer yet",
    groupOther: "Other drivers",
    groupNo: "Said they can't work",
    groupPlanned: "Already planned this day",
    day: "Day",
    depot: "Depot",
    route: "Route",
    routeHint: "Usual routes at this depot:",
    van: "Van",
    noVan: "No van",
    usual: "usual",
    /** "VDB14R · Ford Transit" */
    vanLabel: (plate: string, label: string) => (label ? `${plate} · ${label}` : plate),
    start: "Start",
    end: "End",
    note: "Note for the planning",
    save: "Save",
    add: "Plan driver",
    saving: "Saving…",
    remove: "Take off this day",
    removing: "Taking off…",
    removedPublished: "Taken off. Their link shows the shift as cancelled.",
    removed: "Taken off this day.",
    saved: "Saved.",
    added: (name: string) => `${name} is planned.`,
  },
  day: {
    title: (depot: string, day: string) => `${depot} · ${day}`,
    needed: "Drivers needed",
    start: "Start",
    end: "End",
    note: "Note",
    standard: (n: number) => `Standard for this weekday: ${count(n, "driver", "drivers")}`,
    reset: "Back to the standard week",
    save: "Save day",
  },
  standard: {
    title: "Standard week",
    intro: "How many drivers each depot needs on a normal week, and its usual times. Change single days on the board.",
    times: "Times",
    save: "Save standard week",
    saved: "Standard week saved.",
  },
  driverWeek: {
    intro: "Their answer per day. Change it when they call or text you.",
    yes: "Yes",
    no: "No",
    unknown: "?",
    fromDriver: "From the driver",
    fromOffice: "Entered by the office",
    note: "Their note",
    shifts: "Planned this week",
    noShifts: "Not planned this week.",
    link: "Their link",
    noLink: "No link for this week yet.",
    makeLink: "Make link",
    copy: "Copy link",
    copied: "Link copied",
    renew: "New link",
    renewHint: "Makes a new link; the old one stops working.",
    answeredAt: (when: string) => `Answered ${when}`,
    notAnswered: "Not answered yet",
  },
  sms: {
    textLinks: "Text links",
    textSchedule: "Text schedule",
    textOne: "Send by SMS",
    askTitle: "Text drivers their link?",
    scheduleTitle: (week: string) => `Text drivers their schedule for ${week}?`,
    oneTitle: (name: string) => `Text ${name} their link?`,
    counting: "Counting…",
    askBody: (n: number) =>
      `Sends an SMS with their personal link to ${count(n, "driver", "drivers")} placed this week who have not had one yet.`,
    scheduleBody: (n: number) =>
      `Sends an SMS to ${count(n, "driver", "drivers")} planned this week: their schedule is ready on their link.`,
    oneBody: "Sends an SMS with their personal link for this week.",
    noPhone: (n: number) => `${count(n, "driver has", "drivers have")} no phone number and will be skipped.`,
    nobody: "Nobody to text.",
    cost: "Texts are sent and paid through Twilio.",
    send: (n: number) => `Send ${count(n, "text", "texts")}`,
    sent: (n: number, failed: number) =>
      failed
        ? `Texted ${count(n, "driver", "drivers")}. ${count(failed, "text", "texts")} failed.`
        : `Texted ${count(n, "driver", "drivers")}.`,
    sentAt: (when: string) => `Texted ${when}`,
    notSetUp: "SMS is not set up yet. Add the Twilio details and the portal's public address in Supabase (Edge Functions → Secrets).",
    notDeployed: "The SMS function is not deployed yet.",
    unpublished: "Publish the week first, then text the schedule.",
    session: "Your session has ended. Sign in again.",
  },
  fillDialog: {
    title: "Fill from usual?",
    body: "Each depot gets its own drivers (their placement there) on the days they said yes, with their usual route and van, until the depot has enough. Days before today are skipped and nobody is planned twice on a day.",
    withUnanswered: "Also plan drivers who haven't answered",
    withUnansweredHint: "Useful until drivers use their links.",
    confirm: "Fill",
    done: (n: number) => (n === 0 ? "Nothing to fill: no free drivers for the open spots." : `Planned ${count(n, "driver", "drivers")}.`),
  },
  publishDialog: {
    title: (week: string) => `Publish ${week}?`,
    body: "Drivers with a link then see their days, depot, route, van and times. Changes you make after this are marked on their link until you publish again.",
    confirm: "Publish",
    done: "Published. Drivers see this week on their link.",
  },

  docTypes: {
    "Driving licence": "Driving licence",
    "ID card": "ID card",
    "Residence permit": "Residence permit",
  },
  warnings: {
    doc: (type: string, date: string) => `${type} expired on ${date}`,
    unavailable: "Said they can't work this day",
    noAnswer: "Hasn't answered for this day",
    onLeave: "On leave",
    twice: (where: string) => `Also planned at ${where} this day`,
    notPlaced: "No placement at this depot",
    apk: (plate: string, date: string) => `APK of ${plate} expired on ${date}`,
    vanTwice: (plate: string) => `${plate} is also planned for someone else this day`,
    vanGone: "This van is no longer active",
  },
  /** "1 warning" / "3 warnings" */
  warningCount: (n: number) => count(n, "warning", "warnings"),
  driverCount: (n: number) => count(n, "driver", "drivers"),

  unreachable: "Could not reach the server. Try again.",
  errors: {
    load: (what: string, m: string) => `Could not load the ${what}: ${m}`,
    loadWeeks: (m: string) => `Could not load weeks: ${m}`,
    notAllowed: "You are not allowed to change the planning.",
    invalidDay: "Invalid day.",
    unknownDepot: "Unknown depot.",
    unknownDriver: "Unknown driver.",
    unknownVehicle: "Unknown van.",
    invalidTime: "Enter times as hh:mm, for example 07:30.",
    invalidNeeded: "Enter a number of drivers from 0 to 500.",
    alreadyThere: "This driver is already planned at this depot that day.",
    gone: "This shift no longer exists. Reload the page.",
    save: (m: string) => `Could not save: ${m}`,
  },
};

export default en;
