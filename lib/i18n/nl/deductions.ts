/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/deductions";

/** Dutch: The Deductions page. Same keys as ../en/deductions.ts. */
const nl: typeof en = {
  noAccess: "Je hebt geen toegang tot inhoudingen",
  noAccessBody:
    "Boetes en schade die aan chauffeurs worden doorberekend, zijn loongegevens. Iemand met volledige toegang kan je toegang geven via Instellingen → Team.",
  colDate: "Datum",
  colDriver: "Chauffeur",
  colKind: "Soort",
  colWhat: "Wat er gebeurde",
  reference: (ref) => `Kenmerk ${ref}`,
  colAmount: "Bedrag",
  withFee: (fine, fee) => `${fine} boete + ${fee} administratiekosten`,
  csvFine: "Boetebedrag",
  csvAdminFee: "Administratiekosten (excl. btw)",
  csvTotal: "Totaal",
  colDeducted: "Ingehouden",
  colOpen: "Nog open",
  colStatus: "Status",
  colCharges: "Posten",
  colLast: "Laatste",
  emptyTitle: "Nog geen boetes of schade",
  emptyText: "Boetes, schade en andere kosten die aan chauffeurs worden doorberekend, verschijnen hier.",
  nothingMatches: "Geen resultaten",
  tryAnother: "Probeer een andere naam of een ander kenmerk, of wis de filters.",
  clearSearchFilters: "Zoekopdracht en filters wissen",
  total: (filtered) => (filtered ? "Totaal voor deze filters" : "Totaal"),
  stillToDeduct: "Nog in te houden",
  openCharges: "Openstaande posten",
  deductedIn: (year) => `Ingehouden op loon in ${year}`,
  driversOpen: "Chauffeurs met iets openstaand",
  tabCharges: "Posten",
  tabDrivers: "Per chauffeur",
  search: "Inhoudingen zoeken",
  searchPlaceholder: "Chauffeur, kenteken, kenmerk…",
  status: "Status",
  stillOpen: "Nog open",
  paidOff: "Afbetaald of kwijtgescholden",
  exactStatus: "Exacte status",
  kind: "Soort",
  year: "Jaar",
  chargesNoun: { one: "post", many: "posten" },
  driversNoun: { one: "chauffeur", many: "chauffeurs" },
};

export default nl;
