/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { DriverBreak, DriverCheck, DriverPlan, DriverTodayShift } from "@/lib/supabase/driver";
import { PHOTO_KINDS, type PhotoKind } from "@/lib/van-check";

/**
 * The steps of a shift in the driver app, in order: the van check (QR scan,
 * photos, damage question: each only when today's rules ask it), clocking in,
 * the break, the FedEx timecard, clocking out.
 */
export type StepKey = "qr" | "photos" | "damage" | "clockIn" | "break" | "timecard" | "clockOut";

/**
 * done; now: the one to do; running: started, not finished (a break); todo:
 * later; optional: may be done now, but the steps go on without it (the break).
 */
export type StepState = "done" | "now" | "running" | "todo" | "optional";

export type ShiftStep = { key: StepKey; state: StepState };

/** A break is due after this long clocked in without one (the Working Hours Act's 5½ hours). */
export const BREAK_AFTER_MIN = 330;

/** The photo kinds today's check asks, in the order the app takes them. */
export function askedPhotos(plan: DriverPlan, check: DriverCheck | null): PhotoKind[] {
  const items = check ? check.items : (Object.keys(plan) as string[]);
  return PHOTO_KINDS.filter((k) => items.includes(k));
}

/** Whether today's check asks the damage question. */
export function asksDamage(plan: DriverPlan, check: DriverCheck | null): boolean {
  return check ? check.items.includes("damage") : "damage" in plan;
}

/** Whether today's check asks the QR scan (before the check is there: by the plan). */
export function asksQr(plan: DriverPlan, check: DriverCheck | null): boolean {
  return check ? check.method === "qr" || check.items.includes("qr") : "qr" in plan;
}

export const openBreak = (breaks: DriverBreak[] | null | undefined) => breaks?.find((b) => !b.end) ?? null;

/** Minutes of the breaks so far (a running one until `now`). */
export function breakMinutes(breaks: DriverBreak[], now: number): number {
  const ms = breaks.reduce((sum, b) => sum + Math.max(0, (b.end ? new Date(b.end).getTime() : now) - new Date(b.start).getTime()), 0);
  return Math.round(ms / 60000);
}

/** The shift's steps and where the driver is. */
export function shiftSteps(s: DriverTodayShift): ShiftStep[] {
  const c = s.check;
  const clock = s.clock;
  const photos = askedPhotos(s.plan, c);
  const keys: StepKey[] = [
    ...(asksQr(s.plan, c) ? (["qr"] as const) : []),
    ...(photos.length ? (["photos"] as const) : []),
    ...(asksDamage(s.plan, c) ? (["damage"] as const) : []),
    "clockIn",
    // The break buttons need migration 20261209170000; until then the break is entered at clock-out.
    ...(!clock || clock.breaks ? (["break"] as const) : []),
    ...(s.timecard.needed ? (["timecard"] as const) : []),
    "clockOut",
  ];
  const checkDone = Boolean(c?.completedAt) || Boolean(clock);
  const done: Record<StepKey, boolean> = {
    qr: checkDone || (c !== null && c.method === "qr"),
    photos: checkDone || (c !== null && photos.every((k) => c.photos.includes(k))),
    damage: checkDone,
    clockIn: Boolean(clock),
    // Optional: done once one is taken (or the shift is over).
    break: Boolean(clock?.out) || Boolean(clock?.breaks?.length && !openBreak(clock.breaks)),
    timecard: Boolean(s.timecard.at),
    clockOut: Boolean(clock?.out),
  };
  let found = false;
  return keys.map((key) => {
    if (key === "break" && clock && !clock.out && openBreak(clock.breaks)) {
      found = true;
      return { key, state: "running" };
    }
    if (done[key]) return { key, state: "done" };
    // The break never holds up the steps after it: while clocked in it can be
    // taken any time; before clocking in it waits.
    if (key === "break") return { key, state: clock ? "optional" : "todo" };
    if (found) return { key, state: "todo" };
    found = true;
    return { key, state: "now" };
  });
}
