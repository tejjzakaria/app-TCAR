/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/ui";

/** Dutch: Shared controls: date field, pagination, select, dialogs, search, list kit. Same keys as ../en/ui.ts. */
const nl: typeof en = {
  choose: "Kies…",
  clearSearch: "Zoekopdracht wissen",
  month: "Maand",
  signOut: "Uitloggen",

  date: {
    placeholder: "DD-MM-JJJJ",
    openCalendar: "Kalender openen",
    closeCalendar: "Kalender sluiten",
    choose: "Kies een datum",
    outOfRange: "Deze datum valt buiten het bereik.",
    badFormat: "Gebruik dag-maand-jaar, bijv. 14-03-1991.",
    prevMonth: "Vorige maand",
    nextMonth: "Volgende maand",
    prevYear: "Vorig jaar",
    nextYear: "Volgend jaar",
    earlierYears: "Eerdere jaren",
    laterYears: "Latere jaren",
  },

  pagination: {
    nothing: "Niets om te tonen",
    showing: (from, to, total, noun) => `${from}–${to} van ${total}${noun ? ` ${noun}` : ""}`,
    rowsPerPage: "Rijen per pagina",
    pageOf: (page, pages) => `Pagina ${page} van ${pages}`,
  },
};

export default nl;
