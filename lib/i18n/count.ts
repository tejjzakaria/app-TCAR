/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { num } from "@/lib/dates";

// Helpers for writing message functions. English and Dutch both have just
// "one" and "other" plural forms.

/** "1 driver" / "3 drivers", the number in Dutch notation ("1.250 drivers"). */
export const count = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;

/** Just the word: n === 1 ? one : many. */
export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
