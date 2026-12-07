/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: The Bank page. Dutch is in ../nl/bank.ts with the same keys. */
const en = {
  noAccess: "You have no access to the bank",
  noAccessBody: "Bank transactions are financial data. Someone with full access can give you access in Settings → Team.",
  couldNotLoadMonths: (msg: string) => `Could not load months: ${msg}`,
  emptyTitle: "No bank transactions yet",
  emptyText: "Transactions from the bank export show up here after the spreadsheet import.",
  colDate: "Date",
  valueDate: (date: string) => `Value date ${date}`,
  colAccount: "Account",
  colDescription: "Description",
  colPartner: "Partner",
  colAmount: "Amount",
  colBalanceAfter: "Balance after",
  // The CSV export of ticked transactions.
  csvValueDate: "Value date",
  csvCurrency: "Currency",
  csvInvoice: "Invoice",
  /** "week to 6 Dec 2026" under the partner */
  weekTo: (date: string) => `week to ${date}`,
  invoice: (number: string) => `invoice ${number}`,
  /** "Money in, November 2026" */
  moneyInMonth: (month: string) => `Money in, ${month}`,
  moneyOut: "Money out",
  net: "Net",
  balanceAtEnd: (accounts: number) => (accounts > 1 ? `Balance at month end (${accounts} accounts)` : "Balance at month end"),
  search: "Search transactions",
  searchPlaceholder: "Description, amount, invoice…",
  show: "Show",
  inAndOut: "In and out",
  moneyIn: "Money in",
  notMatched: "Not matched",
  /** "No transactions in November 2026" */
  noneInMonth: (month: string) => `No transactions in ${month}`,
  pickAnother: "Pick another month.",
  nothingMatches: "Nothing matches",
  tryAnother: "Try another description or amount, or clear the filters.",
  clearSearchFilters: "Clear search and filters",
  total: (filtered: boolean): string => (filtered ? "Total for these filters" : "Total"),
  noun: { one: "transaction", many: "transactions" },
};

export default en;
