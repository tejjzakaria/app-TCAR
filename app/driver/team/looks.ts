/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { ShiftState } from "@/lib/driver-team";

/** Badge colours per state: background and text. */
export const STATE_LOOK: Record<ShiftState, { bg: string; fg: string }> = {
  planned: { bg: "var(--field)", fg: "var(--text2)" },
  notStarted: { bg: "var(--field)", fg: "var(--text2)" },
  late: { bg: "var(--crit-bg)", fg: "var(--crit)" },
  checking: { bg: "var(--info-bg)", fg: "var(--info)" },
  checked: { bg: "var(--info-bg)", fg: "var(--info)" },
  working: { bg: "var(--ok-bg)", fg: "var(--ok)" },
  done: { bg: "var(--field)", fg: "var(--muted)" },
  missed: { bg: "var(--crit-bg)", fg: "var(--crit)" },
  noShow: { bg: "var(--crit-bg)", fg: "var(--crit)" },
  sick: { bg: "var(--warn-bg)", fg: "var(--warn)" },
  leave: { bg: "var(--info-bg)", fg: "var(--info)" },
  cancelled: { bg: "var(--field)", fg: "var(--muted)" },
};
