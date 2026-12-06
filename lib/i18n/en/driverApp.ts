/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: The driver app (/driver). Dutch is in ../nl/driverApp.ts with the same keys. */
const en = {
  appName: "Team Cargo Driver",
  tabs: { label: "Main", today: "Today", shifts: "Shifts", me: "Me" },

  signIn: {
    pageTitle: "Sign in",
    kicker: "DRIVER APP",
    title: "Good morning.\nReady to roll?",
    intro: "Sign in with the phone number you gave Team Cargo. We'll text you a code.",
    phoneLabel: "Phone number",
    phonePlaceholder: "6 1234 5678",
    sendCode: "Send code",
    sending: "Sending…",
    codeLabel: "Enter the 6-digit code",
    /** "Sent to +31 6 1234 5678" */
    sentTo: (phone: string) => `Sent to ${phone}`,
    signIn: "Sign in",
    checking: "Checking…",
    otherNumber: "Use another number",
    resend: "Send a new code",
    /** "New code in 42 s" */
    resendIn: (s: number) => `New code in ${s} s`,
    trouble: "Trouble signing in?",
    callOffice: "Call the office",
    errors: {
      phone: "Enter your mobile number, for example 6 1234 5678.",
      unknown: "This number is not set up for the app. Ask the office to invite you.",
      code: "That code is wrong or has expired. Try again or send a new code.",
      rate: "Too many tries. Wait a minute and try again.",
      notSetUp: "Text codes are not set up yet. Call the office.",
      network: "Could not connect. Check your internet and try again.",
      gone: "Your app access has ended. Call the office if this is a mistake.",
    },
  },

  install: {
    title: "Put the app on your home screen",
    android: "One tap and Team Cargo opens like an app, full screen.",
    install: "Install app",
    ios: "Tap Share, then “Add to Home Screen”. Open the app from there and sign in.",
    iosShare: "Share",
    iosAdd: "Add to Home Screen",
    later: "Not now",
  },

  today: {
    pageTitle: "Today",
    /** "Morning, Ahmed" */
    greeting: (name: string, hour: number) =>
      `${hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening"}${name ? `, ${name}` : ""}`,
    route: "TODAY'S ROUTE",
    noRoute: "No route number yet",
    start: "Start at depot",
    end: "Finish",
    van: "Your van",
    vanLater: "Assigned at the depot",
    depot: "Depot",
    changed: "Changed",
    cancelled: "Cancelled",
    cancelledBody: "This shift was cancelled. No need to come in.",
    offTitle: "No shift today",
    offBody: "Enjoy your day off.",
    /** "Next: Tue 8 Dec · 07:00" */
    next: (when: string) => `Next shift: ${when}`,
    notPublished: "This week's schedule is not published yet. It shows here once the office has made the planning.",
    week: "This week",
    allShifts: "All shifts",
    off: "Off",
    help: "Need help?",
    helpBody: "Message or call the Team Cargo office.",
    whatsapp: "WhatsApp",
    call: "Call",
  },

  shifts: {
    pageTitle: "Shifts",
    prev: "Previous week",
    next: "Next week",
    thisWeek: "This week",
    nextWeek: "Next week",
    /** "Week 50" */
    week: (n: number) => `Week ${n}`,
    hours: "hours planned",
    days: (n: number): string => (n === 1 ? "work day" : "work days"),
    depots: (n: number): string => (n === 1 ? "depot" : "depots"),
    dayOff: "Day off",
    rest: "No shift",
    today: "Today",
    changed: "Changed",
    cancelled: "Cancelled",
    noTime: "Time to follow",
    route: "Route",
    van: "Van",
    notPublished: "This week is not published yet. Your shifts show here once the office has made the planning.",
    nothing: "You are not planned this week.",
  },

  me: {
    pageTitle: "Me",
    driver: "Driver",
    /** "Driver · with Team Cargo since Mar 2024" */
    since: (when: string) => `with Team Cargo since ${when}`,
    help: "Need help?",
    helpBody: "Message or call the Team Cargo office.",
    whatsapp: "WhatsApp",
    call: "Call",
    details: "My details",
    phone: "Phone",
    licence: "Licence",
    works: "Works at",
    detailsNote: "Something wrong? Tell the office and they will change it.",
    settings: "Settings",
    language: "Language",
    signOut: "Sign out",
    signingOut: "Signing out…",
  },

  error: {
    title: "Something went wrong",
    body: "Check your internet connection and try again.",
    retry: "Try again",
  },
};

export default en;
