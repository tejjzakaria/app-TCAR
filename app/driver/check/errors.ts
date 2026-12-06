/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Messages } from "@/lib/i18n/messages";

type Errors = Messages<"driverApp">["check"]["errors"];
type DbError = { code?: string; message?: string } | null | undefined;

/** A database function's refusal, in words a driver understands. */
export function explain(error: DbError, t: Errors, plate = ""): string {
  if (!error) return t.unknown;
  const msg = error.message ?? "";
  if (/fetch|network|Failed to/i.test(msg) && !error.code) return t.network;
  switch (error.code) {
    case "P0002":
      if (/van check/i.test(msg)) return t.notYours;
      if (/know this van/i.test(msg)) return t.unknownVan(plate);
      if (/did not arrive/i.test(msg)) return t.upload;
      return t.notYours;
    case "55000":
      if (/settled/i.test(msg)) return t.settled;
      if (/Check the van/i.test(msg)) return t.photos;
      return t.clocked;
    case "22023":
      if (/number plate/i.test(msg)) return t.notPlate;
      if (/six photos/i.test(msg)) return t.photos;
      if (/Describe/i.test(msg)) return t.describe;
      if (/longer than/i.test(msg)) return t.breakTooLong;
      if (/break/i.test(msg)) return t.breakInvalid;
      return t.unknown;
    case "42501":
      return t.notYours;
    default:
      return t.unknown;
  }
}
