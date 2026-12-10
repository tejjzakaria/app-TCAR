/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: The driver app (/driver). Dutch is in ../nl/driverApp.ts with the same keys. */
const en = {
  appName: "Team Cargo Driver",
  /** Monday first, as the office settings count them (1 = Monday). */
  weekdays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  tabs: {
    label: "Main",
    today: "Today",
    shifts: "Shifts",
    hours: "Hours",
    docs: "Documents",
    me: "Me",
    fines: "Fines",
    profile: "Your profile",
  },

  signIn: {
    pageTitle: "Sign in",
    kicker: "DRIVER APP",
    title: "Welcome.\nReady to roll?",
    intro: "Sign in with the email and password you got from the office.",
    emailLabel: "Email",
    emailPlaceholder: "name@teamcargo.nl",
    passwordLabel: "Password",
    passwordPlaceholder: "••••••••",
    show: "Show password",
    hide: "Hide password",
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
      otherDevice: "You signed in on another phone, so you were signed out here. The app works on one phone at a time.",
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

  push: {
    cardTitle: "Get a message when your shifts change",
    cardBody: "Reminders before each shift, your new schedule, and news about documents and pay.",
    turnOn: "Turn on notifications",
    turningOn: "Turning on…",
    later: "Not now",
    label: "Notifications",
    hintOn: "On for this phone",
    hintOff: "Shifts, schedule, documents and pay",
    hintDenied: "Blocked on this phone. Allow notifications for Team Cargo in your phone's settings.",
    hintIos: "Add the app to your Home Screen first, open it from there, then turn this on.",
    hintUnsupported: "This browser can't show notifications. Try Chrome or Safari.",
    failed: "Could not turn them on. Check your connection and try again.",
    failedOff: "Could not turn them off. Try again.",
  },

  today: {
    pageTitle: "Today",
    /** "Morning, Ahmed" */
    greeting: (name: string, hour: number) => `${hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening"}${name ? `, ${name}` : ""}`,
    route: "TODAY'S ROUTE",
    noRoute: "No route number yet",
    start: "Start at depot",
    end: "Finish",
    van: "Your van",
    vanLater: "Assigned at the depot",
    depot: "Depot",
    changed: "Changed",
    offTitle: "No shift today",
    offBody: "Enjoy your day off.",
    /** "Next: Tue 8 Dec · 07:00" */
    next: (when: string) => `Next shift: ${when}`,
    notPublished: "This week's schedule is not published yet. It shows here once the office has made the planning.",
    week: "This week",
    allShifts: "All shifts",
    off: "Off",
    help: "Need help?",
    helpBody: (office: string) => `Message or call the ${office} office.`,
    whatsapp: "WhatsApp",
    call: "Call",
    /** Why a van check step is asked today (Settings → Van check), by reason. */
    why: {
      every_shift: "Asked on every shift",
      first: "Your first time",
      asked: "The office asked for it",
      van_changed: "Another van than last time",
      schedule: "Your regular van check",
      no_van: "No van was planned for you",
      switched: "You switched to this van",
    } as Record<string, string>,
    stepsTitle: "Your steps today",
    stepsBody: "Do the green step. The next one opens by itself.",
    stepsAllDone: "All steps done.",
    /** With more than one shift today. "Steps for route B" */
    stepsFor: (route: string) => `Steps for ${route}`,
    /** Kicker on a route card with more than one shift today. "ROUTE 1 OF 2" */
    routeOf: (n: number, of: number) => `ROUTE ${n} OF ${of}`,
    laterTitle: "Later today",
    laterBody: "Start it when you are ready for this route.",
    startThis: "Start this shift",
    /** Another shift is still clocked in. "Clock out of route A first, then start this one." */
    waitOther: (route: string) => `Clock out of ${route} first, then start this one.`,
    /** "2 / 6" */
    stepsDone: (n: number, of: number) => `${n} / ${of}`,
    badgeNow: "NOW",
    badgeRunning: "BUSY",
    badgeOptional: "OPTIONAL",
    stepQr: "Scan your van",
    stepQrSub: "The QR sticker on the windshield",
    goQr: "Scan the QR code",
    /** "V-482-TK scanned" */
    scanned: (plate: string) => `${plate} scanned`,
    stepPhotos: (n: number) => (n === 1 ? "Take 1 photo of the van" : `Take ${n} photos of the van`),
    goPhotos: "Take the photos",
    /** "4 of 6 taken" */
    photosTaken: (n: number, of: number) => `${n} of ${of} taken`,
    stepDamage: "Any new damage?",
    stepDamageSub: "Tell the office about new damage",
    goDamage: "Answer the question",
    noDamage: "No new damage",
    damageReported: "Damage reported",
    checkDone: "Van check done",
    stepClockIn: "Clock in",
    stepClockInSub: "Starts your shift timer",
    goClockIn: "Clock in",
    /** "Your shift starts at 07:00" */
    startsAt: (time: string) => `Your shift starts at ${time}`,
    stepBreak: "Break",
    stepBreakSub: "Optional. Tap Start break when you stop, End break when you go on",
    breakDue: "Time for your break: 5½ hours without one",
    breakNotRequired: "Your breaks go to the office with your hours.",
    startBreak: "Start break",
    endBreak: "End break",
    breakFor: "On break for",
    /** "On break since 12:05" */
    onBreak: (time: string) => `On break since ${time}`,
    onBreakShort: "ON BREAK",
    noBreak: "No break taken",
    stepTimecard: "Send your FedEx timecard",
    stepTimecardSub: "A photo or PDF, before you clock out",
    /** "Sent at 15:10" */
    timecardSent: (time: string) => `Sent at ${time}`,
    stepClockOut: "Clock out",
    stepClockOutSub: "At the end of your shift",
    goClockOut: "Clock out",
    /** "Planned end 17:00" */
    plannedEnd: (time: string) => `Planned end ${time}`,
    onShift: "ON SHIFT",
    timeOnShift: "Time on shift",
    /** "Clocked in at 06:47" */
    clockedInAt: (time: string) => `Clocked in at ${time}`,
    plannedFinish: "Planned finish",
    /** While clocked in. "Forget to clock out? It happens at 17:00." */
    autoAt: (time: string) => `Forget to clock out? It happens at ${time}.`,
    /** On the done card after an automatic clock-out. */
    autoDone: "Clocked out automatically at the planned end",
    clockOut: "Clock out",
    timecardBeforeOut: "Clock out opens once you have sent your FedEx timecard.",
    doneTitle: "Shift done",
    /** "06:47 – 15:31 · 30 min break" */
    doneBody: (from: string, to: string, pause: number) => `${from} – ${to}${pause ? ` · ${pause} min break` : ""}`,
    docsNeed: (n: number): string => (n === 1 ? "1 needs a new photo" : `${n} need a new photo`),
    docsOk: "All up to date",
    /** The card on Today while office messages are unread. */
    newMessages: (n: number) => (n === 1 ? "New message from the office" : `${n} new messages from the office`),
    newMessagesBody: "Tap to read.",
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
    noTime: "Time to follow",
    route: "Route",
    van: "Van",
    notPublished: "This week is not published yet. Your shifts show here once the office has made the planning.",
    nothing: "You are not planned this week.",
    /** The button on a shift still to come. */
    swap: "Swap",
    /** "Swap your shift on Tue 9 Dec", for screen readers. */
    swapLabel: (day: string) => `Swap your shift on ${day}`,
    /** Under a shift with a swap. `n` is the colleague's name. */
    swapState: {
      asked: (n: string) => `Asked ${n} to take it`,
      accepted: (n: string) => `${n} said yes · waiting for the planner`,
      declined: (n: string) => `${n} said no`,
      approved: (n: string) => `Swapped with ${n}`,
      rejected: () => "Swap not approved",
      expired: () => "Swap no longer open",
      withdrawn: () => "Swap cancelled",
    },
    leave: "Request leave",
    leaveSub: "Holiday, ATV or unpaid",
  },

  /** The first screen while documents the office asked for are not sent yet. */
  start: {
    pageTitle: "Your documents",
    kicker: "BEFORE YOU START",
    /** "Welcome, Sara" */
    title: (name: string) => `Welcome, ${name}`,
    body: "A few things first: the office needs them before you start. Then the app opens.",
    /** "1 of 3 done" */
    progress: (done: number, total: number) => `${done} of ${total} done`,
    toSend: "Take photo",
    sent: "Sent",
    saved: "Saved",
    selfieTitle: "A selfie",
    selfieBody: "So the office and the depots know who you are.",
    takeSelfie: "Take selfie",
    idTitle: "Passport or ID card",
    idBody: "Send one of the two. Pick the one you have with you.",
    emailTitle: "Your private email",
    emailBody: "Your own email address, not a work one. The office uses it for your contract and payslips.",
    emailLabel: "Private email",
    emailSave: "Save email",
    emailSaving: "Saving…",
    emailInvalid: "Enter a valid email address.",
    emailFailed: "Could not save it. Try again.",
    /** Names of what the office can ask for that are not documents. */
    asks: { "Private email": "Private email", Selfie: "Selfie", "Passport or ID card": "Passport or ID card" } as Record<string, string>,
    help: "Questions?",
    helpBody: (office: string) => `Message or call the ${office} office.`,
  },

  /** A colleague asks the driver to take their shift (on Today and Shifts). */
  swapAsk: {
    /** "Ahmed T. asks you to take a shift" */
    title: (name: string) => `${name} asks you to take a shift`,
    accept: "Take it",
    decline: "No, sorry",
    accepted: "You said yes. Your planner decides, and you get a message.",
    /** "Your shift on Tue 9 Dec", once they said yes and wait for the planner. */
    waiting: (name: string) => `You take ${name}'s shift once the planner approves`,
    errors: {
      gone: "This request is no longer open.",
      busy: "You already have a shift, leave or a day off that day.",
      generic: "Something went wrong. Try again.",
    },
  },

  swap: {
    pageTitle: "Swap shift",
    /** The shortcut on Today. */
    tile: "Swap a shift",
    tileSub: "Pick it under Shifts",
    back: "Back",
    title: "Who takes your shift?",
    body: "Pick a colleague. They answer in the app, then your planner approves the swap. Until then the shift stays yours.",
    colleagues: "Free colleagues",
    noColleagues: "Nobody from this depot is free that day. Call or WhatsApp the office to find someone.",
    note: "Note for your colleague",
    notePh: "Optional",
    send: "Ask colleague",
    sending: "Sending…",
    /** "Asked Sara B." */
    sentTitle: (name: string) => `Asked ${name}`,
    sentBody: "You get a message when they answer.",
    acceptedBody: "They said yes. Your planner decides, and you both get a message.",
    withdraw: "Cancel swap",
    withdrawing: "Cancelling…",
    closed: "This shift can't be swapped anymore.",
    backToShifts: "Back to shifts",
    errors: {
      notOpen: "This shift can't be swapped anymore.",
      notFree: "This colleague is no longer free that day. Pick someone else.",
      already: "There is already a swap for this shift.",
      pick: "Pick a colleague first.",
      generic: "Something went wrong. Try again.",
    },
  },

  leave: {
    pageTitle: "Leave",
    back: "Back",
    title: "Request leave",
    body: "Ask for days off. Your planner approves or rejects it, and you get a message.",
    balances: "Left this year",
    /** "36 h" (formatted) */
    hours: (v: string) => `${v} h`,
    kind: "Kind",
    kinds: { Holiday: "Holiday", ATV: "ATV", Unpaid: "Unpaid" } as Record<string, string>,
    from: "First day",
    to: "Last day",
    note: "Note for your planner",
    notePh: "Optional",
    /** "3 days" */
    days: (n: number) => (n === 1 ? "1 day" : `${n} days`),
    send: "Send request",
    sending: "Sending…",
    sent: "Request sent. You get a message when your planner decides.",
    mine: "Your requests",
    none: "No requests yet.",
    status: { pending: "Waiting", approved: "Approved", rejected: "Not approved", withdrawn: "Withdrawn" } as Record<string, string>,
    /** After approval: the shifts it took off their week. */
    released: (n: number) => (n === 1 ? "1 shift off your week" : `${n} shifts off your week`),
    withdraw: "Withdraw",
    errors: {
      range: "Pick days from today, at most 9 weeks at once.",
      overlap: "You already asked for leave on some of these days.",
      late: "This request was already decided.",
      generic: "Something went wrong. Try again.",
    },
  },

  check: {
    pageTitle: "Van check",
    title: "Van check",
    back: "Back",
    /** "1 / 3"; "1 / 2" when no photos are needed today. */
    step: (n: number, of: number) => `${n} / ${of}`,
    noShift: "You have no shift today, so there is no van to check.",
    backToToday: "Back to today",

    scanTitle: "Scan your van",
    scanBody: "Point your camera at the QR sticker on the van's windshield.",
    /** "Scan the QR sticker on the windshield of V-482-TK, the van planned for you." */
    scanBodyPlanned: (plate: string) => `Scan the QR sticker on the windshield of ${plate}, the van planned for you.`,
    camera: "Camera view",
    hintQr: "Centre one of the QR codes in the frame",
    checking: "Checking…",
    /** "V-482-TK · matched" */
    matched: (plate: string) => `${plate} · matched`,
    /** "This is your assigned van for AMS-14" */
    matchedBody: (route: string | null) => (route ? `This is your assigned van for ${route}` : "This is your assigned van"),
    noPlannedBody: "No van was planned for you. The office sees which one you took.",
    /** "Not the planned van (V-123-AB)" */
    otherVan: (plate: string) => `${plate} · your van today`,
    otherVanBody: (planned: string) => `Switched from ${planned}. The office and your team leader are told.`,
    /** Another van than the planned one was scanned: switch to it? */
    switchTitle: (plate: string) => `Switch to ${plate}?`,
    switchPlanned: (planned: string) => `You are planned on ${planned}`,
    switchBody: "This van becomes your van for this shift. You take all the photos of it and answer the damage question. The office and your team leader are told.",
    switchYes: (plate: string) => `Yes, switch to ${plate}`,
    switchNo: "No, scan again",
    switching: "Switching…",
    /** Under "Clock in": take another van than the one checked. */
    otherVanLink: "Taking another van? Scan its QR code",
    offRoad: "This van is marked off the road. Check with the office before you drive it.",
    continuePhotos: "Continue to photos",
    /** Why the photos are asked today, by van_checks.photos_reason. */
    photosWhy: {
      every_shift: "Asked on every shift",
      first: "Your first van check with photos",
      asked: "The office asked for photos",
      van_changed: "Another van than at your last check",
      schedule: "Your regular van check",
      no_van: "No van was planned for you",
      switched: "You switched to this van",
    } as Record<string, string>,
    noPhotosToday: "No photos needed today. Continue to clock in.",
    scanAgain: "Scan again",
    continueDamage: "Continue to the damage question",
    nextPhotos: "On to the photos…",
    nextDamage: "On to the damage question…",
    nextClock: "On to clock in…",
    /** Under the scanned van: "Today: 2 photos and the damage question" */
    todayAsks: (photos: number, damage: boolean) =>
      `Today: ${[photos ? (photos === 1 ? "1 photo" : `${photos} photos`) : null, damage ? "the damage question" : null].filter(Boolean).join(" and ")}`,
    startingCheck: "Starting your van check…",
    finishing: "Saving your van check…",
    tryAgain: "Try again",

    photosTitle: "Vehicle photos",
    photosBody: "All four sides, the interior and the dashboard with the mileage.",
    /** Fewer than six photos today: "Today: Front, Dashboard." */
    photosBodySome: (names: string) => `Today: ${names}.`,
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
    /** Over the camera: "Front · 1 of 6" */
    shotOf: (kind: string, n: number, of: number) => `${kind} · ${n} of ${of}`,
    closeCamera: "Close the camera",
    cameraStarting: "Starting the camera…",
    shutter: "Take photo",
    checkShot: "Is everything on the photo and sharp?",
    retake: "Retake",
    continueOn: "Continue",
    usePhoto: "Use photo",
    /** What each photo should show, over the camera. */
    guides: {
      front: "The whole front of the van, with the number plate",
      back: "The whole back of the van, with the number plate",
      left: "The whole left side, front to back",
      right: "The whole right side, front to back",
      interior: "The cargo space, doors open",
      dashboard: "The dashboard: the mileage must be readable",
    } as Record<string, string>,
    /** Under the guide over the camera: how to take this photo. */
    tips: {
      front: "Stand 3–4 big steps in front of the van, in the middle. Fit it in the outline.",
      back: "Stand 3–4 big steps behind the van, doors closed. Fit it in the outline.",
      left: "Stand 5–6 big steps away, level with the middle. Both bumpers in view.",
      right: "Stand 5–6 big steps away, level with the middle. Both bumpers in view.",
      interior: "Open the back doors and stand behind the van. Floor and walls in view, cargo light on.",
      dashboard: "Ignition on, from the driver's seat. Mileage sharp, no glare on the glass.",
    } as Record<string, string>,
    /** Under the photo just taken: what to check before "Use photo". */
    checkShotHow: {
      front: "The whole front fits and the number plate is readable.",
      back: "The whole back fits and the number plate is readable.",
      left: "Front and back bumper are both in the photo.",
      right: "Front and back bumper are both in the photo.",
      interior: "You can see the floor and both walls.",
      dashboard: "You can read the mileage.",
    } as Record<string, string>,
    /** The "how to take good photos" screen: before the first photos on a phone, and from "Photo tips". */
    photoTips: {
      open: "Photo tips",
      title: "Good van photos",
      body: "The office uses these photos to see damage. The camera shows an outline for each photo: fit the van inside it.",
      general: [
        { title: "Good light", body: "Daylight or under a lamp. Don't shoot straight into the sun or headlights." },
        { title: "Step back", body: "Walk back until the whole van fits inside the outline. Better too far than too close." },
        { title: "Hold still", body: "Phone upright and steady, then tap once. Blurry? Wipe the lens and retake." },
        { title: "Plate and mileage readable", body: "The number plate on the front and back, the mileage on the dashboard." },
      ] as { title: string; body: string }[],
      perPhoto: "The photos",
      start: "Got it, take the photos",
    },
    uploading: "Uploading…",
    /** "Take front photo" */
    takeNext: (kind: string) => `Take ${kind.toLowerCase()} photo`,
    damage: "I spotted new damage",
    damageTitle: "Any new damage?",
    damageQuestion: "Did you see damage on the van that wasn't there before?",
    noDamage: "No new damage",
    yesDamage: "Yes, there is damage",
    sendDamage: "Send and continue",
    damagePlaceholder: "Where is the damage? e.g. scratch on the rear right door",
    damageHint: "Your photos and note go to the office before you leave.",
    continueClock: "Continue to clock in",
    scanNewVan: "Scan the new van",

    readyTitle: "All set. Clock in.",
    readyBody: "Your van check is complete.",
    /** "Van V-482-TK scanned" */
    sumVan: (plate: string) => `Van ${plate} scanned`,
    sumVanMatched: (route: string | null) => (route ? `Matched to route ${route}` : "Matched to your shift"),
    sumVanOther: "You switched to this van · the office is told",
    sumPhotos: "6 vehicle photos taken",
    sumPhotosN: (n: number) => (n === 1 ? "1 vehicle photo taken" : `${n} vehicle photos taken`),
    /** No scan asked today: "Van V-482-TK (planned)" */
    sumVanPlanned: (plate: string) => `Van ${plate} (planned)`,
    sumVanPlannedSub: "No QR scan needed today",
    sumPhotosSub: "Sent to the office",
    sumDamage: "New damage reported",
    sumNoDamage: "No new damage",
    sumNoPhotos: "No photos needed today",
    sumNoPhotosSub: "Only the QR scan today",
    timeNow: "Time now",
    slideClockIn: "Slide to clock in",
    releaseClockIn: "Let go to clock in",
    clockingIn: "Clocking in…",
    /** After a tap on the slider. */
    slideHint: "Slide to the end, or press and hold",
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
    releaseClockOut: "Let go to clock out",
    clockingOut: "Clocking out…",
    /** Under the shift while clocked in. "Not clocked out by 17:00, the planned end? The app does it for you." */
    autoAt: (time: string) => `Not clocked out by ${time}, the planned end? The app does it for you.`,
    autoDoneTitle: "Clocked out automatically",
    /** "At 17:00, the planned end of your shift. Worked longer? Let the office know." */
    autoDoneBody: (time: string) => `At ${time}, the planned end of your shift. Worked longer? Let the office know.`,
    change: "Change",
    done: "Done",
    breakTitle: "How long was your break?",
    breakBody: "All breaks on this shift together. The office checks your hours.",
    minutes: "min",
    otherMinutes: "Other",
    cancel: "Cancel",
    doneTitle: "Shift done",
    /** "You worked 7:44 hours today. Thanks, Ahmed!" */
    doneBody: (hours: string, name: string) => `You worked ${hours} hours on this shift. Thanks${name ? `, ${name}` : ""}!`,
    nextTitle: "Your next shift today",
    /** "Route B · Utrecht · starts at 13:00" */
    nextBody: (route: string, time: string | null) => `${route}${time ? ` · starts at ${time}` : ""}`,
    /** "Start route B" */
    startNext: (route: string) => `Start ${route}`,
    clockedIn: "Clocked in",
    clockedOut: "Clocked out",
    breakLabel: "Break",
    breakNow: "now",
    breaksRecorded: "Your breaks from Today. The office checks your hours.",
    breakEndsAtOut: "Your break ends when you clock out.",
    noBreakRecorded: "No break taken, so 0 min. Took one and forgot to tap Start break? Change it here.",

    errors: {
      notQr: "That QR code is not a Team Cargo van sticker. Scan the sticker on the windshield.",
      unknownQr: "This QR code doesn't belong to a van in our fleet. Scan the sticker on your van's windshield, or call the office.",
      oldSticker: "This is an old sticker. Scan the new QR sticker on the windshield, or call the office.",
      vanRetired: "This van is no longer in use. Call the office.",
      qrOnly: "Update the app, then scan the QR code on the van.",
      /** "This is V-123-AB, but you are planned on V-482-TK. …" */
      wrongVan: (scanned: string, planned: string) =>
        `This is ${scanned}, but you are planned on ${planned}. Take that van, or ask the office to change your van.`,
      /** Switching to a van that is marked off the road. */
      switchOffRoad: (plate: string) => `${plate} is off the road and can't be used. Take another van, or call the office.`,
      /** The office changed the van after the check. */
      vanChanged: (planned: string) => `The office changed your van to ${planned}. Scan that van before you clock in.`,
      upload: "The photo did not upload. Check your internet and tap to try again.",
      photos: "Take all the photos first.",
      breakStarted: "Your break has already started.",
      noBreak: "No break has started.",
      tooManyBreaks: "That's the most breaks for one shift. Tell the office if you need another.",
      notClocked: "You are not clocked in.",
      /** Another shift of today is still clocked in. "Clock out of route A first, then start this shift." */
      otherShift: (route: string) =>
        route ? `Clock out of ${route} first, then start this shift.` : "Clock out of your other shift first, then start this one.",
      describe: "Describe the damage first.",
      settled: "The office has already settled this shift.",
      notYours: "This shift is no longer yours today. Go back to Today.",
      clocked: "You are already clocked in.",
      breakTooLong: "The break is longer than your shift.",
      autoOut: "You were already clocked out automatically at the planned end.",
      breakInvalid: "Enter the break in minutes.",
      timecardFirst: "Send your FedEx timecard first, then clock out.",
      timecardSent: "Your timecard is already sent.",
      timecardLate: "This shift is too long ago to send the timecard in the app. Give it to the office.",
      network: "Could not connect. Check your internet and try again.",
      unknown: "Something went wrong. Try again.",
    },
  },

  /** The FedEx timecard: sent from the app before clocking out on a FedEx shift. */
  timecard: {
    title: "FedEx timecard",
    needed: "Take a photo of your FedEx timecard. You can clock out once it is sent.",
    neededAfter: "You were clocked out without your timecard. Send it now so the office can check your hours.",
    /** "Sent at 17:42" */
    sentAt: (time: string) => `Sent at ${time}`,
    sentBody: "Thanks. You can replace it until you clock out.",
    sentDone: "Thanks, the office has it.",
    take: "Take photo",
    pick: "Choose file",
    replace: "Replace",
    uploading: "Sending…",
    /** The clock-out slider while the timecard is missing. */
    slideBlocked: "Send your timecard first",
    /** Today: a FedEx shift from an earlier day that still has none. */
    missingTitle: "Timecard missing",
    /** "Mon 7 Dec · Route 12" */
    missingFor: (day: string, place: string) => `${day} · ${place}`,
    errors: {
      upload: "The timecard did not upload. Check your internet and try again.",
      tooBig: "That file is too big. Take a photo instead, or choose a file under 10 MB.",
      type: "Send a photo or a PDF.",
    },
  },

  /** When the app's own camera does not start: why, how to turn it back on, and the phone's camera instead. */
  camera: {
    titles: {
      denied: "The app has no camera access",
      blocked: "The camera is blocked for this app",
      missing: "No camera found",
      busy: "The camera did not start",
      insecure: "The camera can't open here",
      unsupported: "This browser can't use the camera",
    },
    bodies: {
      denied: "The camera was not allowed. Tap Try again and choose Allow.",
      blocked:
        "Your phone remembers that the camera was not allowed, so it won't ask again. Turn it back on with the steps below, then tap Try again.",
      missing: "The phone did not give the app a camera. Use the phone's own camera instead.",
      busy: "Another app may be using the camera (a call, the camera app, a video app). Close it, then tap Try again.",
      insecure:
        "The camera only works when the app is opened over a safe (https) connection. Open the app from its Home Screen icon or its usual link.",
      unsupported: "Open the app in Safari (iPhone) or Chrome (Android), or use the phone's own camera instead.",
    },
    tryAgain: "Try again",
    trying: "Asking for the camera…",
    /** After "Try again" when the phone answered without asking. */
    stillBlocked: "Your phone did not ask again. Follow the steps below first.",
    howTo: "How to turn the camera back on",
    /** Steps by device and how the app is opened; host is the app's web address (app-tcar.vercel.app). */
    steps: (host: string) => ({
      iosApp: [
        "Close the app: swipe up from the bottom of the screen and hold, then swipe Team Cargo up and away.",
        "Open the app again from its icon and tap Allow when it asks for the camera.",
        "Not asked? Open Settings → Apps → Safari → Camera and choose Ask or Allow (older iPhones: Settings → Safari → Camera). Then open the app again.",
      ],
      iosSafari: [
        "Tap aA beside the web address (on newer iPhones the ⋯ button), then Website Settings.",
        "Set Camera to Allow.",
        "Reload the page and tap Try again.",
        "Camera not there or greyed out? Open Settings → Apps → Safari → Camera and choose Ask or Allow.",
      ],
      iosOther: [
        "Open Settings, tap Apps and then the browser you use (for example Chrome).",
        "Turn Camera on.",
        "Come back here, reload the page and tap Try again.",
      ],
      androidApp: [
        "Open Chrome, tap ⋮ (top right) → Settings → Site settings → Camera.",
        `Under Blocked, tap ${host} and choose Allow.`,
        "Close the Team Cargo app completely and open it again.",
        "Still no camera? Open Settings → Apps → Chrome → Permissions → Camera and choose Allow while using the app.",
      ],
      androidChrome: [
        "Tap the icon left of the web address, then Permissions (or Site settings).",
        "Set Camera to Allow, or tap Reset permissions.",
        "Reload the page and tap Try again.",
        "Still no camera? Open Settings → Apps → Chrome → Permissions → Camera and choose Allow while using the app.",
      ],
      androidOther: [
        "Open your browser's settings → Site settings (or Site permissions) → Camera.",
        `Allow the camera for ${host}.`,
        "Reload the page and tap Try again.",
      ],
      other: ["Click the icon left of the web address and set Camera to Allow.", "Reload the page and click Try again."],
    }),
    /** Android 12+: the Quick Settings tile that turns every camera off. */
    androidTile: "Check too that the Camera access tile in Quick Settings (swipe down from the top) is on.",
    /** The fallback that needs no permission. */
    phoneCamera: "Use the phone's camera",
    qrPhoto: "Take a photo of the QR code",
    qrPhotoHint: "Close up, with one QR code in the middle of the photo.",
    readingPhoto: "Reading the photo…",
    noQrInPhoto: "No QR code found in the photo. Take it again, closer, with one QR code in the middle and no glare.",
  },

  hours: {
    pageTitle: "Hours & pay",
    /** "WEEK 49 · 30 NOV – 6 DEC" */
    kicker: (week: number, range: string) => `WEEK ${week} · ${range}`,
    logged: "Logged this week",
    h: "h",
    /** "incl. 1,5 h overtime" */
    overtime: (h: string) => `incl. ${h} h overtime`,
    /** "Contract: 40 h a week" */
    contract: (h: string) => `Contract: ${h} h a week`,
    status: { pending: "Awaiting approval", approved: "Approved", paid: "Paid" },
    none: "No hours yet",
    noneBody: "Your hours show here after your first clocked shift this week.",
    /** "Hours per day: Mon 8,5, Tue off, …" */
    chartLabel: (list: string) => `Hours per day: ${list}`,
    off: "off",
    keyApproved: "Approved",
    keyWaiting: "Waiting",
    wrong: "Something wrong?",
    contact: "Contact the office",
    /** "before Tuesday 12:00." */
    before: (day: string, time: string) => `before ${day} ${time}.`,
    earlier: "Earlier weeks",
    noEarlier: "Your earlier weeks show here once you have worked.",
    /** "Week 48" */
    week: (n: number) => `Week ${n}`,
    payslips: "Payslips",
    noPayslips: "Your payslips appear here once payroll adds them.",
    /** "€ 2.384,10 net" */
    net: (amount: string) => `${amount} net`,
    /** "paid 28 Nov" */
    paid: (day: string) => `paid ${day}`,
    /** "Download November 2026 payslip" */
    download: (month: string) => `Download ${month} payslip`,
    payslipGone: "That payslip could not be opened. Try again or ask the office.",
  },

  docs: {
    pageTitle: "Documents",
    /** "5 ON FILE" */
    onFile: (n: number) => `${n} ON FILE`,
    names: {
      "ID card": "ID card",
      Passport: "Passport",
      Selfie: "Selfie",
      "Driving licence": "Driving licence",
      "Residence permit": "Residence permit",
      "VOG certificate": "VOG certificate",
      "BSN registration": "BSN registration",
      "KIWA statement": "KIWA statement",
      "NIWO certificate": "NIWO certificate",
      "Dangerous goods training": "Dangerous goods training",
      "Partner badge": "Partner badge",
    } as Record<string, string>,
    /** "Amazon badge" */
    badge: (partner: string) => `${partner} badge`,
    /** "Residence permit expires in 6 days" */
    expiresIn: (doc: string, days: number): string =>
      days === 0 ? `${doc} expires today` : `${doc} expires in ${days} ${days === 1 ? "day" : "days"}`,
    expiredTitle: (doc: string) => `${doc} has expired`,
    missingTitle: (doc: string) => `We need your ${doc.toLowerCase()}`,
    requestedTitle: (doc: string) => `The office asked for a new ${doc.toLowerCase()}`,
    /** "Upload the new one before 10 December so the office can keep planning you." */
    beforeBody: (date: string) => `Upload the new one before ${date} so the office can keep planning you.`,
    expiredBody: "Upload the new one so the office can plan you again.",
    missingBody: "Photograph it so the office has it on file.",
    requestedBody: "Photograph the new one so the office can update your file.",
    photographNew: "Photograph the new one",
    photographIt: "Photograph it",
    tipSides: "Photograph both sides on a flat surface, in good light.",
    tipPage: "Lay it flat, in good light, with all four corners in the photo.",
    tipSelfie: "Look straight at the camera, in good light, without sunglasses or a cap.",
    sentTitle: (doc: string) => `${doc} sent for review`,
    sentBody: (days: number) => `The office checks it within ${days} working ${days === 1 ? "day" : "days"}.`,
    undo: "Undo",
    rejectedTitle: (doc: string) => `${doc} was not accepted`,
    /** "The office says: the photo is blurry" */
    rejectedBody: (note: string | null) => (note ? `The office says: ${note}` : "Photograph it again, sharp and in good light."),
    tryAgain: "Photograph it again",
    acceptedTitle: (doc: string) => `${doc} is on file`,
    st: {
      valid: "Valid",
      /** "6 days" */
      days: (n: number): string => (n === 1 ? "1 day" : `${n} days`),
      expired: "Expired",
      missing: "Missing",
      review: "In review",
      done: "Done",
      requested: "Asked for",
    },
    validUntil: (date: string) => `Valid until ${date}`,
    expiredOn: (date: string) => `Expired ${date}`,
    expires: (date: string) => `Expires ${date}`,
    issued: (date: string) => `Issued ${date}`,
    onFileNoDate: "On file",
    registered: "Registered",
    notOnFile: "Not on file yet",
    /** "New one in review · sent today" */
    inReview: (when: string) => `New one in review · sent ${when}`,
    today: "today",
    another: "Upload another document",
    private: "Only you and the Team Cargo office can see your documents.",
    none: "No documents on file yet.",
    capture: {
      whichDoc: "Which document?",
      whichPartner: "Which partner?",
      front: "Front",
      back: "Back",
      page: "Photo",
      extra: "Another page",
      selfie: "Your face",
      optional: "optional",
      tapToTake: "Tap to take a photo",
      retake: "Retake",
      note: "Note for the office",
      notePh: "Optional",
      send: "Send for review",
      sending: "Sending…",
      cancel: "Cancel",
      close: "Close",
      needSides: "Take a photo of the front and the back.",
      needPhoto: "Take a photo first.",
      fromFiles: "Choose from files",
      shutter: "Take photo",
      starting: "Starting the camera…",
      phoneCamera: "Use the phone's camera",
      /** Shown under the frame while the picture lines up with it (the guide turns green). */
      fits: "Looks good. Hold still and take the photo.",
      /** Shown under the frame in the camera: how the document should sit. */
      guide: {
        cardFront: "Front side inside the frame. All four corners in view, no glare.",
        cardBack: "Now the back. Fill the frame, all four corners in view.",
        passport: "Open it at the photo page and fit the page in the frame.",
        page: "Lay the page flat. All four corners inside the frame, in good light.",
        face: "Your face inside the outline. Look straight ahead, no cap or sunglasses.",
      },
      errors: {
        upload: "The photo did not upload. Check your connection and try again.",
        send: "Could not send it. Try again.",
        undo: "Could not undo it: the office may have checked it already.",
      },
    },
  },

  messages: {
    pageTitle: "Messages",
    back: "Back",
    title: "Messages from the office",
    none: "No messages yet. Announcements and messages from the office show here.",
    isNew: "New",
    /** Shown under the list: messages are kept for 60 days. */
    kept: "Messages from the last 60 days.",
  },

  sick: {
    pageTitle: "Call in sick",
    back: "Back",
    title: "Not feeling well?",
    body: (time: string) =>
      `Your planner is told straight away so your route can be covered. For today, please report before ${time} if you can.`,
    when: "When are you sick?",
    today: "Today",
    tomorrow: "Tomorrow",
    other: "Other day",
    pickDay: "Day",
    backQ: "When do you expect to be back?",
    backs: { unsure: "Not sure yet", next_day: "The next day", days: "In 2–3 days", week: "Next week" },
    note: "Note for your planner",
    noteHint: "Optional. You don't have to share medical details.",
    notePh: "e.g. Fever since last night",
    callback: "Please call me back",
    send: "Send sick report",
    sending: "Sending…",
    callInstead: "Call the office instead",
    /** "Get well soon, Ahmed" */
    sentTitle: (name: string) => `Get well soon${name ? `, ${name}` : ""}`,
    /** "Your sick report was sent at 05:42. Planning has been told." */
    sentBody: (time: string) => `Your sick report was sent at ${time}. Planning has been told.`,
    sickFrom: "Sick from",
    expectedBack: "Expected back",
    released: (n: number): string => (n === 1 ? "Shift released" : "Shifts released"),
    noneReleased: "No planned shifts",
    callbackLine: "Planning will call you back",
    handled: "Planning has handled your report.",
    backToday: "Back to today",
    mistake: "I sent this by mistake",
    undoing: "Undoing…",
    // Better again
    better: "I'm better",
    betterQ: "When can you work again?",
    betterToday: "Today",
    betterTomorrow: "Tomorrow",
    betterSend: "Let my planner know",
    betterSending: "Sending…",
    betterCancel: "Not yet",
    /** "Good to have you back, Ahmed" */
    betterTitle: (name: string) => `Good to have you back${name ? `, ${name}` : ""}`,
    betterBody: "Your planner can see you're better. Check Today for your shifts.",
    betterOffice: "Planning marked you as recovered.",
    workingFrom: "Working again from",
    cardBetterTitle: "You're better",
    /** "Working again from Thu 10 Dec" */
    cardBetterBody: (day: string) => `Working again from ${day}`,
    cardTitle: "You called in sick",
    /** "Since Mon 7 Dec · back: not sure yet" */
    cardBody: (from: string, back: string) => `From ${from} · back: ${back.toLowerCase()}`,
    tile: "Call in sick",
    tileSub: "Tell your planner",
    tileSent: "Report sent",
    errors: {
      range: "Pick a day from today up to two weeks ahead.",
      already: "You already reported sick for that day.",
      late: "Too late to undo it here. Call the office.",
      betterRange: "Pick today or tomorrow.",
      betterAlready: "You're already marked as back.",
      generic: "Could not send it. Check your connection, or call the office.",
    },
  },

  me: {
    pageTitle: "Me",
    driver: "Driver",
    /** "Driver · with Team Cargo since Mar 2024" */
    since: (when: string) => `with Team Cargo since ${when}`,
    help: "Need help?",
    helpBody: (office: string) => `Message or call the ${office} office.`,
    whatsapp: "WhatsApp",
    call: "Call",
    details: "My details",
    phone: "Phone",
    licence: "Licence",
    works: "Works at",
    detailsNote: "You can change your phone number here. Something else wrong? Tell the office and they will change it.",
    email: "Email",
    bank: "Bank account",
    /** "B · valid until 14 Aug 2031" */
    licenceUntil: (cats: string, date: string) => `${cats} · valid until ${date}`,
    messages: "Messages from the office",
    faqTitle: "Common questions",
    /** `swapHours` of notice to swap; hours approved every `hoursDay` ("Tuesday"). */
    faq: (swapHours: number, hoursDay: string) => [
      {
        q: "How do I swap a shift?",
        a: `Open Shifts, tap Swap on the shift and pick a colleague, at least ${swapHours} hours before. Once they say yes, your planner approves it and it shows under Shifts.`,
      },
      {
        q: "When do I get paid?",
        a: `Hours are approved every ${hoursDay}. Pay arrives at the end of each month, and your payslip appears under Hours.`,
      },
      {
        q: "What if my van is damaged?",
        a: "Take a photo during the van check and tick that you spotted new damage. For an accident on the road, call the office straight away.",
      },
      {
        q: "I lost my depot pass",
        a: "Call the office. We arrange a new pass with the depot, usually the same day.",
      },
    ],
    reminders: "Shift reminders",
    remindersHint: "The evening before and 1 hour before start",
    remindersSaveFailed: "Could not save. Try again.",
    settings: "Settings",
    language: "Language",
    signOut: "Sign out",
    signingOut: "Signing out…",
  },

  /** Asking for, and changing, the driver's own phone number (Today popup and Me). */
  phone: {
    askTitle: "Add your phone number",
    askBody: "So the office and your team leader can reach you on the road. It takes ten seconds.",
    fixTitle: "Check your phone number",
    /** The number on file cannot be read as a phone number. */
    fixBody: (current: string) => `We can't read the number on file (${current}). Please enter it again.`,
    changeTitle: "Change your phone number",
    label: "Mobile number",
    placeholder: "06 1234 5678",
    hint: "Dutch (06…) or with country code (+32…, +48…)",
    save: "Save number",
    saving: "Saving…",
    saved: "Saved",
    later: "Later",
    close: "Close",
    add: "Add",
    change: "Change",
    errors: {
      empty: "Enter your phone number.",
      invalid: "That is not a phone number we can use. Try 06 1234 5678, or +32 470 12 34 56 with the country code.",
      notReady: "Saving your number is not available yet. Try again later, or tell the office.",
      failed: "Could not save. Check your connection and try again.",
    },
  },

  fines: {
    pageTitle: "Fines",
    kicker: (open: string) => `${open} STILL TO PAY`,
    kickerNone: "NOTHING TO PAY",
    intro:
      "Traffic fines and other costs that come off your pay. A traffic fine also has an administration fee on top. Tap View the fine to see the letter.",
    unavailable: "Fines are not available yet. Try again later.",
    gone: "That fine could not be opened. It may have been removed.",
    none: "No fines. Keep it up!",
    noneBody: "When the office records a fine or other cost on your name, you see it here.",
    open: "Still to pay",
    disputed: "Disputed",
    status: { Open: "Open", Deducting: "Being deducted", Settled: "Paid", Waived: "Waived", Disputed: "Disputed" },
    kinds: { "Traffic fine": "Traffic fine", Damage: "Damage", Equipment: "Equipment", Uniform: "Uniform", Other: "Other" } as Record<
      string,
      string
    >,
    when: "When",
    plate: "Van",
    where: "Where",
    reference: "Fine number",
    payBy: "Pay by",
    deducted: (paid: string, total: string) => `${paid} of ${total} deducted from your pay`,
    viewFile: "View the fine",
    viewFileAria: (what: string) => `View the fine letter: ${what}`,
    costs: "What you pay",
    fineAmount: "Fine (on the letter)",
    adminFee: "Administration fee (excl. VAT)",
    total: "Total",
    closePreview: "Close",
    previewLoading: "Opening the letter…",
    previewFailed: "The letter could not be shown here",
    previewFailedHint: "Tap Open below to see it in your phone's viewer.",
    previewPage: (n: number, of: number) => `Page ${n} of ${of}`,
    openFull: "Open",
    dispute: "Dispute",
    disputeTitle: "Why do you dispute this fine?",
    disputeHint: "For example: you were not driving this van that day, or you were off work. The office checks it and lets you know.",
    disputePh: "Tell the office what is wrong…",
    disputeNote: "While it is disputed, nothing is deducted for this fine.",
    send: "Send dispute",
    sending: "Sending…",
    cancel: "Cancel",
    sent: "Dispute sent. The office will look at it.",
    youDisputed: (when: string) => `You disputed this on ${when}`,
    waiting: "The office is looking at it. Nothing is deducted until they decide.",
    errors: {
      short: "Write a few words about why.",
      late: "This fine can no longer be disputed. Refresh the page.",
      generic: "Could not send. Check your internet and try again.",
    },
  },

  error: {
    title: "Something went wrong",
    body: "Check your internet connection and try again.",
    retry: "Try again",
  },
};

export default en;
