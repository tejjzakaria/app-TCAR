/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** Types shared by the top bar's bell and profile menus and their server actions. */

import type { Permissions } from "@/lib/access";

export type NotificationKind = "doc" | "application" | "shift" | "invoice" | "flags";

export type AppNotification = {
  /** Stable while the thing it is about stays the same, e.g. "doc:<id>:2026-12-31". */
  key: string;
  kind: NotificationKind;
  title: string;
  body: string;
  href: string;
  /** When it became something to act on, for ordering and "2 hours ago". */
  at: string;
  tone: "crit" | "warn" | "info";
  read: boolean;
};

export type ShellUser = { name: string; initials: string; email: string } & Permissions;

export type ShellData = {
  user: ShellUser;
  notifications: AppNotification[];
  /** False until the notification_reads table exists: read state cannot be saved yet. */
  canMarkRead: boolean;
};

export const KIND_LABEL: Record<NotificationKind, string> = {
  doc: "Documents",
  application: "Applications",
  shift: "Shifts",
  invoice: "Invoices",
  flags: "Review flags",
};
