/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Constants shared by the Settings view, its loader and its server actions.

export type NotifKey = "doc_expiry" | "new_applications" | "unfilled_shifts" | "overdue_invoices" | "daily_summary";

/** Notification settings, with the value used when the user has not chosen yet. Labels: settings messages, `notifs[key]`. */
export const NOTIFS: {
  key: NotifKey;
  def: boolean;
}[] = [
  {
    key: "doc_expiry",
    def: true,
  },
  {
    key: "new_applications",
    def: true,
  },
  {
    key: "unfilled_shifts",
    def: true,
  },
  {
    key: "overdue_invoices",
    def: true,
  },
  {
    key: "daily_summary",
    def: false,
  },
];

export const PAYMENT_TERMS = [14, 30] as const;
export type PaymentTerm = (typeof PAYMENT_TERMS)[number];
