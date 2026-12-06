/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * English: each page's eyebrow and heading (also its browser-tab title), and
 * the no-access message. Dutch is in ../nl/pages.ts with the same keys.
 */
const en = {
  app: {
    dashboard: { eyebrow: "TODAY", heading: "Dashboard" },
    drivers: { eyebrow: "PEOPLE", heading: "Drivers" },
    driver: { eyebrow: "PEOPLE", heading: "Driver profile" },
    applications: { eyebrow: "PEOPLE", heading: "Applications" },
    documents: { eyebrow: "ADMIN", heading: "Documents" },
    leave: { eyebrow: "PEOPLE", heading: "Leave" },
    planning: { eyebrow: "WORK", heading: "Planning" },
    placements: { eyebrow: "WORK", heading: "Placements" },
    partners: { eyebrow: "WORK", heading: "Partners" },
    fleet: { eyebrow: "WORK", heading: "Fleet" },
    hours: { eyebrow: "ADMIN", heading: "Hours" },
    partnerWork: { eyebrow: "ADMIN", heading: "Partner work" },
    invoicing: { eyebrow: "ADMIN", heading: "Invoicing" },
    deductions: { eyebrow: "ADMIN", heading: "Deductions" },
    payroll: { eyebrow: "ADMIN", heading: "Payroll" },
    bank: { eyebrow: "ADMIN", heading: "Bank" },
    logs: { eyebrow: "INSIGHTS", heading: "Logs" },
    settings: { eyebrow: "ACCOUNT", heading: "Settings" },
  },
  signIn: "Sign in",
  mfa: "Two-step sign-in",
  resetPassword: "New password",
  noAccessTitle: (area: string) => `You have no access to ${area}`,
  noAccessBody: "Someone with full access can give you access in Settings → Team.",
};

export default en;
