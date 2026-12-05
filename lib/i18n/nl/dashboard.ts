/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { capFirst, num } from "@/lib/dates";
import { count, plural } from "@/lib/i18n/count";
import type en from "../en/dashboard";
import type { Trend } from "../en/dashboard";

/** "12% hoger" / "4% lager" / "gelijk" */
const trendWord = (t: Trend) => (t.dir === "level" ? "gelijk" : `${t.pct} ${t.dir === "up" ? "hoger" : "lager"}`);
/** "**12% hoger** dan de 90 dagen ervoor" / "ongeveer gelijk aan de 90 dagen ervoor" */
const against = (t: Trend, period: string) => (t.dir === "level" ? `ongeveer gelijk aan ${period}` : `**${trendWord(t)}** dan ${period}`);

/** Dutch: The dashboard. Same keys as ../en/dashboard.ts. */
const nl: typeof en = {
  greeting: (part, name) => {
    const word = part === "morning" ? "Goedemorgen" : part === "afternoon" ? "Goedemiddag" : "Goedenavond";
    return name ? `${word}, ${name}` : word;
  },
  badge: (partner) => `${partner}-pas`,
  unknownOwnership: "Onbekend",
  couldNotLoad: (what, error) => `Kon ${what} niet laden: ${error}`,
  what: {
    bankTransactions: "banktransacties",
    partners: "partners",
    expiringDocuments: "verlopende documenten",
  },

  range: {
    "30d": { label: "Afgelopen 30 dagen", compare: "de 30 dagen ervoor", tab: "30 dagen" },
    "90d": { label: "Afgelopen 90 dagen", compare: "de 90 dagen ervoor", tab: "90 dagen" },
    "12m": { label: "Afgelopen 12 maanden", compare: "de 12 maanden ervoor", tab: "12 maanden" },
  },

  kpi: {
    revenue: "Partneromzet",
    stops: "Afgeleverde stops",
    hours: "Gewerkte uren",
    drivers: "Chauffeurs onderweg",
    starts: "Nieuwe chauffeurs",
    left: (n) => `${num(n)} vertrokken`,
    placements: "Nieuwe plaatsingen",
    cash: "Netto kasstroom",
    noTransactionsSince: (date) => `Geen transacties sinds ${date}`,
    noTransactionsYet: "Nog geen transacties",
    dataUpTo: (date) => `Gegevens tot ${date}`,
    collected: "Geïnde inhoudingen",
  },

  insight: {
    revenueNoCompare: (amount, period) => `De partneromzet kwam uit op **${amount}**; in ${period} is er niets om mee te vergelijken.`,
    revenue: (amount, t, period) => `De partneromzet kwam uit op **${amount}**, ${against(t, period)}.`,
    topPartner: (name, share, heavy) =>
      `**${name}** was goed voor **${share}** van de partneromzet${heavy ? ", dus het bedrijf leunt zwaar op één partner" : ""}.`,
    partnerGrew: (name, diff, t, period) => `**${name}** groeide het hardst: **${diff}** (${trendWord(t)}) ten opzichte van ${period}.`,
    partnerFell: (name, pct, amount) => `De omzet van **${name}** daalde met **${pct}**, naar ${amount}.`,
    perStop: (per, prev, period) =>
      `Elke afgeleverde stop leverde gemiddeld **${per}** op${prev === null ? "" : `, tegen ${prev} in ${period}`}.`,
    topRoute: (route, partner, amount, days) =>
      `Route **${route}**${partner ? ` (${partner})` : ""} leverde het meest op: **${amount}** in ${count(days, "dag", "dagen")}.`,
    workStale: (date, days) =>
      `Partnerwerk is geïmporteerd tot en met **${date}**, dus de laatste ${count(days, "dag ontbreekt", "dagen ontbreken")} in deze cijfers.`,
    hoursWorked: (hours, t, period) => `Chauffeurs werkten **${count(hours, "uur", "uur")}**${t ? `, ${against(t, period)}` : ""}.`,
    busiestDay: (day, hours) =>
      `**${capFirst(day)}** is de drukste dag, met gemiddeld **${count(hours, "uur", "uur")}** gewerkt op een ${day}.`,
    unapproved: (share, hours) => `**${share}** van de gewerkte uren (${count(hours, "uur", "uur")}) is nog niet goedgekeurd.`,
    perDriver: (drivers, hours) =>
      `**${count(drivers, "chauffeur", "chauffeurs")}** ${plural(drivers, "werkte", "werkten")}, gemiddeld **${count(hours, "uur", "uur")}** per persoon.`,
    noFlow: "In deze periode zijn geen chauffeurs begonnen of vertrokken.",
    flow: (started, left, net) =>
      `**${count(started, "chauffeur", "chauffeurs")}** begonnen en **${num(left)}** vertrokken: netto **${net}**.`,
    placements: (n, prev, period) =>
      `**${count(n, "nieuwe plaatsing", "nieuwe plaatsingen")}** ${plural(n, "is", "zijn")} gestart, tegen ${num(prev)} in ${period}.`,
    available: (n) => `**${count(n, "chauffeur is", "chauffeurs zijn")}** beschikbaar en ${plural(n, "kan", "kunnen")} worden geplaatst.`,
    docsExpired: (n) => `**${count(n, "document", "documenten")}** van chauffeurs in dienst ${plural(n, "is", "zijn")} verlopen.`,
    docsMissing: (n) => `**${count(n, "verplicht document ontbreekt", "verplichte documenten ontbreken")}** nog.`,
    apkExpired: (n) => `**${count(n, "actief voertuig heeft", "actieve voertuigen hebben")}** een verlopen APK.`,
    apkSoon: (n) => `**${count(n, "APK verloopt", "APK’s verlopen")}** binnen 30 dagen.`,
    idleVehicles: (n) => `**${count(n, "actief voertuig heeft", "actieve voertuigen hebben")}** vandaag geen chauffeur of route.`,
    openCharges: (amount, drivers) =>
      `**${amount}** aan inhoudingen staat nog open, verdeeld over **${count(drivers, "chauffeur", "chauffeurs")}**.`,
    charges: (recorded, collected) =>
      `Er is **${recorded}** aan nieuwe kosten geboekt en **${collected}** ingehouden via de salarisadministratie.`,
    topKind: (kind, share) => `**${share}** van de nieuwe kosten is van het type **${kind}**.`,
    bankNet: (moneyIn, moneyOut, net) => `Er kwam **${moneyIn}** binnen en er ging **${moneyOut}** uit: netto **${net}**.`,
    bankStale: (date, days) =>
      `Banktransacties lopen tot **${date}**, ${count(days, "dag", "dagen")} geleden. Importeer nieuwere afschriften om de actuele kasstroom te zien.`,
  },

  view: {
    period: "Periode",
    compared: (span, period) => `${span} · vergeleken met ${period}`,
    open: "Openen",
    nothingTitle: "Nog niets te zien",
    nothingBody:
      "Je dashboard vult zich met de onderdelen waar je toegang toe hebt. Iemand met volledige toegang kan je toegang geven via Instellingen → Team.",

    nothingToCompare: "niets om te vergelijken",
    level: "Gelijk",
    periodBeforeTitle: (value) => `Periode ervoor: ${value}`,
    srUp: "omhoog ",
    srDown: "omlaag ",
    tone: { up: "Omhoog", down: "Omlaag", warn: "Vraagt aandacht", crit: "Dringend", info: "Opmerking" },

    insights: "Inzichten",
    insightsNote: "Berekend uit je gegevens voor deze periode",
    insightsEmptyTitle: "Niets opvallends",
    insightsEmptyBody: "Inzichten verschijnen hier zodra er gegevens zijn voor deze periode.",
    showFewer: "Minder tonen",
    showMore: (n) => `Nog ${num(n)} tonen`,

    partnerRevenue: "Partneromzet",
    stopsDelivered: "Afgeleverde stops",
    deliveredStops: "Afgeleverde stops",
    versus: (value, period) => `tegen ${value} in ${period}`,
    measure: "Meetwaarde",
    revenue: "Omzet",
    stops: "Stops",
    periodBefore: "Periode ervoor",

    byPartner: "Omzet per partner",
    shareOf: (amount) => `Aandeel in ${amount}`,
    noPartnerWork: "Geen partnerwerk in deze periode",
    ofRevenue: (pct) => `${pct} van de omzet`,
    stopsCount: (n) => count(n, "stop", "stops"),

    topRoutes: "Toproutes",
    topRoutesNote: "Op omzet in deze periode",
    noRoutes: "Geen routes in deze periode",
    daysCount: (n) => count(n, "dag", "dagen"),

    hoursWorked: "Gewerkte uren",
    byDrivers: (n) => `door ${count(n, "chauffeur", "chauffeurs")}`,

    busiestDays: "Drukste dagen",
    busiestDaysNote: "Gemiddeld gewerkte uren per weekdag",
    approved: "Goedgekeurd",
    hoursPerDriver: "Uren per chauffeur",

    driversToday: "Chauffeurs vandaag",
    inEmployment: (n) => `${num(n)} in dienst`,
    inEmploymentCenter: "in dienst",
    licencesHeld: "Rijbewijzen",

    docHealth: "Documentstatus",
    documents: "Documenten",
    valid: "Geldig",
    expiringIn30: "Verloopt binnen 30 dagen",
    expired: "Verlopen",
    missing: "Ontbreekt",

    flow: "Instroom en uitstroom",
    flowNote: "Begonnen en vertrokken, per periode",
    started: "Begonnen",
    left: "Vertrokken",
    net: "Netto",
    netChange: "Netto verandering",

    deductions: "Inhoudingen",
    deductionsNote: "Kosten voor chauffeurs en wat de salarisadministratie inhield",
    newCharges: "Nieuwe kosten",
    collected: "Ingehouden",
    noNewCharges: "Geen nieuwe kosten in deze periode.",
    stillOpen: (amount, drivers) => `**${amount}** staat nog open bij ${count(drivers, "chauffeur", "chauffeurs")}`,

    fleet: "Wagenpark",
    activeVehicles: (n) => count(n, "actief voertuig", "actieve voertuigen"),
    byType: "Per type",
    assignedToday: "Vandaag toegewezen",
    nOfM: (n, m) => `${num(n)} van ${num(m)}`,
    apk: "APK",
    apkExpired: (n) => `${num(n)} verlopen`,
    apkDue: (n) => `${num(n)} binnen 30 dagen`,

    cashFlow: "Kasstroom",
    bankUpTo: (date) => `Banktransacties tot ${date}`,
    bankTransactions: "Banktransacties",
    moneyIn: "Geld in",
    moneyOut: "Geld uit",
    noBankTitle: "Geen banktransacties in deze periode",
    noBankLatest: (date) => `De laatste import loopt tot ${date}. Kies 12 maanden of importeer nieuwere afschriften.`,
    noBankNever: "Importeer een bankafschrift om de kasstroom te zien.",
  },

  charts: {
    hour: "u",
    soFar: " · tot nu toe",
    periodBefore: "Periode ervoor",
    period: "Periode",
    thisPeriod: "Deze periode",
    net: "Netto",
    upAndDown: (up, down) => `${up} en ${down.toLowerCase()}`,
    weekdayTitle: (day, avg, total) => `${capFirst(day)}: gemiddeld ${avg} uur, ${total} in totaal`,
    weekdayCaption: "Gemiddelde uren per weekdag",
    weekday: "Weekdag",
    averageHours: "Gemiddelde uren",
    hoursInAll: "Uren in totaal",
  },

  expiring: {
    title: "Verlopende documenten",
    critical: (n) => `${num(n)} kritiek`,
    dueSoon: (n) => `${num(n)} binnenkort`,
    all: (n) => `Alle ${num(n)}`,
    criticalReminded: "Kritieke herinnerd",
    remindCritical: "Kritieke herinneren",
    timeline: "Tijdlijn van verloopdata, komende 30 dagen",
    today: "Vandaag",
    daysShort: (n) => `${n}d`,
    markerLabel: (name, doc, days) => `${name}, ${doc}, verloopt over ${count(days, "dag", "dagen")}`,
    markerTitle: (name, doc, days) => `${name} · ${doc} · ${count(days, "dag", "dagen")}`,
    toneCritical: "Kritiek",
    toneDueSoon: "Binnenkort",
    emptyTitle: "Niets verloopt binnenkort",
    emptyBody: (n) => `Er verlopen geen documenten in de komende ${count(n, "dag", "dagen")}.`,
    expiresOn: (weekday, date) => `Verloopt ${weekday} ${date}`,
    daysLeft: (label, days) => `${label}: nog ${count(days, "dag", "dagen")}`,
    daysWord: (n) => plural(n, "dag", "dagen"),
    sent: "Verstuurd",
    remindAria: (name, doc) => `Herinner ${name} aan ${doc}`,
    remind: "Herinneren",
  },

  actions: {
    invalid: "Ongeldige documenten.",
    remindFailed: "Kon de herinnering niet versturen. Probeer het opnieuw.",
    notFound: "Document niet gevonden.",
  },
};

export default nl;
