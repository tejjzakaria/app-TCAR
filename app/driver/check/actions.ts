"use server";

/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { createDriverClient } from "@/lib/supabase/driver";
import { readPlate, type PlateResult } from "@/lib/van-check-plate";

/** About 1.3 MB of JPEG as base64; the app sends far less (a 1280 px frame). */
const MAX_BASE64 = 1_800_000;

/**
 * Reads the number plate in a camera frame. Only for a signed-in driver who
 * still works with us: the photo goes to OpenAI, so nobody else may send one.
 */
export async function readPlateAction(jpegBase64: string): Promise<PlateResult | { ok: false; reason: "denied" | "size" }> {
  const supabase = await createDriverClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return { ok: false, reason: "denied" };
  const { data: me } = await supabase.rpc("driver_me");
  if (!me) return { ok: false, reason: "denied" };

  if (typeof jpegBase64 !== "string" || jpegBase64.length > MAX_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(jpegBase64)) {
    return { ok: false, reason: "size" };
  }
  return readPlate(jpegBase64);
}
