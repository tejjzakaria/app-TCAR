/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { num } from "@/lib/dates";
import { count, plural } from "@/lib/i18n/count";
import type en from "../en/upload";

/** Dutch: The Upload documents dialog. Same keys as ../en/upload.ts. */
const nl: typeof en = {
  files: {
    notPhotoOrPdf: (name: string) => `${name} is geen foto of pdf. Gebruik JPG, PNG of PDF.`,
    tooBig: (name: string) => `${name} is groter dan 10 MB.`,
    cannotOpen: (name: string) => `${name} kan in deze browser niet worden geopend. Sla het op als JPG of PDF en probeer het opnieuw.`,
    notAllowed: "Je mag geen documenten van chauffeurs uploaden.",
    failed: "Het uploaden is mislukt. Probeer het opnieuw.",
    offline: "De server is niet bereikbaar. Probeer het opnieuw.",
    invalid: "Ongeldige upload.",
    notFound: "Een geüpload bestand is niet gevonden. Upload het opnieuw.",
    unreadable: "De documenten konden niet worden gelezen. Probeer het opnieuw.",
    chooseFiles: "Bestanden kiezen",
  },

  title: "Documenten uploaden",
  intro:
    "Scans van een of meer chauffeurs. Elk document wordt aan de juiste chauffeur gekoppeld; jij bevestigt voordat er iets wordt opgeslagen.",
  summary: (found: number, matched: number, saved: number) =>
    `${count(found, "document", "documenten")} gevonden · ${num(matched)} gekoppeld aan een chauffeur · ${num(saved)} opgeslagen`,
  firstOnly: (max: number) => `Alleen de eerste ${max} bestanden worden gelezen. Upload de rest daarna.`,
  uploadingOf: (i: number, n: number) => `${i} van ${n} uploaden…`,
  reading: (n: number) => `${count(n, "bestand", "bestanden")} lezen en de chauffeurs opzoeken…`,
  takesAMinute: "Veel bestanden kunnen een minuut duren.",
  drop: "Sleep de scans hierheen",
  accepted: (max: number) =>
    `Rijbewijzen, ID-kaarten, paspoorten, verblijfsvergunningen, BSN-brieven, VOG-, KIWA-, NIWO- en ADR-certificaten, passen van partners. Foto’s of pdf’s, van een of meer chauffeurs; voor- en achterkant mogen aparte bestanden zijn. Maximaal ${max} bestanden, elk tot 10 MB.`,
  notSavedSuffix: "Bestanden die geen document van een chauffeur zijn, worden niet opgeslagen.",
  unused: (n: number, names: string) =>
    `${count(n, "bestand is", "bestanden zijn")} niet herkend als document van een chauffeur (${names}). ${plural(n, "Het wordt", "Ze worden")} niet opgeslagen.`,
  confirmClose: (n: number) =>
    `${count(n, "document is", "documenten zijn")} niet bevestigd. Toch sluiten? De uploads ervan gaan verloren.`,
  keepChecking: "Verder controleren",
  allHandled: "Alle documenten zijn afgehandeld.",
  toCheck: (open: number, ready: number) => `${num(open)} te controleren · ${num(ready)} klaar om te bevestigen`,
  uploadMore: "Meer uploaden",
  confirmAll: (n: number) => `Alle klare bevestigen (${num(n)})`,

  card: {
    unknownDoc: "Onbekend document",
    badge: (partner: string) => `${partner}-pas`,
    savedTo: (name: string) => `Opgeslagen bij ${name}`,
    addedWithNew: (name: string) => `Toegevoegd met de nieuwe chauffeur ${name}`,
    skipped: "Overgeslagen: niet opgeslagen",
    markedMissing: "gemarkeerd als ontbrekend",
    expiredOn: (date: string) => `verlopen op ${date}`,
    validUntil: (date: string) => `geldig tot ${date}`,
    onFile: "in het dossier",
    aria: (n: number, title: string) => `Document ${n}: ${title}`,
    nameOn: (name: string) => `Naam erop: ${name}`,
    noName: "Geen naam gelezen",
    born: (date: string) => `geboren ${date}`,
    files: (n: number) => count(n, "bestand", "bestanden"),
    document: "DOCUMENT",
    driver: "CHAUFFEUR",
    type: "Soort",
    docType: "Soort document",
    chooseType: "Kies de soort…",
    partner: "Partner",
    choose: "Kies…",
    number: "Nummer",
    numberHint: "Alleen de laatste 4 tekens worden opgeslagen.",
    issuedOn: "Afgegeven op",
    validUntilLabel: "Geldig tot",
    beforeIssue: "Voor de datum van afgifte.",
    loadingFile: "Kijken wat deze chauffeur al in het dossier heeft…",
    nameMismatch: (onDoc: string, driver: string) =>
      `De naam op het document (${onDoc}) komt niet overeen met ${driver}. Controleer of het de juiste chauffeur is.`,
    hasBadge: (driver: string) => `${driver} heeft deze pas al`,
    hasId: (driver: string) => `${driver} heeft al een identiteitsbewijs`,
    hasDoc: (driver: string, type: string) => `${driver} heeft al een ${type}`,
    whatToDo: "Wat te doen met het document in het dossier",
    replace: "Vervangen",
    keepOld: "Het oude houden",
    alsoUpdate: "Ook bijwerken in het profiel",
    becomes: " wordt ",
    skip: "Overslaan",
    doneKeepOld: "Klaar, het oude houden",
    confirm: "Bevestigen",
  },

  missing: {
    type: "Kies de soort document.",
    partner: "Kies de partner.",
    driver: "Kies de chauffeur.",
    loading: "Chauffeur laden…",
    replace: "Kies of het document in het dossier vervangen wordt.",
    dates: "Controleer de datums.",
  },

  changes: {
    licences: "Rijbewijscategorieën",
    automaticOnly: "Alleen automaat (code 78)",
    idDocument: "Identiteitsbewijs in het dossier",
    until: (date: string) => `tot ${date}`,
    workPermit: "Werkvergunning",
    nationality: "Nationaliteit",
    dateOfBirth: "Geboortedatum",
    dobMismatch: (onDoc: string, onFile: string) =>
      `De geboortedatum op het document (${onDoc}) is niet die in het dossier (${onFile}). Controleer of dit de juiste chauffeur is.`,
    bsnDiffers: "Het BSN op het document is niet dat in het dossier. Het wordt alleen vervangen als je het aanvinkt.",
  },

  picker: {
    matched: "Gekoppeld",
    check: "Controleer",
    byHand: "Zelf gekozen",
    change: "Wijzigen",
    search: "Zoek de chauffeur",
    searchPlaceholder: "Zoek de chauffeur op naam…",
    possible: "MOGELIJKE OVEREENKOMSTEN",
    drivers: "Chauffeurs",
    noneByName: "Geen chauffeur met die naam.",
    noMatch: "Geen chauffeur in het portaal komt overeen met de naam op het document.",
    addNew: "Toevoegen als nieuwe chauffeur",
  },

  server: {
    notAllowed: "Je mag geen documenten uploaden.",
    reasons: {
      sameName: "zelfde naam",
      sameLastOneFirst: "zelfde achternaam, één voornaam",
      sameLast: "zelfde achternaam",
      namePartly: "naam deels hetzelfde",
      sameDob: "zelfde geboortedatum",
      differentDob: "andere geboortedatum",
      sameNumber: (type: string, end: string) => `zelfde nummer van ${type} (eindigt op ${end})`,
    },
    chooseDriver: "Kies de chauffeur.",
    chooseType: "Kies de soort document.",
    bsn: "Het BSN komt niet door de controle.",
    checkDocument: "Controleer het document.",
    expiresBeforeIssued: "Het document verloopt voordat het is afgegeven.",
    choosePartner: "Kies de partner van de pas.",
    couldNotCheck: (msg: string) => `De documenten van de chauffeur konden niet worden gecontroleerd: ${msg}`,
    alreadyHasReplace: (type: string) => `Deze chauffeur heeft al een ${type}. Kies of je het vervangt of sla dit document over.`,
    alreadyHas: (type: string) => `Deze chauffeur heeft al een ${type}.`,
    couldNotSave: (msg: string) => `Het document kon niet worden opgeslagen: ${msg}`,
    licenceNotUpdated: (msg: string) => `De rijbewijscategorieën zijn niet bijgewerkt: ${msg}`,
    privateNotAllowed: "Privégegevens zijn niet bijgewerkt: je mag ze niet bewerken.",
    privateNotUpdated: (msg: string) => `De privégegevens zijn niet bijgewerkt: ${msg}`,
    encryptFailed:
      "Het ID-nummer of BSN kon niet worden versleuteld, dus de privégegevens zijn niet bijgewerkt. Controleer PII_ENCRYPTION_KEY.",
  },
};

export default nl;
