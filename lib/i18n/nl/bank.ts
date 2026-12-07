/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/bank";

/** Dutch: The Bank page. Same keys as ../en/bank.ts. */
const nl: typeof en = {
  noAccess: "Je hebt geen toegang tot de bank",
  noAccessBody: "Banktransacties zijn financiële gegevens. Iemand met volledige toegang kan je toegang geven via Instellingen → Team.",
  couldNotLoadMonths: (msg) => `Maanden konden niet worden geladen: ${msg}`,
  emptyTitle: "Nog geen banktransacties",
  emptyText: "Transacties uit de bankexport verschijnen hier na de spreadsheetimport.",
  colDate: "Datum",
  valueDate: (date) => `Valutadatum ${date}`,
  colAccount: "Rekening",
  colDescription: "Omschrijving",
  colPartner: "Partner",
  colAmount: "Bedrag",
  colBalanceAfter: "Saldo na",
  csvValueDate: "Valutadatum",
  csvCurrency: "Valuta",
  csvInvoice: "Factuur",
  weekTo: (date) => `week tot ${date}`,
  invoice: (number) => `factuur ${number}`,
  moneyInMonth: (month) => `Bijgeschreven, ${month}`,
  moneyOut: "Afgeschreven",
  net: "Netto",
  balanceAtEnd: (accounts) => (accounts > 1 ? `Saldo aan het einde van de maand (${accounts} rekeningen)` : "Saldo aan het einde van de maand"),
  search: "Transacties zoeken",
  searchPlaceholder: "Omschrijving, bedrag, factuur…",
  show: "Tonen",
  inAndOut: "Bij en af",
  moneyIn: "Bijgeschreven",
  notMatched: "Niet gekoppeld",
  noneInMonth: (month) => `Geen transacties in ${month}`,
  pickAnother: "Kies een andere maand.",
  nothingMatches: "Geen resultaten",
  tryAnother: "Probeer een andere omschrijving of een ander bedrag, of wis de filters.",
  clearSearchFilters: "Zoekopdracht en filters wissen",
  total: (filtered) => (filtered ? "Totaal voor deze filters" : "Totaal"),
  noun: { one: "transactie", many: "transacties" },
};

export default nl;
