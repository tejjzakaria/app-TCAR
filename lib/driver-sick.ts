/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** A sick report as the driver app shows it. Shared by the server loader and the client screen. */

export const SICK_BACK = ["unsure", "next_day", "days", "week"] as const;
export type SickBack = (typeof SICK_BACK)[number];

export type DriverSick = {
  id: string;
  startsOn: string;
  back: SickBack;
  backOn: string | null;
  note: string | null;
  callback: boolean;
  createdAt: string;
  handled: boolean;
  /** Within two hours and not handled by the office yet. */
  canUndo: boolean;
  /** Someone said they're better: backOn is then the first day they work again. */
  recovered: boolean;
  /** The office said so, not the driver. */
  recoveredByOffice: boolean;
  /** They can still say they're better. */
  canRecover: boolean;
  /** The planned shifts it cancelled. */
  released: { day: string; route: string | null; depot: string }[];
};
