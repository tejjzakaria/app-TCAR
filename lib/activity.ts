/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Things the database cannot see by itself, recorded in the activity log.
 * Every change to data is logged by the database already.
 */
export type ActivityEvent = "signed_in" | "signed_out" | "mfa_enrolled" | "mfa_failed" | "password_changed" | "opened_file";

/**
 * Records an event for the Logs page. Never throws and never blocks the action
 * it describes: a failed log write must not stop someone signing out.
 */
export async function logEvent(
  supabase: SupabaseClient,
  event: ActivityEvent,
  subject?: string | null,
  details?: Record<string, string | number | boolean | null>,
): Promise<void> {
  try {
    await supabase.rpc("log_event", { event, subject: subject ?? null, details: details ?? null });
  } catch {
    // Logging is best effort from the browser; data changes are logged by the database.
  }
}
