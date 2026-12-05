/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: Shared controls: date field, pagination, select, dialogs, search, list kit. Dutch is in ../nl/ui.ts with the same keys. */
const en = {
  /** Select: shown when nothing is chosen. */
  choose: "Choose…",
  clearSearch: "Clear search",
  /** MonthPicker's label. */
  month: "Month",
  signOut: "Sign out",

  date: {
    placeholder: "DD-MM-YYYY",
    openCalendar: "Open calendar",
    closeCalendar: "Close calendar",
    choose: "Choose a date",
    outOfRange: "This date is out of range.",
    badFormat: "Use day-month-year, e.g. 14-03-1991.",
    prevMonth: "Previous month",
    nextMonth: "Next month",
    prevYear: "Previous year",
    nextYear: "Next year",
    earlierYears: "Earlier years",
    laterYears: "Later years",
  },

  pagination: {
    nothing: "Nothing to show",
    /** "Showing 1–25 of 335 drivers" (numbers already formatted; noun may be empty). */
    showing: (from: string, to: string, total: string, noun: string) => `Showing ${from}–${to} of ${total}${noun ? ` ${noun}` : ""}`,
    rowsPerPage: "Rows per page",
    pageOf: (page: string, pages: string) => `Page ${page} of ${pages}`,
  },
};

export default en;
