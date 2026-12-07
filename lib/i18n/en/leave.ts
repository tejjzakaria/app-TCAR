/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: The Leave page. Dutch is in ../nl/leave.ts with the same keys. */
const en = {
  noAccessTitle: "You have no access to leave balances",
  noAccessBody: "Holiday and ATV hours are pay data. Someone with full access can give you access in Settings → Team.",
  /** Tooltip on the entitled hours. */
  entitledTitle: (entitled: string, carried: string, adjusted: string) =>
    `${entitled} h entitled, ${carried} h carried over, ${adjusted} h adjusted`,
  /** One tooltip line on the hours taken: "Mar: 16 h". */
  monthHours: (month: string, hours: string) => `${month}: ${hours} h`,
  editHoliday: "Edit holiday balance",
  editAtv: "Edit ATV balance",
  columns: {
    driver: "Driver",
    status: "Status",
    holidayEntitled: "Holiday entitled",
    taken: "Taken",
    holidayLeft: "Holiday left",
    atvEntitled: "ATV entitled",
    atvLeft: "ATV left",
  },
  tiles: {
    withBalance: (year: string) => `Drivers with a balance in ${year}`,
    holidayLeft: "Holiday hours left",
    atvLeft: "ATV hours left",
    over: "Drivers over their balance",
  },
  year: "Year",
  // The CSV export of ticked rows.
  csvHolidayTaken: "Holiday taken",
  csvAtvTaken: "ATV taken",
  search: "Search leave",
  searchPlaceholder: "Driver…",
  show: "Show",
  filter: {
    all: "Everyone",
    working: "Working now",
    over: "Over their balance",
    unused: "No holiday taken yet",
  },
  emptyTitle: "No leave balances yet",
  emptyText: "Holiday and ATV balances from payroll show up here.",
  noMatchTitle: "Nothing matches",
  noMatchText: "Try another name, or clear the filters.",
  clearAll: "Clear search and filters",
  /** Pagination: "Showing 1–25 of 80 drivers". */
  pager: { one: "driver", many: "drivers" },
  footerNote: " · Hours. Hover a number for the details.",
};

export default en;
