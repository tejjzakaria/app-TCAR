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
    title: "Welcome.\nReady to roll?",
    intro: "Sign in with the email and password you got from the office.",
    emailLabel: "Email",
    emailPlaceholder: "name@example.com",
    passwordLabel: "Password",
    show: "Show",
    hide: "Hide",
    signIn: "Sign in",
    checking: "Checking…",
    trouble: "Trouble signing in?",
    callOffice: "Call the office",
    errors: {
      missing: "Enter your email and password.",
      wrong: "Wrong email or password. Check them, or ask the office for a new password.",
      rate: "Too many tries. Wait a minute and try again.",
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
    beforeTitle: "Before you clock in",
    beforeBody: "Clock in unlocks once your van check is done.",
    stepScan: "Scan your van",
    stepScanSub: "Number plate or QR code",
    stepPhotos: "Take 6 vehicle photos",
    stepPhotosSub: "All sides, interior, dashboard",
    stepClock: "Clock in",
    stepClockSub: "Starts your shift timer",
    /** "V-482-TK scanned" */
    scanned: (plate: string) => `${plate} scanned`,
    /** "4 of 6 taken" */
    photosTaken: (n: number) => `${n} of 6 taken`,
    startCheck: "Start van check",
    continueCheck: "Continue van check",
    goClockIn: "Go to clock in",
    onShift: "ON SHIFT",
    timeOnShift: "Time on shift",
    /** "Clocked in at 06:47" */
    clockedInAt: (time: string) => `Clocked in at ${time}`,
    plannedFinish: "Planned finish",
    clockOut: "Clock out",
    doneTitle: "Shift done",
    /** "06:47 – 15:31 · 30 min break" */
    doneBody: (from: string, to: string, pause: number) => `${from} – ${to}${pause ? ` · ${pause} min break` : ""}`,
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

  check: {
    pageTitle: "Van check",
    title: "Van check",
    back: "Back",
    /** "1 / 3" */
    step: (n: number) => `${n} / 3`,
    noShift: "You have no shift today, so there is no van to check.",
    backToToday: "Back to today",

    scanTitle: "Scan your van",
    scanBody: "Point your camera at the number plate, or at the QR sticker inside the driver's door.",
    modePlate: "Number plate",
    modeQr: "QR code",
    camera: "Camera view",
    hintPlate: "Hold steady so the whole plate fits the frame",
    hintQr: "Centre the QR sticker in the frame",
    scan: "Scan",
    reading: "Reading the plate…",
    typeInstead: "Type the plate instead",
    cameraInstead: "Use the camera instead",
    plateLabel: "Number plate",
    platePlaceholder: "e.g. V-482-TK",
    confirmPlate: "Confirm plate",
    checking: "Checking…",
    noCamera: "The camera is not available. Allow camera access in your browser settings, or type the plate.",
    /** "V-482-TK · matched" */
    matched: (plate: string) => `${plate} · matched`,
    /** "This is your assigned van for AMS-14" */
    matchedBody: (route: string | null) => (route ? `This is your assigned van for ${route}` : "This is your assigned van"),
    noPlannedBody: "No van was planned for you. The office sees which one you took.",
    /** "Not the planned van (V-123-AB)" */
    otherVan: (plate: string) => `${plate} · not the planned van`,
    otherVanBody: (planned: string) => `You were planned on ${planned}. You can go on; the office sees the change.`,
    offRoad: "This van is marked off the road. Check with the office before you drive it.",
    continuePhotos: "Continue to photos",
    scanAgain: "Scan again",

    photosTitle: "Vehicle photos",
    photosBody: "All four sides, the interior and the dashboard with the mileage.",
    taken: "taken",
    kinds: {
      front: "Front",
      back: "Back",
      left: "Left side",
      right: "Right side",
      interior: "Interior",
      dashboard: "Dashboard",
    } as Record<string, string>,
    tapToTake: "Tap to take photo",
    showMileage: "Show the mileage",
    /** "Taken 06:44 · tap to retake" */
    takenAt: (time: string) => `Taken ${time} · tap to retake`,
    takenBefore: "Taken · tap to retake",
    uploading: "Uploading…",
    /** "Take front photo" */
    takeNext: (kind: string) => `Take ${kind.toLowerCase()} photo`,
    damage: "I spotted new damage",
    damagePlaceholder: "Where is the damage? e.g. scratch on the rear right door",
    damageHint: "Your photos and note go to the office before you leave.",
    continueClock: "Continue to clock in",

    readyTitle: "All set. Clock in.",
    readyBody: "Your van check is complete.",
    /** "Van V-482-TK scanned" */
    sumVan: (plate: string) => `Van ${plate} scanned`,
    sumVanMatched: (route: string | null) => (route ? `Matched to route ${route}` : "Matched to your shift"),
    sumVanOther: "Not the planned van · the office is told",
    sumPhotos: "6 vehicle photos taken",
    sumPhotosSub: "Sent to the office",
    sumDamage: "New damage reported",
    sumNoDamage: "No new damage",
    timeNow: "Time now",
    slideClockIn: "Slide to clock in",
    clockingIn: "Clocking in…",
    /** "Your shift starts at 07:00" */
    startsAt: (time: string) => `Your shift starts at ${time}`,

    clockedTitle: "You're clocked in",
    /** "Clocked in at 06:47. Have a safe shift, Ahmed." */
    clockedBody: (time: string, name: string) => `Clocked in at ${time}. Have a safe shift${name ? `, ${name}` : ""}.`,
    timeOnShift: "Time on shift",
    route: "Route",
    van: "Van",
    plannedFinish: "Planned finish",
    slideClockOut: "Slide to clock out",
    clockingOut: "Clocking out…",
    change: "Change",
    done: "Done",
    breakTitle: "How long was your break?",
    breakBody: "All breaks today together. The office checks your hours.",
    minutes: "min",
    otherMinutes: "Other",
    cancel: "Cancel",
    doneTitle: "Shift done",
    /** "You worked 7:44 hours today. Thanks, Ahmed!" */
    doneBody: (hours: string, name: string) => `You worked ${hours} hours today. Thanks${name ? `, ${name}` : ""}!`,
    clockedIn: "Clocked in",
    clockedOut: "Clocked out",
    breakLabel: "Break",

    errors: {
      unknownVan: (plate: string) => `We don't know van ${plate}. Check the plate, or call the office.`,
      notPlate: "That is not a number plate. Check it and try again.",
      noPlate: "Couldn't read a plate. Get a bit closer and try again, or type it.",
      busy: "Plate reading is busy. Try again, or type the plate.",
      setup: "Plate reading is not set up. Type the plate instead.",
      notQr: "That QR code is not a Team Cargo van sticker.",
      upload: "The photo did not upload. Check your internet and tap to try again.",
      photos: "Take all six photos first.",
      describe: "Describe the damage first.",
      settled: "The office has already settled this shift.",
      notYours: "This shift is no longer yours today. Go back to Today.",
      clocked: "You are already clocked in.",
      breakTooLong: "The break is longer than your shift.",
      breakInvalid: "Enter the break in minutes.",
      network: "Could not connect. Check your internet and try again.",
      unknown: "Something went wrong. Try again.",
    },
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
