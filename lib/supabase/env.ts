/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Public Supabase settings for this environment: .env.local in local dev
// (pointing at the staging project), Vercel environment variables when
// deployed (Preview = staging, Production = production). See .env.example
// and docs/environments.md.
// The publishable (anon) key is safe in the browser: Row Level Security
// in the database decides what each signed-in user may read or change.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

// The driver app (/driver) keeps its own session cookie, apart from the
// portal's: a planner who opens the driver app in the same browser stays
// signed in to the portal, and the two sessions never mix.
export const DRIVER_COOKIE = "sb-tc-driver";
