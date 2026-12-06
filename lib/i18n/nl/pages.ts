/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/pages";

/** Dutch: each page's eyebrow, heading and tab title, and the no-access message. Same keys as ../en/pages.ts. */
const nl: typeof en = {
  app: {
    dashboard: { eyebrow: "VANDAAG", heading: "Dashboard" },
    drivers: { eyebrow: "MENSEN", heading: "Chauffeurs" },
    driver: { eyebrow: "MENSEN", heading: "Chauffeursprofiel" },
    applications: { eyebrow: "MENSEN", heading: "Sollicitaties" },
    documents: { eyebrow: "ADMINISTRATIE", heading: "Documenten" },
    leave: { eyebrow: "MENSEN", heading: "Verlof" },
    planning: { eyebrow: "WERK", heading: "Planning" },
    placements: { eyebrow: "WERK", heading: "Plaatsingen" },
    partners: { eyebrow: "WERK", heading: "Partners" },
    fleet: { eyebrow: "WERK", heading: "Wagenpark" },
    hours: { eyebrow: "ADMINISTRATIE", heading: "Uren" },
    partnerWork: { eyebrow: "ADMINISTRATIE", heading: "Partnerwerk" },
    invoicing: { eyebrow: "ADMINISTRATIE", heading: "Facturatie" },
    deductions: { eyebrow: "ADMINISTRATIE", heading: "Inhoudingen" },
    payroll: { eyebrow: "ADMINISTRATIE", heading: "Salaris" },
    bank: { eyebrow: "ADMINISTRATIE", heading: "Bank" },
    logs: { eyebrow: "INZICHTEN", heading: "Logboek" },
    settings: { eyebrow: "ACCOUNT", heading: "Instellingen" },
  },
  signIn: "Inloggen",
  mfa: "Tweestapsverificatie",
  resetPassword: "Nieuw wachtwoord",
  noAccessTitle: (area) => `Je hebt geen toegang tot ${area}`,
  noAccessBody: "Iemand met volledige toegang kan je toegang geven via Instellingen → Team.",
};

export default nl;
