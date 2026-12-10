/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Messages } from "@/lib/i18n/messages";
import { showPlate } from "@/lib/van-check";

type Errors = Messages<"driverApp">["check"]["errors"];
type DbError = { code?: string; message?: string; details?: string | null; hint?: string | null } | null | undefined;

/** A database function's refusal, in words a driver understands. */
export function explain(error: DbError, t: Errors): string {
  if (!error) return t.unknown;
  const msg = error.message ?? "";
  if (/fetch|network|Failed to/i.test(msg) && !error.code) return t.network;
  switch (error.code) {
    case "P0002":
      if (/van check/i.test(msg)) return t.notYours;
      if (/does not belong to a van/i.test(msg)) return t.unknownQr;
      if (/old sticker/i.test(msg)) return t.oldSticker;
      if (/no longer in use/i.test(msg)) return t.vanRetired;
      if (/did not arrive/i.test(msg)) return t.upload;
      return t.notYours;
    case "P0001":
      // The scanned van in the detail, the planned one in the hint.
      if (/not the van planned/i.test(msg)) return t.wrongVan(showPlate(error.details ?? ""), showPlate(error.hint ?? ""));
      if (/off the road/i.test(msg)) return t.switchOffRoad(showPlate(error.details ?? ""));
      return t.unknown;
    case "23505":
      // Two taps at once on two shifts: the database keeps one clocked in.
      return t.otherShift("");
    case "55000":
      if (/other shift first/i.test(msg)) return t.otherShift(error.hint ?? "");
      if (/planned van changed/i.test(msg)) return t.vanChanged(showPlate(error.hint ?? ""));
      if (/settled/i.test(msg)) return t.settled;
      if (/automatically/i.test(msg)) return t.autoOut;
      if (/timecard first/i.test(msg)) return t.timecardFirst;
      if (/timecard is already sent/i.test(msg)) return t.timecardSent;
      if (/timecard in the app/i.test(msg)) return t.timecardLate;
      if (/Check the van/i.test(msg)) return t.photos;
      if (/break has already started/i.test(msg)) return t.breakStarted;
      if (/No break has started/i.test(msg)) return t.noBreak;
      if (/Not clocked in/i.test(msg)) return t.notClocked;
      return t.clocked;
    case "22023":
      if (/van QR code/i.test(msg)) return t.notQr;
      if (/Scan the QR code/i.test(msg)) return t.qrOnly;
      if (/six photos|photos first/i.test(msg)) return t.photos;
      if (/Too many breaks/i.test(msg)) return t.tooManyBreaks;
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
