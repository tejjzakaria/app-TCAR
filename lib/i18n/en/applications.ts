/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: The Applications page. Dutch is in ../nl/applications.ts with the same keys. */
const en = {
  tiles: {
    newThisWeek: "New this week",
    invited: "Invited to intake",
    declined: "Declined",
    thisMonth: "This month",
  },
  statusTabs: "Application status",
  sort: "Sort",
  sortNewest: "Newest first",
  sortExperience: "Most experience",
  empty: {
    new: { title: "No new applications", text: "New applications from the website show up here." },
    invited: { title: "No one invited yet", text: "Applicants you invite to an intake show up here." },
    declined: { title: "No declined applications", text: "Applications you decline show up here." },
  },
  /** Chip with the licence categories: "Licence C, CE". */
  licence: (lic: string) => `Licence ${lic}`,
  invite: "Invite to intake",
  decline: "Decline",
  moveBack: "Move back to New",
  invitedToIntake: "Invited to intake",
  errors: {
    invalidApplication: "Invalid application.",
    invalidDecision: "Invalid decision.",
    saveFailed: "Could not save the decision. Try again.",
    notFound: "Application not found.",
    loadFailed: (msg: string) => `Could not load applications: ${msg}`,
  },
};

export default en;
