/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/availability";

/** Dutch: The driver's weekly link (/w/…). Same keys as ../en/availability.ts. */
const nl: typeof en = {
  pageTitle: "Jouw week",
  hello: (name) => (name ? `Hoi ${name}` : "Hoi"),
  week: (n, range) => `Week ${n} · ${range}`,

  scheduleTitle: "Jouw rooster",
  notPlanned: "Je bent deze week niet ingepland.",
  notPublished: "Je rooster staat hier zodra kantoor de planning heeft gemaakt.",
  changed: "Gewijzigd",
  cancelled: "Vervallen",
  van: "Bus",
  route: "Route",

  askTitle: "Kun je deze dagen werken?",
  askIntro: "Tik per dag op ja of nee. Je kunt het wijzigen tot de dag begint.",
  yes: "Ja",
  no: "Nee",
  past: "Voorbij",
  noteLabel: "Moet kantoor nog iets weten? (niet verplicht)",
  notePlaceholder: "Bijvoorbeeld: vrijdag alleen 's ochtends",
  send: "Versturen",
  sending: "Versturen…",
  sent: "Bedankt! Kantoor heeft je antwoord.",
  unsaved: "Je hebt wijzigingen die nog niet verstuurd zijn.",
  answeredAt: (when) => `Laatst verstuurd ${when}`,
  weekOver: "Deze week is voorbij. Je kunt je antwoord niet meer wijzigen.",
  pickOne: "Tik bij minstens één dag op ja of nee.",

  goneTitle: "Deze link werkt niet meer",
  goneBody: "Hij is misschien oud of vervangen door een nieuwe. Vraag kantoor om je link voor deze week.",
  error: "Versturen is niet gelukt. Controleer je verbinding en probeer het opnieuw.",
  language: "Taal",
};

export default nl;
