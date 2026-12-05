/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: The driver's weekly link (/w/…). Dutch is in ../nl/availability.ts with the same keys. */
const en = {
  pageTitle: "Your week",
  /** "Hi Jan" */
  hello: (name: string) => (name ? `Hi ${name}` : "Hi"),
  /** "Week 50 · Mon 7 – Sun 13 December 2026" */
  week: (n: number, range: string) => `Week ${n} · ${range}`,

  scheduleTitle: "Your schedule",
  notPlanned: "You are not planned this week.",
  notPublished: "Your schedule shows here once the office has made the planning.",
  changed: "Changed",
  cancelled: "Cancelled",
  van: "Van",
  route: "Route",

  askTitle: "Can you work these days?",
  askIntro: "Tap yes or no for each day. You can change it until the day starts.",
  yes: "Yes",
  no: "No",
  /** Shown on a day that has passed. */
  past: "Passed",
  noteLabel: "Anything the office should know? (optional)",
  notePlaceholder: "For example: only mornings on Friday",
  send: "Send",
  sending: "Sending…",
  sent: "Thanks! The office has your answer.",
  unsaved: "You have changes that are not sent yet.",
  /** "Sent Sat 5 Dec at 14:02" */
  answeredAt: (when: string) => `Last sent ${when}`,
  weekOver: "This week is over. You can no longer change your answer.",
  pickOne: "Tap yes or no for at least one day.",

  goneTitle: "This link no longer works",
  goneBody: "It may be old or replaced by a new one. Ask the office for your link for this week.",
  error: "Could not send. Check your connection and try again.",
  language: "Language",
};

export default en;
