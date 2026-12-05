/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Constants shared by the Settings view, its loader and its server actions.

export type NotifKey = "doc_expiry" | "new_applications" | "unfilled_shifts" | "overdue_invoices" | "daily_summary";

/** Notification settings, with the value used when the user has not chosen yet. */
export const NOTIFS: {
  key: NotifKey;
  title: string;
  text: string;
  def: boolean;
}[] = [
  {
    key: "doc_expiry",
    title: "Document expiry reminders",
    text: "Email me 30 days before a driver document expires",
    def: true,
  },
  {
    key: "new_applications",
    title: "New applications",
    text: "Notify me when someone applies through the website",
    def: true,
  },
  {
    key: "unfilled_shifts",
    title: "Unfilled shifts",
    text: "Alert me when a shift is still open 48 hours before it starts",
    def: true,
  },
  {
    key: "overdue_invoices",
    title: "Overdue invoices",
    text: "Email me the day an invoice becomes overdue",
    def: true,
  },
  {
    key: "daily_summary",
    title: "Daily summary",
    text: "A short email every morning at 07:30 with the day ahead",
    def: false,
  },
];

export const PAYMENT_TERMS = [14, 30] as const;
export type PaymentTerm = (typeof PAYMENT_TERMS)[number];
