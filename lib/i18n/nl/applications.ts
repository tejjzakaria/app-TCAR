/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/applications";

/** Dutch: The Applications page. Same keys as ../en/applications.ts. */
const nl: typeof en = {
  tiles: {
    newThisWeek: "Nieuw deze week",
    invited: "Uitgenodigd voor intake",
    declined: "Afgewezen",
    thisMonth: "Deze maand",
  },
  statusTabs: "Status van de sollicitatie",
  sort: "Sorteren",
  sortNewest: "Nieuwste eerst",
  sortExperience: "Meeste ervaring",
  empty: {
    new: { title: "Geen nieuwe sollicitaties", text: "Nieuwe sollicitaties via de website verschijnen hier." },
    invited: { title: "Nog niemand uitgenodigd", text: "Sollicitanten die je uitnodigt voor een intake verschijnen hier." },
    declined: { title: "Geen afgewezen sollicitaties", text: "Sollicitaties die je afwijst verschijnen hier." },
  },
  licence: (lic: string) => `Rijbewijs ${lic}`,
  invite: "Uitnodigen voor intake",
  decline: "Afwijzen",
  moveBack: "Terugzetten als nieuw",
  invitedToIntake: "Uitgenodigd voor intake",
  errors: {
    invalidApplication: "Ongeldige sollicitatie.",
    invalidDecision: "Ongeldige beslissing.",
    saveFailed: "De beslissing kon niet worden opgeslagen. Probeer het opnieuw.",
    notFound: "Sollicitatie niet gevonden.",
    loadFailed: (msg: string) => `Sollicitaties konden niet worden geladen: ${msg}`,
  },
};

export default nl;
