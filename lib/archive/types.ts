/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** What can be archived. */
export type ArchiveKind = "drivers" | "vehicles";

/**
 * A row the database left out, and why:
 *   amazon   - with Amazon (never archived)
 *   recent   - worked, used or planned in the last 30 days (detail: the last day)
 *   placed   - driver still placed (detail: partner · city)
 *   assigned - van still has a driver or depot (detail: who)
 * One row per reason, so a row can be listed more than once.
 */
export type Skipped = { id: string; name: string; why: "amazon" | "recent" | "placed" | "assigned"; detail: string | null };

export type ArchiveResult = { ok: true; archived: string[]; skipped: Skipped[] } | { ok: false; error: string };
export type RestoreResult = { ok: true; restored: number } | { ok: false; error: string };
