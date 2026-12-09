/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: the app frame (sidebar, top bar, profile and notification menus, language switch). Dutch is in ../nl/nav.ts with the same keys. */
const en = {
  managementPortal: "MANAGEMENT PORTAL",
  homeLink: "Team Cargo dashboard",
  mainNav: "Main",
  /** Sidebar section headings. */
  groups: { OVERVIEW: "OVERVIEW", PEOPLE: "PEOPLE", OPERATIONS: "OPERATIONS", FINANCE: "FINANCE", SYSTEM: "SYSTEM" },
  /** Sidebar links, by path. */
  links: {
    "/dashboard": "Dashboard",
    "/drivers": "Drivers",
    "/applications": "Applications",
    "/documents": "Documents",
    "/leave": "Leave",
    "/planning": "Planning",
    "/placements": "Placements",
    "/partners": "Partners",
    "/fleet": "Fleet",
    "/hours": "Hours",
    "/partner-work": "Partner work",
    "/invoicing": "Invoicing",
    "/deductions": "Deductions",
    "/payroll": "Payroll",
    "/bank": "Bank",
    "/logs": "Logs",
    "/settings": "Settings",
  },
  // Top bar
  search: "Search",
  searchPlaceholder: "Search or jump to…",
  quickAdd: "Quick add",
  quickAddCaps: "QUICK ADD",
  closeMenu: "Close menu",
  openNav: "Open menu",
  closeNav: "Close menu",
  addDriver: "Add driver",
  addDriverHint: "Fill in by hand or from a licence or ID",
  uploadDocument: "Upload document",
  uploadDocumentHint: "Driver scans or a traffic fine, matched for you",
  // Profile menu
  account: "Account",
  accountOf: (name: string) => `Account: ${name}`,
  settings: "Settings",
  notificationSettings: "Notification settings",
  activityLog: "Activity log",
  themeCaps: "THEME",
  theme: "Theme",
  light: "Light",
  dark: "Dark",
  system: "System",
  languageCaps: "LANGUAGE",
  language: "Language",
  signOut: "Sign out",
  signingOut: "Signing out…",
  // Refresh button
  refresh: "Refresh this page's data",
  refreshing: "Refreshing…",
  // Notifications menu
  notifications: "Notifications",
  notificationsUnread: (n: number) => `Notifications, ${n} unread`,
  markAllRead: "Mark all as read",
  show: "Show",
  allCount: (n: number) => (n ? `All (${n})` : "All"),
  unreadCount: (n: number) => (n ? `Unread (${n})` : "Unread"),
  caughtUp: "You’re all caught up",
  nothingUnread: "Nothing unread.",
  nothingNeeded: "Nothing needs your attention right now.",
  unread: "Unread",
  markRead: "Mark as read",
  markUnread: "Mark as unread",
  markReadOf: (title: string) => `Mark as read: ${title}`,
  markUnreadOf: (title: string) => `Mark as unread: ${title}`,
  cantSaveRead: "Read and unread can’t be saved yet.",
  updatesEvery: "Updates every two minutes.",
  kinds: { doc: "Documents", application: "Applications", shift: "Shifts", invoice: "Invoices", flags: "Review flags", sick: "Sick", docSent: "Sent by driver", vanCheck: "Van checks", leave: "Leave", swap: "Swap", fineDispute: "Fines", mfaReset: "Two-step sign-in" },
  // Toasts
  dismiss: "Dismiss",
};

export default en;
