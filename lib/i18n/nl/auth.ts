/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/auth";

/** Dutch: Two-step sign-in (/mfa) and the new-password page. Same keys as ../en/auth.ts. */
const nl: typeof en = {
  mfa: {
    eyebrow: "TEAM CARGO · TWEESTAPSVERIFICATIE",
    checkingAccount: "Je account wordt gecontroleerd…",
    errTitle: "Er ging iets mis",
    tryAgain: "Opnieuw proberen",
    deniedTitle: "Geen toegang",
    deniedBody:
      "Dit account staat niet op de teamlijst van Team Cargo. Vraag iemand met volledige toegang om je e-mailadres toe te voegen bij Instellingen en log daarna opnieuw in.",
    enrollTitle: "Stel je authenticator-app in",
    verifyTitle: "Voer je code in",
    step1: "Open een authenticator-app op je telefoon (Google Authenticator, Microsoft Authenticator, 1Password…).",
    step2: "Scan deze code of typ de sleutel hieronder in de app.",
    step3: "Voer de 6-cijferige code in die de app toont.",
    qrAlt: "QR-code om Team Cargo aan je authenticator-app toe te voegen",
    setupKey: "Instelsleutel",
    copy: "Kopiëren",
    copied: "Gekopieerd",
    verifyLead: "Open je authenticator-app en voer de 6-cijferige code voor Team Cargo in.",
    codeLabel: "6-cijferige code",
    codePlaceholder: "123 456",
    checking: "Controleren…",
    turnOn: "Tweestapsverificatie aanzetten",
    continue: "Doorgaan",
    clockHint: "Codes zijn gebaseerd op de klok van je telefoon: zorg dat die de tijd automatisch instelt.",
    startOver: "Opnieuw beginnen met een nieuwe QR-code",
    lostButton: "Authenticator kwijt?",
    lostTitle: "Je authenticator resetten",
    lostBody:
      "De code uit je authenticator-app verwijderd, of je telefoon kwijt? Vraag een reset aan. Iemand met volledige toegang verwijdert je oude authenticator; log daarna opnieuw in en scan een nieuwe QR-code.",
    askReset: "Reset aanvragen",
    cancel: "Annuleren",
    asking: "Bezig…",
    askedTitle: "Reset aangevraagd",
    askedBody:
      "Iedereen met volledige toegang ziet je aanvraag. Zodra zij hem resetten, log je opnieuw in en koppel je een nieuwe authenticator. Laat het een van hen weten, dan gaat het sneller.",
    errAsk: "De aanvraag kon niet worden verstuurd. Probeer het opnieuw.",
    signOut: "Uitloggen",
    errCheck: "Je account kon niet worden gecontroleerd. Probeer het zo opnieuw.",
    errSetup: "De installatie kon niet worden gestart.",
    errTimeout: "Dit duurt te lang. Controleer je verbinding en probeer het opnieuw.",
    errCode: "Voer de 6-cijferige code uit je authenticator-app in.",
    errEnrollCode:
      "Deze code hoort niet bij deze QR-code. Staat Team Cargo meer dan eens in je app? Verwijder dan alle Team Cargo-items, scan de QR-code hierboven opnieuw en voer de code van het nieuwe item in.",
    errVerifyCode: "Die code werkte niet. Codes veranderen elke 30 seconden: voer de code in die je app nu toont.",
  },
  reset: {
    eyebrow: "TEAM CARGO",
    title: "Kies een nieuw wachtwoord",
    newPassword: "Nieuw wachtwoord",
    repeat: "Herhaal nieuw wachtwoord",
    errLength: "Gebruik minstens 8 tekens.",
    errMatch: "De twee wachtwoorden komen niet overeen.",
    errExpired: "Deze herstellink is verlopen. Vraag een nieuwe aan via de inlogpagina.",
    saving: "Opslaan…",
    save: "Wachtwoord opslaan",
    back: "Terug naar inloggen",
  },
};

export default nl;
