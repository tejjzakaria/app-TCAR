/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Sends the Supabase sign-in invite to someone already on the team list.
//
// The secret key this needs is provided by Supabase inside the function
// (SUPABASE_SERVICE_ROLE_KEY, or SUPABASE_SECRET_KEYS on the newer keys) and
// never leaves it: the app only calls this
// function with the signed-in user's own session.
//
// Who may call it: a signed-in team member with full access who entered their
// authenticator code (aal2). Who can be invited: active team members only.
//
// Deploy with JWT verification off (the caller is checked below, the same way):
//   supabase functions deploy invite-member --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** The claims of a token Supabase Auth has already verified. */
function claims(token: string): Record<string, unknown> {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), "=")));
  } catch {
    return {};
  }
}

/** Projects on the newer API keys get them as JSON in SUPABASE_SECRET_KEYS. */
function secretKey(): string | undefined {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as Record<string, string>;
    return keys.default ?? Object.values(keys)[0];
  } catch {
    return undefined;
  }
}

/** Escape LIKE wildcards so an email matches only itself (case ignored). */
const exact = (email: string) => email.replace(/[%_\\]/g, "\\$&");

/** Where the invite link may send people: the app's own landing page only. */
function landing(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return undefined;
    if (url.pathname !== "/auth/invite" || url.search || url.hash) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, error: "Use POST." });

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || secretKey();
  if (!url || !key) return json(500, { ok: false, error: "The invite function is not set up." });
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  // 1. The caller: a valid session with the authenticator code entered.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json(401, { ok: false, error: "Sign in first." });
  const { data: who, error: whoError } = await admin.auth.getUser(token);
  if (whoError || !who?.user?.email) return json(401, { ok: false, error: "Your session has ended. Sign in again." });
  if (claims(token).aal !== "aal2") return json(401, { ok: false, error: "Enter your authenticator code first." });

  // 2. ...who is an active team member with full access.
  const { data: me, error: meError } = await admin
    .from("team_members")
    .select("id")
    .ilike("email", exact(who.user.email))
    .eq("active", true)
    .eq("full_access", true)
    .limit(1);
  if (meError) return json(500, { ok: false, error: "Could not check your access." });
  if (!me?.length) return json(403, { ok: false, error: "Only people with full access can send invites." });

  // 3. The person to invite must be on the team list.
  let body: { email?: unknown; redirectTo?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, error: "Invalid request." });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 200) return json(400, { ok: false, error: "Enter a valid email address." });

  const { data: member, error: memberError } = await admin
    .from("team_members")
    .select("full_name")
    .ilike("email", exact(email))
    .eq("active", true)
    .limit(1);
  if (memberError) return json(500, { ok: false, error: "Could not check the team list." });
  if (!member?.length) return json(404, { ok: false, error: `${email} is not on the team list.` });

  // 4. Send the invite email.
  const { error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: landing(body.redirectTo),
    data: { full_name: member[0].full_name },
  });
  if (error) {
    const text = error.message.toLowerCase();
    if (error.code === "email_exists" || text.includes("already been registered"))
      return json(409, { ok: false, code: "exists", error: `${email} already has a sign-in account. They can sign in, or use "Forgot password".` });
    if (error.code === "email_address_not_authorized" || text.includes("not authorized"))
      return json(422, {
        ok: false,
        code: "smtp",
        error: "Supabase's built-in mailer only emails members of your Supabase organization. Set up your own mail server in Supabase (Authentication → Emails → SMTP Settings) to invite anyone.",
      });
    if (error.status === 429 || text.includes("rate limit"))
      return json(429, { ok: false, code: "rate", error: "Supabase is not sending more emails right now. Try again later." });
    return json(502, { ok: false, error: `Supabase could not send the invite: ${error.message}` });
  }

  return json(200, { ok: true });
});
