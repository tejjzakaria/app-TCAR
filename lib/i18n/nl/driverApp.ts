/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/driverApp";

/** Dutch: The driver app (/driver). Same keys as ../en/driverApp.ts. */
const nl: typeof en = {
  appName: "Team Cargo Chauffeur",
  tabs: { label: "Hoofdmenu", today: "Vandaag", shifts: "Diensten", me: "Ik" },

  signIn: {
    pageTitle: "Inloggen",
    kicker: "CHAUFFEURSAPP",
    title: "Welkom.\nKlaar om te rijden?",
    intro: "Log in met het e-mailadres en wachtwoord dat je van kantoor hebt gekregen.",
    emailLabel: "E-mail",
    emailPlaceholder: "naam@voorbeeld.nl",
    passwordLabel: "Wachtwoord",
    show: "Tonen",
    hide: "Verbergen",
    signIn: "Inloggen",
    checking: "Controleren…",
    trouble: "Lukt inloggen niet?",
    callOffice: "Bel kantoor",
    errors: {
      missing: "Vul je e-mailadres en wachtwoord in.",
      wrong: "E-mailadres of wachtwoord klopt niet. Controleer ze, of vraag kantoor om een nieuw wachtwoord.",
      rate: "Te veel pogingen. Wacht een minuut en probeer het opnieuw.",
      network: "Geen verbinding. Controleer je internet en probeer het opnieuw.",
      gone: "Je toegang tot de app is beëindigd. Bel kantoor als dit niet klopt.",
    },
  },


  install: {
    title: "Zet de app op je beginscherm",
    android: "Eén tik en Team Cargo opent als een app, schermvullend.",
    install: "App installeren",
    ios: "Tik op Deel en dan op “Zet op beginscherm”. Open de app daarna vanaf je beginscherm en log in.",
    iosShare: "Deel",
    iosAdd: "Zet op beginscherm",
    later: "Niet nu",
  },

  today: {
    pageTitle: "Vandaag",
    greeting: (name, hour) => `${hour < 12 ? "Goedemorgen" : hour < 18 ? "Goedemiddag" : "Goedenavond"}${name ? `, ${name}` : ""}`,
    route: "ROUTE VAN VANDAAG",
    noRoute: "Nog geen routenummer",
    start: "Start op depot",
    end: "Einde",
    van: "Jouw bus",
    vanLater: "Krijg je op het depot",
    depot: "Depot",
    changed: "Gewijzigd",
    cancelled: "Vervallen",
    cancelledBody: "Deze dienst is vervallen. Je hoeft niet te komen.",
    offTitle: "Vandaag geen dienst",
    offBody: "Geniet van je vrije dag.",
    next: (when) => `Volgende dienst: ${when}`,
    notPublished: "Het rooster van deze week is nog niet gepubliceerd. Het staat hier zodra kantoor de planning heeft gemaakt.",
    week: "Deze week",
    allShifts: "Alle diensten",
    off: "Vrij",
    help: "Hulp nodig?",
    helpBody: "Stuur een bericht of bel het kantoor van Team Cargo.",
    whatsapp: "WhatsApp",
    call: "Bellen",
  },

  shifts: {
    pageTitle: "Diensten",
    prev: "Vorige week",
    next: "Volgende week",
    thisWeek: "Deze week",
    nextWeek: "Volgende week",
    week: (n) => `Week ${n}`,
    hours: "uur gepland",
    days: (n) => (n === 1 ? "werkdag" : "werkdagen"),
    depots: (n) => (n === 1 ? "depot" : "depots"),
    dayOff: "Vrije dag",
    rest: "Geen dienst",
    today: "Vandaag",
    changed: "Gewijzigd",
    cancelled: "Vervallen",
    noTime: "Tijd volgt",
    route: "Route",
    van: "Bus",
    notPublished: "Deze week is nog niet gepubliceerd. Je diensten staan hier zodra kantoor de planning heeft gemaakt.",
    nothing: "Je bent deze week niet ingepland.",
  },

  me: {
    pageTitle: "Ik",
    driver: "Chauffeur",
    since: (when) => `bij Team Cargo sinds ${when}`,
    help: "Hulp nodig?",
    helpBody: "Stuur een bericht of bel het kantoor van Team Cargo.",
    whatsapp: "WhatsApp",
    call: "Bellen",
    details: "Mijn gegevens",
    phone: "Telefoon",
    licence: "Rijbewijs",
    works: "Werkt bij",
    detailsNote: "Klopt er iets niet? Laat het kantoor weten, dan passen zij het aan.",
    settings: "Instellingen",
    language: "Taal",
    signOut: "Uitloggen",
    signingOut: "Uitloggen…",
  },

  error: {
    title: "Er ging iets mis",
    body: "Controleer je internetverbinding en probeer het opnieuw.",
    retry: "Opnieuw proberen",
  },
};

export default nl;
