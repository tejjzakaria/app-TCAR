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
  /** While a week that was not loaded ahead is on its way. */
  loadingWeek: "Loading the week…",
  depotSwitch: {
    label: "Depots",
    all: "All depots",
    open: (n: number) => `${n} open`,
    full: "Full",
    limited: (n: number) =>
      n === 1
        ? "You plan this depot only. Publishing the week is for someone who plans every depot."
        : `You plan these ${n} depots only. Publishing the week is for someone who plans every depot.`,
  },
  standardWeek: "Standard week",
  copyDay: "Copy a day",
  copyWeeksButton: "Copy weeks",
  publish: "Publish week",
  /** "Publish 3 changes" */
  publishChanges: (n: number) => `Publish ${count(n, "change", "changes")}`,
  /** "Published Sat 5 Dec at 14:02 by Sara" */
  published: (when: string, by: string | null) => `Published ${when}${by ? ` by ${by}` : ""}`,
  notPublished: "Not published: drivers don't see this week yet.",
  readOnly: 'You can view the planning. Changing it needs Planning "edit".',

  depot: "Depot",
  dayPicker: "Day of the week",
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
    /** "Worked 8,5 h" (the number comes formatted) */
    worked: (h: string) => `Worked ${h} h`,
    noShow: "No-show",
    /** Live status of today's shifts, from the driver app. */
    live: {
      in: (time: string) => `Clocked in ${time}`,
      out: (time: string) => `Clocked out ${time}`,
      /** The database clocked them out at the planned end. */
      autoOut: (time: string) => `Auto clocked out ${time}`,
      /** Started a break in the driver app and not ended it yet. */
      onBreak: (time: string) => `On break since ${time}`,
      checking: "Doing the van check",
      checked: "Van checked, not clocked in",
      late: "Late: no van check",
      lateChecking: "Late: van check not finished",
      lateChecked: "Late: not clocked in",
      damage: "New van damage",
      otherVan: "Other van than planned",
    },
  },
  legend: {
    full: "Full",
    open: "Drivers missing",
    warning: "Warning on a driver",
    changed: "Changed since publishing",
    clockedIn: "Clocked in (driver app)",
    late: "Late or van damage",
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
    routeHint: "Usual routes at this depot (tap more than one for several):",
    routePlaceholder: "e.g. 45, 46",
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
    removedPublished: "Taken off. It disappears from the driver's app without a message.",
    removed: "Taken off this day.",
    saved: "Saved.",
    added: (name: string) => `${name} is planned.`,
    /** "8,5" comes formatted. */
    confirmedNote: (h: string) => `Confirmed as worked: ${h} hours. Change it under Confirm hours.`,
    noShowNote: "Marked as a no-show. Change it under Confirm hours.",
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
  copy: {
    title: "Copy this day",
    intro: "Drivers needed, times and the planned drivers, as saved, go to the days you pick.",
    thisWeek: "This week",
    otherDay: "Another day",
    add: "Add",
    remove: (day: string) => `Leave out ${day}`,
    allDepots: (n: number) => `Every depot on the board (${n})`,
    button: (n: number) => (n === 0 ? "Copy" : `Copy to ${count(n, "day", "days")}`),
    copying: "Copying…",
    pick: "Pick a day to copy to.",
    dialogTitle: "Copy a day",
    from: "Copy from",
    depot: "Depot",
    everyDepot: (n: number) => `Every depot (${n})`,
    to: "Copy to",
    wholeWeek: "Whole week",
    noneOfWeek: "None of this week",
    done: (added: number, alreadyPlanned: number, unavailable: number, replaced: number) =>
      [
        `Day copied: ${count(added, "driver", "drivers")} planned.`,
        replaced ? `${count(replaced, "driver", "drivers")} taken off first.` : "",
        alreadyPlanned ? `${count(alreadyPlanned, "driver was", "drivers were")} already planned that day.` : "",
        unavailable ? `${count(unavailable, "driver is", "drivers are")} on leave or not available.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    /** Only drivers needed and times copied. */
    doneDays: (n: number) => `Drivers needed and times copied to ${count(n, "day", "days")}.`,
    introOptions:
      "Pick a day, what goes along and where it goes. Drivers on leave, who said no or are already planned elsewhere are left out.",
    /** "Mon 7 Dec: 11 drivers needed, 9 planned." */
    holds: (day: string, needed: number, planned: number) => `${day}: ${needed} needed, ${planned} planned.`,
    what: "What to copy",
    whatDays: "Drivers needed, times and note",
    whatDrivers: (n: number) => `The planned drivers (${n})`,
    whatVans: "With their vans",
    whatVansHint: "Each driver gets the van they have on the new day, else the same van, unless someone else drives it then.",
    whatRoutes: "With their routes",
    pickWhat: "Pick something to copy.",
    existing: "Drivers already planned on those days",
    keepExisting: "Keep them",
    replaceExisting: "Replace them",
    keepHint: "They stay; the copied drivers are added next to them.",
    replaceHint: "They are taken off first, at the depots copied. Drivers who already worked or clocked in stay.",
    quick: "Quick",
    restOfWeek: "Rest of this week",
    workdays: "Mon–Fri",
    /** "Next Monday" */
    nextWeekSame: (weekday: string) => `Next ${weekday}`,
    wholeNextWeek: "Whole next week",
    /** "Every Monday for" */
    weekly: (weekday: string) => `Every ${weekday} for`,
    weeklyCount: "How many weeks",
    weeks: (n: number) => `${n} weeks`,
    clear: "Clear all",
    /** "· 5 days picked" */
    picked: (n: number) => `${count(n, "day", "days")} picked`,
    tooMany: (max: number) => `Pick at most ${max} days at once.`,
  },
  copyWeeks: {
    title: "Copy weeks",
    intro:
      "Copy a whole week, or a block of up to four weeks, onto later weeks. Drivers on leave, off sick, who said no or are already planned elsewhere are left out.",
    from: "Copy from",
    block: "Weeks in the block",
    blockOf: (n: number) => count(n, "week", "weeks"),
    to: "Paste from",
    repeats: "How often",
    /** "Once" / "3 times": how often the block is pasted, one after another. */
    times: (n: number) => (n === 1 ? "Once" : `${n} times`),
    quick: "Quick",
    nextWeek: "Next week",
    /** "Next 4 weeks" */
    nextWeeks: (n: number) => `Next ${n} weeks`,
    /** "Week 51 · 14 Dec – 20 Dec" */
    weekOption: (n: number, range: string) => `Week ${n} · ${range}`,
    /** "Week 51" */
    weekShort: (n: number) => `Week ${n}`,
    /** "Week 50: 70 needed, 64 planned." */
    holds: (week: string, needed: number, planned: number) => `${week}: ${needed} needed, ${planned} planned.`,
    whatDrivers: "The planned drivers",
    goesTo: "Goes to",
    preview: "What happens",
    checking: "Checking…",
    colWeek: "Week",
    colAdded: "Planned",
    colBusy: "Already planned",
    colAway: "Away",
    colReplaced: "Taken off",
    colNoVan: "No van",
    /** The preview table's total row: "Total, 4 weeks" */
    total: (weeks: number) => `Total, ${count(weeks, "week", "weeks")}`,
    awayHint: "Away: on leave, off sick or said no that day.",
    noVanHint: "No van: their van is driven by someone else that day, so they are planned without one.",
    busyHint: "Already planned: the driver works somewhere else that day.",
    draft: "Draft",
    published: "Published",
    publishedWarning: (n: number) => `${count(n, "week is", "weeks are")} published: drivers see the changes at once.`,
    /** Only drivers needed and times copied: "Drivers needed and times go to 4 weeks." */
    daysOnly: (weeks: number) => `Drivers needed and times go to ${count(weeks, "week", "weeks")}.`,
    nothingPlanned: "No drivers are planned in the block at these depots.",
    button: (n: number) => `Copy to ${count(n, "week", "weeks")}`,
    copying: "Copying…",
    done: (weeks: number, added: number, alreadyPlanned: number, unavailable: number, replaced: number, noVan: number) =>
      [
        `Copied to ${count(weeks, "week", "weeks")}: ${count(added, "shift", "shifts")} planned.`,
        replaced ? `${count(replaced, "shift", "shifts")} taken off first.` : "",
        alreadyPlanned ? `${count(alreadyPlanned, "was", "were")} skipped: the driver was already planned.` : "",
        unavailable ? `${count(unavailable, "was", "were")} skipped: the driver is away.` : "",
        noVan ? `${count(noVan, "driver has", "drivers have")} no van: someone else drives it.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    doneDays: (weeks: number) => `Drivers needed and times copied to ${count(weeks, "week", "weeks")}.`,
    badBlock: (max: number) => `A block holds 1 to ${max} weeks.`,
    tooMany: (max: number) => `Copy to at most ${max} weeks at once.`,
    overlap: "The weeks copied to overlap the weeks copied from.",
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
  sick: {
    /** "2 sick reports" */
    title: (n: number): string => (n === 1 ? "1 sick report" : `${n} sick reports`),
    hint: "From the driver app. Cover the routes, then mark each one handled.",
    /** "reported Mon 7 Dec, 05:42" */
    reported: (day: string, time: string) => `reported ${day}, ${time}`,
    callback: "Call back",
    /** "Sick from Mon 7 Dec · back: not sure yet" */
    span: (from: string, back: string) => `Sick from ${from} · back: ${back}`,
    back: { unsure: "not sure yet", next_day: "the next day", days: "in 2–3 days", week: "next week" },
    released: (list: string) => `Taken off the plan: ${list}`,
    noneReleased: "No planned shifts were taken off the plan.",
    handle: "Mark handled",
    done: (driver: string) => `${driver}'s sick report is handled`,
    failed: "Could not mark it handled. Refresh and try again.",
    /** History on the driver page and under Leave. */
    historyTitle: (n: number): string => (n === 1 ? "1 sick report" : `${n} sick reports`),
    historyHint: (days: number) => `From the driver app, the last ${days} days`,
    historyEmpty: "No sick reports from the driver app.",
    open: "Open",
    /** "Handled by anna@teamcargo.nl, Mon 7 Dec 09:12" */
    handledBy: (who: string, when: string) => `Handled by ${who}, ${when}`,
    changeBack: "Change back date",
    backOn: "Back on",
    backOnHint: "The first day they work again. Leave empty when not sure.",
    save: "Save",
    cancel: "Cancel",
    backSaved: "Back date saved",
    backFailed: "Could not save the back date. It must be after the first sick day.",
    // The driver is better again
    markRecovered: "Recovered",
    workingFrom: "Working again from",
    workingFromHint: "The first day they can work. From the first sick day up to tomorrow.",
    restoreShifts: (n: number) => `Put their ${n === 1 ? "cancelled shift" : `${n} cancelled shifts`} from that day back on the plan`,
    recovered: (driver: string, n: number) =>
      `${driver} is marked as recovered${n ? `, ${n === 1 ? "1 shift" : `${n} shifts`} back on the plan` : ""}`,
    recoverRange: "Pick a day from the first sick day up to tomorrow.",
    recoverAlready: "This driver is already back. Refresh the page.",
    recoverFailed: "Could not mark them recovered. Refresh and try again.",
    /** "Sick from Mon 7 Dec · back at work Wed 9 Dec" */
    spanRecovered: (from: string, back: string) => `Sick from ${from} · back at work ${back}`,
    /** "Recovered, back Wed 9 Dec (driver)" */
    recoveredDriver: (back: string) => `Better, back ${back} · said by the driver`,
    recoveredOffice: (back: string, who: string) => `Recovered, back ${back} · ${who}`,
  },
  requests: {
    /** "3 requests from drivers" */
    title: (n: number): string => (n === 1 ? "1 request from a driver" : `${n} requests from drivers`),
    hint: "Leave and shift swaps from the driver app. The driver gets a message when you decide.",
    leave: "Leave",
    swap: "Swap",
    kinds: { Holiday: "Holiday", ATV: "ATV", Unpaid: "Unpaid" } as Record<string, string>,
    /** "Mon 21 Dec – Wed 23 Dec · 3 days" */
    span: (range: string, days: number) => `${range} · ${days === 1 ? "1 day" : `${days} days`}`,
    /** "asked Mon 7 Dec, 09:12" */
    asked: (day: string, time: string) => `asked ${day}, ${time}`,
    /** "36 h holiday left this year" */
    balance: (hours: string, kind: string) => `${hours} h ${kind.toLowerCase()} left this year`,
    cancels: (list: string) => `Approving takes these shifts off the plan: ${list}`,
    noShifts: "No planned shifts in these days.",
    /** "Ahmed Tahiri gives the shift to Sara Bakker" */
    gives: "gives the shift to",
    swapWhen: (day: string, time: string, where: string) => [day, time, where].filter(Boolean).join(" · "),
    approve: "Approve",
    reject: "Reject",
    note: "Note for the driver (optional)",
    notePh: "Why, or what to do instead",
    confirmReject: "Reject",
    cancel: "Cancel",
    /** Toasts */
    leaveApproved: (driver: string, n: number) =>
      n > 0 ? `Leave approved for ${driver} · ${n === 1 ? "1 shift" : `${n} shifts`} taken off the plan` : `Leave approved for ${driver}`,
    leaveRejected: (driver: string) => `Leave rejected for ${driver}`,
    swapApproved: (to: string) => `Swap approved · the shift is now ${to}'s`,
    swapRejected: "Swap rejected",
    gone: "This request was already decided or taken back. Refreshing.",
    busy: "The colleague has another shift that day now.",
    denied: "You don't have the rights to decide this.",
    failed: "Could not save it. Refresh and try again.",
  },
  teamDecisions: {
    /** "Decided by team leaders · 3" */
    title: (n: number) => `Decided by team leaders · ${n}`,
    hint: "Leave and swaps a team leader decided in the driver app, the last 14 days. Reopen one to undo it and decide it yourself.",
    approved: "Approved",
    rejected: "Rejected",
    by: (who: string, when: string) => `${who} · ${when}`,
    reopen: "Reopen",
    reopenAsk: "Reopen? An approval is undone and the request waits for a decision again.",
    confirm: "Reopen",
    cancel: "Cancel",
    reopened: "Reopened. It waits for a decision again.",
    gone: "This was reopened or changed already. Refreshing.",
    busy: "The shift can't go back: the driver has another shift that day, or the shift changed.",
    denied: "You don't have the rights to reopen this.",
    failed: "Could not reopen it. Refresh and try again.",
  },
  confirm: {
    button: "Confirm hours",
    /** "Confirm hours (12)" for the button's label to screen readers */
    buttonCount: (n: number) => `Confirm hours: ${count(n, "shift", "shifts")} to confirm`,
    /** "Confirm hours · Mon 7 Dec" */
    title: (day: string) => `Confirm hours · ${day}`,
    intro: "Check each planned shift. Worked hours go to the Hours page, where they are approved like the rest.",
    day: "Day",
    /** "Mon 7 Dec · 3 to confirm" / "Mon 7 Dec · done" */
    dayOption: (day: string, open: number) => (open > 0 ? `${day} · ${open} to confirm` : `${day} · done`),
    noShifts: "Nobody was planned this day.",
    worked: "Worked",
    noShow: "No-show",
    notYet: "Not yet",
    outcome: (name: string) => `${name}: worked, no-show or not yet`,
    start: "Start",
    end: "End",
    break: "Break",
    minutes: "min",
    /** "8,5 h" (formatted) */
    hours: (h: string) => `${h} h`,
    total: (h: string) => `Total ${h} h`,
    breakHint: "Breaks follow the Working Hours Act: 30 minutes after 5.5 hours, 45 after 10.",
    approved: "Approved on the Hours page. Undo the approval there to change it.",
    /** Under a shift: what the driver clocked in the app. "Driver app: 06:47–15:31 · 30 min break" */
    clocked: (from: string, to: string | null, pause: number | null): string =>
      to ? `Driver app: ${from}–${to}${pause ? ` · ${pause} min break` : ""}` : `Driver app: clocked in ${from}, not out yet`,
    /** Under a shift the database clocked out at the planned end. */
    autoOut: "Not clocked out by the driver: clocked out automatically at the planned end. Worked longer? Change the end.",
    /** The breaks from the driver app: "Breaks 12:05–12:35, 15:00–15:10 · 40 min" */
    breaks: (list: string, minutes: number) => `Breaks ${list} · ${minutes} min`,
    onBreak: (time: string) => `On break since ${time}`,
    noBreak: "No break recorded in the app",
    /** A FedEx shift: the timecard photo the driver sent from the app. "Timecard · sent 17:42" */
    timecard: (time: string) => `Timecard · sent ${time}`,
    /** The timecard button's label to screen readers. */
    timecardOpen: (name: string) => `Open ${name}'s timecard`,
    timecardMissing: "Timecard missing: the driver has not sent it in the app.",
    timecardPending: "Timecard not sent yet (still clocked in).",
    timecardFailed: "Could not open the timecard. Try again.",
    allWorked: "Mark the rest as worked",
    save: (n: number) => (n === 0 ? "Nothing changed" : `Save ${count(n, "shift", "shifts")}`),
    saving: "Saving…",
    saved: (n: number) => `${count(n, "shift", "shifts")} saved. Worked hours are on the Hours page.`,
    notAllowed: 'Confirming hours needs Planning "edit" and Hours "edit".',
    nothing: "Nothing to save.",
    needTimes: "Enter a start and end time for every worked shift.",
    badBreak: "Enter the break in minutes, from 0 to 600.",
    badHours: "Check the times: hours worked must be more than 0 and at most 24.",
    future: "Hours can be confirmed from the day itself on.",
    approvedError: "Some hours were approved in the meantime. Reload the page.",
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
    /** The driver's other shift that day runs at the same time. "Overlaps their shift 07:00–12:00" */
    overlap: (times: string) => `Overlaps their other shift ${times}`,
    otherDepot: "another depot",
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
    depotNotAllowed: "You don't plan this depot.",
    publishNotAllowed: 'Publishing the week needs Planning "edit" for every depot.',
    invalidDay: "Invalid day.",
    unknownDepot: "Unknown depot.",
    unknownDriver: "Unknown driver.",
    unknownVehicle: "Unknown van.",
    routeTooLong: "Routes can be 60 characters together at most.",
    invalidTime: "Enter times as hh:mm, for example 07:30.",
    invalidNeeded: "Enter a number of drivers from 0 to 500.",
    alreadyThere: "This driver is already planned at this depot that day.",
    gone: "This shift no longer exists. Reload the page.",
    settled: "This shift is already confirmed. Change it under Confirm hours.",
    clocked:
      "The driver has already clocked in on this shift, so it can't be removed. Change the hours under Confirm hours, or mark a no-show.",
    save: (m: string) => `Could not save: ${m}`,
  },
};

export default en;
