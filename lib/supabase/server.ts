/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { may, readAccess, type Access, type AreaKey, type Level } from "@/lib/access";
import { SUPABASE_KEY, SUPABASE_URL, supabaseConfigured } from "./env";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * Reads the signed-in user's session from cookies, so every query runs as that
 * user and Row Level Security applies. Create one per request.
 */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The proxy refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

/** The signed-in team member, with what they may see and do (lib/access.ts). */
export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  initials: string;
  fullAccess: boolean;
  access: Access;
  /** Planning only for these depots; null for every depot. */
  planningDepots: string[] | null;
};

/**
 * The signed-in team member. Redirects to the sign-in page without a valid
 * session, and to /mfa when the authenticator code was not entered in this
 * session or the account is not on the team list. Use in every data loader and
 * server action. The database enforces the same rules (Row Level Security).
 */
export async function requireUser() {
  // Render per request (even when the build runs without Supabase keys), and
  // allow clock reads after this point: Supabase checks token expiry with
  // Date.now(), and loaders compute "today".
  await cookies();
  await io();
  if (!supabaseConfigured) redirect("/?setup=1");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) redirect("/");
  if (claims.aal !== "aal2") redirect("/mfa");

  // Permissions come from the team list, which only someone with full access can change.
  const { data: status } = await supabase.rpc("my_staff_access").maybeSingle<{
    on_team: boolean;
    full_access: boolean;
    access: unknown;
    full_name: string | null;
    planning_depots?: string[] | null;
  }>();
  if (!status?.on_team) redirect("/mfa");
  const email = typeof claims.email === "string" ? claims.email : "";
  const name = status.full_name || email.split("@")[0] || "Team member";
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((w: string) => w[0])
    .filter((c: string) => c === c.toUpperCase())
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const user: CurrentUser = {
    id: claims.sub,
    email,
    name,
    initials: initials || "TC",
    fullAccess: status.full_access,
    access: readAccess(status.access),
    planningDepots: !status.full_access && Array.isArray(status.planning_depots) ? status.planning_depots : null,
  };
  return { supabase, user };
}

/** requireUser, plus whether they reach this level in the area (full access always does). */
export async function requireAccess(area: AreaKey, level: Level = 1) {
  const ctx = await requireUser();
  return { ...ctx, allowed: may(ctx.user, area, level) };
}
