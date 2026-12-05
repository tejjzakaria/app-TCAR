/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/signin";

/** Dutch: The sign-in page. Same keys as ../en/signin.ts. */
const nl: typeof en = {
  portal: "BEHEERPORTAAL",
  eyebrow: "1 TEAM · 1 MISSIE · AMSTERDAM",
  line1: "Eén team.",
  line2: "Eén missie.",
  sub: "Chauffeurs, plaatsingen en papierwerk voor elke route vanuit Poortland, samen in één systeem.",
  stat1: "chauffeurs geplaatst",
  stat2: "jaar actief",
  stat3: "bereikbaar",
  kicker: "INLOGGEN",
  title: "Welkom terug",
  lead: "Log in en houd Team Cargo in beweging.",
  email: "Zakelijk e-mailadres",
  password: "Wachtwoord",
  show: "Wachtwoord tonen",
  hide: "Wachtwoord verbergen",
  caps: "Caps Lock staat aan",
  remember: "Ingelogd blijven",
  forgot: "Wachtwoord vergeten?",
  signin: "Inloggen",
  signing: "Bezig met inloggen…",
  or: "OF",
  passkey: "Passkey",
  link: "Inloglink",
  help: "Problemen met inloggen?",
  wa: "Stuur ons een WhatsApp",
  errEmail: "Voer een geldig e-mailadres in.",
  errPw: "Voer je wachtwoord in.",
  doneTitle: "Je bent binnen",
  doneSub: "Je dashboard wordt geopend…",
  back: "Terug naar inloggen",
  partners: "PARTNERS",
  langLabel: "Taal",
  toDark: "Schakel naar donkere modus",
  toLight: "Schakel naar lichte modus",
  sent: (e: string) => `Als er een account bestaat voor ${e}, is er een inloglink onderweg.`,
  reset: (e: string) => `Als er een account bestaat voor ${e}, hebben we herstelinstructies gestuurd.`,
  pk: "Passkeys zijn nog niet ingesteld voor Team Cargo. Gebruik je wachtwoord of een inloglink.",
  bad: "Dit e-mailadres en wachtwoord horen niet bij elkaar. Probeer het opnieuw of gebruik een inloglink.",
  failed: "Er ging iets mis. Controleer je verbinding en probeer het opnieuw.",
  setup: "Supabase is nog niet gekoppeld. Zet de project-URL en sleutel in .env.local.",
  linkErr: "Deze link is verlopen of al gebruikt. Vraag een nieuwe aan.",
  ended: "Je sessie is beëindigd, bijvoorbeeld omdat je in een ander venster bent uitgelogd. Log opnieuw in.",
  site: "Website van Team Cargo",
};

export default nl;
