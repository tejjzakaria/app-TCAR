/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: The Deductions page. Dutch is in ../nl/deductions.ts with the same keys. */
const en = {
  noAccess: "You have no access to deductions",
  noAccessBody: "Fines and damage passed on to drivers are pay data. Someone with full access can give you access in Settings → Team.",
  colDate: "Date",
  colDriver: "Driver",
  colKind: "Kind",
  colWhat: "What happened",
  reference: (ref: string) => `Ref. ${ref}`,
  colAmount: "Amount",
  /** Under the amount of a fine with the administration fee, e.g. "€120.00 fine + €35.00 admin fee". */
  withFee: (fine: string, fee: string) => `${fine} fine + ${fee} admin fee`,
  csvFine: "Fine amount",
  csvAdminFee: "Admin fee (excl. VAT)",
  csvTotal: "Total",
  colDeducted: "Deducted",
  colOpen: "Still open",
  colStatus: "Status",
  colCharges: "Charges",
  colLast: "Last one",
  emptyTitle: "No fines or damage yet",
  emptyText: "Fines, damage and other charges passed on to drivers show up here.",
  nothingMatches: "Nothing matches",
  tryAnother: "Try another name or reference, or clear the filters.",
  clearSearchFilters: "Clear search and filters",
  total: (filtered: boolean): string => (filtered ? "Total for these filters" : "Total"),
  stillToDeduct: "Still to deduct",
  openCharges: "Open charges",
  deductedIn: (year: number) => `Deducted from pay in ${year}`,
  driversOpen: "Drivers with something open",
  tabCharges: "Charges",
  tabDrivers: "Per driver",
  search: "Search deductions",
  searchPlaceholder: "Driver, plate, reference…",
  status: "Status",
  stillOpen: "Still open",
  paidOff: "Paid off or waived",
  exactStatus: "Exact status",
  kind: "Kind",
  year: "Year",
  chargesNoun: { one: "charge", many: "charges" },
  driversNoun: { one: "driver", many: "drivers" },
};

export default en;
