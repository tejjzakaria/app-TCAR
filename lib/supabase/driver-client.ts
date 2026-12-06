/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DRIVER_COOKIE, SUPABASE_KEY, SUPABASE_URL } from "./env";

let client: SupabaseClient | null = null;

/**
 * Supabase client for the driver app's Client Components (sign-in, sign-out).
 * Its own instance and cookie: @supabase/ssr shares one browser client by
 * default, which would be the portal's.
 */
export function createDriverBrowserClient(): SupabaseClient {
  client ??= createBrowserClient(SUPABASE_URL, SUPABASE_KEY, {
    cookieOptions: { name: DRIVER_COOKIE },
    isSingleton: false,
  });
  return client;
}
