/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { num } from "@/lib/dates";
import { count, plural } from "@/lib/i18n/count";

/** A change against the previous period: "up 12%", "down 4%" or level. */
export type Trend = { dir: "up" | "down" | "level"; pct: string };
export type DayPart = "morning" | "afternoon" | "evening";

/** "up 12%" / "down 4%" / "level" */
const trendWord = (t: Trend) => (t.dir === "level" ? "level" : `${t.dir} ${t.pct}`);
/** "**up 12%** on the 90 days before" / "about the same as the 90 days before" */
const against = (t: Trend, period: string) => (t.dir === "level" ? `about the same as ${period}` : `**${trendWord(t)}** on ${period}`);

// Charge kinds are stored values; English sentences use their plural.
const KIND_PLURAL: Record<string, string> = {
  "Traffic fine": "Traffic fines",
  Damage: "Damage charges",
  Equipment: "Equipment charges",
  Uniform: "Uniform charges",
  Other: "Other charges",
};

/** English: The dashboard. Dutch is in ../nl/dashboard.ts with the same keys. */
const en = {
  greeting: (part: DayPart, name: string | null) => {
    const word = part === "morning" ? "Good morning" : part === "afternoon" ? "Good afternoon" : "Good evening";
    return name ? `${word}, ${name}` : word;
  },
  /** A badge carries its partner: "FedEx badge". */
  badge: (partner: string) => `${partner} badge`,
  unknownOwnership: "Unknown",
  couldNotLoad: (what: string, error: string) => `Could not load ${what}: ${error}`,
  what: {
    bankTransactions: "bank transactions",
    partners: "partners",
    expiringDocuments: "expiring documents",
  },

  range: {
    "30d": { label: "Last 30 days", compare: "the 30 days before", tab: "30 days" },
    "90d": { label: "Last 90 days", compare: "the 90 days before", tab: "90 days" },
    "12m": { label: "Last 12 months", compare: "the 12 months before", tab: "12 months" },
  },

  kpi: {
    revenue: "Partner revenue",
    stops: "Stops delivered",
    hours: "Hours worked",
    drivers: "Drivers on the road",
    starts: "New drivers",
    left: (n: number) => `${num(n)} left`,
    placements: "New placements",
    cash: "Net cash flow",
    noTransactionsSince: (date: string) => `No transactions since ${date}`,
    noTransactionsYet: "No transactions yet",
    dataUpTo: (date: string) => `Data up to ${date}`,
    collected: "Deductions collected",
  },

  // Insights: plain sentences; parts in **double stars** are shown in bold.
  insight: {
    revenueNoCompare: (amount: string, period: string) =>
      `Partner revenue came to **${amount}**; there is nothing to compare with in ${period}.`,
    revenue: (amount: string, t: Trend, period: string) => `Partner revenue came to **${amount}**, ${against(t, period)}.`,
    topPartner: (name: string, share: string, heavy: boolean) =>
      `**${name}** brought in **${share}** of partner revenue${heavy ? ", so the business leans heavily on one partner" : ""}.`,
    partnerGrew: (name: string, diff: string, t: Trend, period: string) =>
      `**${name}** grew the most: **${diff}** (${trendWord(t)}) on ${period}.`,
    partnerFell: (name: string, pct: string, amount: string) => `Revenue from **${name}** fell **${pct}**, to ${amount}.`,
    perStop: (per: string, prev: string | null, period: string) =>
      `Each delivered stop earned **${per}** on average${prev === null ? "" : `, against ${prev} in ${period}`}.`,
    topRoute: (route: string, partner: string | null, amount: string, days: number) =>
      `Route **${route}**${partner ? ` (${partner})` : ""} earned the most: **${amount}** over ${count(days, "day", "days")}.`,
    workStale: (date: string, days: number) =>
      `Partner work is imported up to **${date}**, so the last ${count(days, "day is", "days are")} missing from these figures.`,
    hoursWorked: (hours: number, t: Trend | null, period: string) =>
      `Drivers worked **${count(hours, "hour", "hours")}**${t ? `, ${against(t, period)}` : ""}.`,
    /** `day` is the full weekday name ("Friday" / "vrijdag"). */
    busiestDay: (day: string, hours: number) =>
      `**${day}** is the busiest day, with **${count(hours, "hour", "hours")}** worked on an average ${day}.`,
    unapproved: (share: string, hours: number) =>
      `**${share}** of the hours worked (${count(hours, "hour", "hours")}) are not approved yet.`,
    perDriver: (drivers: number, hours: number) =>
      `**${count(drivers, "driver", "drivers")}** worked, **${count(hours, "hour", "hours")}** each on average.`,
    noFlow: "No drivers started or left in this period.",
    flow: (started: number, left: number, net: string) =>
      `**${count(started, "driver", "drivers")}** started and **${num(left)}** left: net **${net}**.`,
    placements: (n: number, prev: number, period: string) =>
      `**${count(n, "new placement", "new placements")}** started, against ${num(prev)} in ${period}.`,
    available: (n: number) => `**${count(n, "driver is", "drivers are")}** available and could be placed.`,
    docsExpired: (n: number) => `**${count(n, "document has", "documents have")}** expired for drivers in employment.`,
    docsMissing: (n: number) => `**${count(n, "required document is", "required documents are")}** still missing.`,
    apkExpired: (n: number) => `**${count(n, "active vehicle has", "active vehicles have")}** an expired APK.`,
    apkSoon: (n: number) => `**${count(n, "APK expires", "APKs expire")}** within 30 days.`,
    idleVehicles: (n: number) => `**${count(n, "active vehicle has", "active vehicles have")}** no driver or route assigned today.`,
    openCharges: (amount: string, drivers: number) =>
      `**${amount}** in deductions is still open, across **${count(drivers, "driver", "drivers")}**.`,
    charges: (recorded: string, collected: string) =>
      `**${recorded}** in new charges was recorded and **${collected}** was collected through payroll.`,
    /** `kind` is the stored charge kind ("Traffic fine"). */
    topKind: (kind: string, share: string) => `**${KIND_PLURAL[kind] ?? kind}** make up **${share}** of new charges.`,
    bankNet: (moneyIn: string, moneyOut: string, net: string) => `**${moneyIn}** came in and **${moneyOut}** went out: net **${net}**.`,
    bankStale: (date: string, days: number) =>
      `Bank transactions run up to **${date}**, ${count(days, "day", "days")} ago. Import newer statements to see current cash flow.`,
  },

  view: {
    period: "Period",
    compared: (span: string, period: string) => `${span} · compared with ${period}`,
    open: "Open",
    nothingTitle: "Nothing to show yet",
    nothingBody: "Your dashboard fills with the areas you have access to. Someone with full access can give you access in Settings → Team.",

    nothingToCompare: "nothing to compare",
    level: "Level",
    periodBeforeTitle: (value: string) => `Period before: ${value}`,
    srUp: "up ",
    srDown: "down ",
    tone: { up: "Up", down: "Down", warn: "Needs attention", crit: "Urgent", info: "Note" },

    insights: "Insights",
    insightsNote: "Worked out from your data for this period",
    insightsEmptyTitle: "Nothing stands out",
    insightsEmptyBody: "Insights appear here once there is data for this period.",
    showFewer: "Show fewer",
    showMore: (n: number) => `Show ${num(n)} more`,

    partnerRevenue: "Partner revenue",
    stopsDelivered: "Stops delivered",
    deliveredStops: "Delivered stops",
    versus: (value: string, period: string) => `vs ${value} in ${period}`,
    measure: "Measure",
    revenue: "Revenue",
    stops: "Stops",
    periodBefore: "Period before",

    byPartner: "Revenue by partner",
    shareOf: (amount: string) => `Share of ${amount}`,
    noPartnerWork: "No partner work in this period",
    ofRevenue: (pct: string) => `${pct} of revenue`,
    stopsCount: (n: number) => count(n, "stop", "stops"),

    topRoutes: "Top routes",
    topRoutesNote: "By revenue in this period",
    noRoutes: "No routes in this period",
    daysCount: (n: number) => count(n, "day", "days"),

    hoursWorked: "Hours worked",
    byDrivers: (n: number) => `by ${count(n, "driver", "drivers")}`,

    busiestDays: "Busiest days",
    busiestDaysNote: "Average hours worked per weekday",
    approved: "Approved",
    hoursPerDriver: "Hours per driver",

    driversToday: "Drivers today",
    inEmployment: (n: number) => `${num(n)} in employment`,
    inEmploymentCenter: "in employment",
    licencesHeld: "Licences held",

    docHealth: "Document health",
    documents: "Documents",
    valid: "Valid",
    expiringIn30: "Expiring in 30 days",
    expired: "Expired",
    missing: "Missing",

    flow: "Drivers coming and going",
    flowNote: "Started and left, per period",
    started: "Started",
    left: "Left",
    net: "Net",
    netChange: "Net change",

    deductions: "Deductions",
    deductionsNote: "Charges to drivers and what payroll collected",
    newCharges: "New charges",
    collected: "Collected",
    noNewCharges: "No new charges in this period.",
    /** Parts in **double stars** are bold. */
    stillOpen: (amount: string, drivers: number) => `**${amount}** still open across ${count(drivers, "driver", "drivers")}`,

    fleet: "Fleet",
    activeVehicles: (n: number) => count(n, "active vehicle", "active vehicles"),
    byType: "By type",
    assignedToday: "Assigned today",
    nOfM: (n: number, m: number) => `${num(n)} of ${num(m)}`,
    apk: "APK",
    apkExpired: (n: number) => `${num(n)} expired`,
    apkDue: (n: number) => `${num(n)} due within 30 days`,

    cashFlow: "Cash flow",
    bankUpTo: (date: string) => `Bank transactions up to ${date}`,
    bankTransactions: "Bank transactions",
    moneyIn: "Money in",
    moneyOut: "Money out",
    noBankTitle: "No bank transactions in this period",
    noBankLatest: (date: string) => `The latest import runs to ${date}. Pick 12 months, or import newer statements.`,
    noBankNever: "Import a bank statement to see cash flow.",
  },

  charts: {
    /** Hour suffix after a number: "1.204 h". */
    hour: "h",
    soFar: " · so far",
    periodBefore: "Period before",
    period: "Period",
    thisPeriod: "This period",
    net: "Net",
    /** Screen-reader caption: "Money in and money out". */
    upAndDown: (up: string, down: string) => `${up} and ${down.toLowerCase()}`,
    /** `day` is the full weekday name. */
    weekdayTitle: (day: string, avg: string, total: string) => `${day}: ${avg} hours on average, ${total} in all`,
    weekdayCaption: "Average hours per weekday",
    weekday: "Weekday",
    averageHours: "Average hours",
    hoursInAll: "Hours in all",
  },

  expiring: {
    title: "Expiring documents",
    critical: (n: number) => `${num(n)} critical`,
    dueSoon: (n: number) => `${num(n)} due soon`,
    all: (n: number) => `All ${num(n)}`,
    criticalReminded: "Critical reminded",
    remindCritical: "Remind critical",
    timeline: "Expiry timeline, next 30 days",
    today: "Today",
    /** Timeline tick: "7d". */
    daysShort: (n: number) => `${n}d`,
    markerLabel: (name: string, doc: string, days: number) => `${name}, ${doc}, expires in ${count(days, "day", "days")}`,
    markerTitle: (name: string, doc: string, days: number) => `${name} · ${doc} · ${count(days, "day", "days")}`,
    toneCritical: "Critical",
    toneDueSoon: "Due soon",
    emptyTitle: "Nothing expires soon",
    emptyBody: (n: number) => `No documents expire in the next ${count(n, "day", "days")}.`,
    /** "Expires Thu 10 Dec" */
    expiresOn: (weekday: string, date: string) => `Expires ${weekday} ${date}`,
    daysLeft: (label: string, days: number) => `${label}: ${count(days, "day", "days")} left`,
    /** The word after the big number in the chip. */
    daysWord: (n: number) => plural(n, "day", "days"),
    sent: "Sent",
    remindAria: (name: string, doc: string) => `Remind ${name} about their ${doc.toLowerCase()}`,
    remind: "Remind",
  },

  actions: {
    invalid: "Invalid documents.",
    remindFailed: "Could not send the reminder. Try again.",
    notFound: "Document not found.",
  },
};

export default en;
