/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Gives a driver access to the driver app, or takes it away.
//
//   action "save":    makes the driver's login (email + password), or changes
//                     its email and/or password. The password is set by the
//                     office and passed on to the driver; it is never stored
//                     anywhere but in Supabase Auth.
//   action "revoke":  unlinks the account and deletes it, which ends every
//                     session on every phone.
//
// Who may call it: a team member with Drivers "edit" who entered their
// authenticator code (aal2). The checks and the link itself run as the caller
// (their session, so Row Level Security and the activity log apply). Only
// making, changing and deleting the account uses the secret key, which
// Supabase provides inside the function (SUPABASE_SERVICE_ROLE_KEY or
// SUPABASE_SECRET_KEYS) and which never leaves it.
//
// No email goes out: the account is made already confirmed.
//
// Deploy with JWT verification off (the caller is checked below):
//   supabase functions deploy invite-driver --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** The same rule as the portal's form: 8 to 72 characters (bcrypt reads 72 bytes at most). */
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72;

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

function fromJsonEnv(name: string): string | undefined {
  try {
    const keys = JSON.parse(Deno.env.get(name) ?? "{}") as Record<string, string>;
    return keys.default ?? Object.values(keys)[0];
  } catch {
    return undefined;
  }
}

/** The project's public key: from the caller, else the environment. */
const publicKey = (req: Request) =>
  req.headers.get("apikey") ?? fromJsonEnv("SUPABASE_PUBLISHABLE_KEYS") ?? Deno.env.get("SUPABASE_ANON_KEY");

const secretKey = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || fromJsonEnv("SUPABASE_SECRET_KEYS");

/** Supabase Auth's answer about the email or password, as one of our codes. */
function authCode(error: { code?: string; message?: string; status?: number }): { status: number; code: string; error: string } {
  const text = error.message ?? "";
  if (error.code === "email_exists" || /already.*registered/i.test(text))
    return { status: 409, code: "taken", error: "Another sign-in account already uses this email." };
  if (error.code === "weak_password" || /password/i.test(text))
    return { status: 422, code: "weak", error: text || "Choose a stronger password." };
  if (error.code === "email_address_invalid" || error.code === "validation_failed")
    return { status: 422, code: "email", error: "Enter a valid email address." };
  return { status: 502, code: "auth", error: `Supabase could not save the login: ${text || "unknown error"}` };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, error: "Use POST." });

  const url = Deno.env.get("SUPABASE_URL");
  const key = publicKey(req);
  const secret = secretKey();
  if (!url || !key || !secret) return json(500, { ok: false, code: "setup", error: "The invite function is not set up." });

  // 1. The caller: signed in with the authenticator code, Drivers "edit".
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt || claims(jwt).role !== "authenticated") return json(401, { ok: false, error: "Sign in first." });
  if (claims(jwt).aal !== "aal2") return json(401, { ok: false, error: "Enter your authenticator code first." });
  const db = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: me, error: meError } = await db.rpc("my_staff_access");
  if (meError) return json(401, { ok: false, error: "Your session has ended. Sign in again." });
  const row = (Array.isArray(me) ? me[0] : me) as { on_team: boolean; full_access: boolean; access: Record<string, unknown> } | null;
  if (!row?.on_team || !(row.full_access || Number(row.access?.drivers ?? 0) >= 2))
    return json(403, { ok: false, code: "denied", error: 'You need Drivers "edit" to give app access.' });

  // 2. What to do, for whom.
  let body: { driverId?: unknown; action?: unknown; email?: unknown; password?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, error: "Invalid request." });
  }
  const driverId = typeof body.driverId === "string" && UUID.test(body.driverId) ? body.driverId : null;
  const action = body.action === "revoke" ? "revoke" : body.action === "save" ? "save" : null;
  if (!driverId || !action) return json(400, { ok: false, error: "Invalid request." });

  // ── Revoke ──
  if (action === "revoke") {
    const { data: account, error } = await db.rpc("driver_login_unlink", { driver: driverId });
    if (error) return json(403, { ok: false, code: "denied", error: "Could not remove the app access." });
    if (typeof account === "string") {
      const { error: delError } = await admin.auth.admin.deleteUser(account);
      // Already gone is fine: the link is removed either way.
      if (delError && delError.status !== 404) return json(502, { ok: false, error: `The access is removed, but the account could not be deleted: ${delError.message}` });
    }
    return json(200, { ok: true });
  }

  // ── Save ──
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!EMAIL.test(email) || email.length > 200) return json(422, { ok: false, code: "email", error: "Enter a valid email address." });
  if (password && (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD))
    return json(422, { ok: false, code: "weak", error: `The password needs ${MIN_PASSWORD} to ${MAX_PASSWORD} characters.` });

  const { data: driver, error: driverError } = await db
    .from("drivers")
    .select("id, full_name, employment")
    .eq("id", driverId)
    .maybeSingle();
  if (driverError) return json(403, { ok: false, code: "denied", error: "Could not read the driver." });
  if (!driver) return json(404, { ok: false, code: "unknown", error: "Unknown driver." });
  if (driver.employment !== "Onboarding" && driver.employment !== "Active")
    return json(409, { ok: false, code: "inactive", error: "Only drivers who work with us can use the app." });

  // Never a team member's email: their account would be the driver's. The
  // database checks this again when linking.
  const { data: staff } = await admin.from("team_members").select("id").ilike("email", email.replace(/[\\%_]/g, "\\$&")).limit(1);
  if (staff && staff.length > 0)
    return json(409, { ok: false, code: "staff", error: "This email belongs to a team member. Use another email for the driver." });

  const { data: existing } = await db.from("driver_logins").select("user_id").eq("driver_id", driverId).maybeSingle();
  const meta = { full_name: driver.full_name, kind: "driver" };

  let account: string | null = null;
  let created = false;
  let previousEmail: string | null = null;
  if (existing?.user_id) {
    const { data: before } = await admin.auth.admin.getUserById(existing.user_id);
    previousEmail = before?.user?.email ?? null;
    // An older phone-only login has no password: it needs one now.
    if (before?.user && !previousEmail && !password)
      return json(422, { ok: false, code: "password", error: "Set a password for the new login." });
    const attrs: Record<string, unknown> = { email, email_confirm: true, user_metadata: meta };
    if (password) attrs.password = password;
    const { data, error } = await admin.auth.admin.updateUserById(existing.user_id, attrs);
    if (!error && data.user) account = data.user.id;
    else if (error && error.status !== 404) {
      const e = authCode(error);
      return json(e.status, { ok: false, code: e.code, error: e.error });
    }
    // 404: the account was deleted elsewhere; make a new one below.
  }
  if (!account) {
    if (!password) return json(422, { ok: false, code: "password", error: "Set a password for the new login." });
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: meta });
    if (!data?.user) {
      const e = authCode(error ?? {});
      return json(e.status, { ok: false, code: e.code, error: e.error });
    }
    account = data.user.id;
    created = true;
  }

  const { error: linkError } = await db.rpc("driver_login_link", { driver: driverId, account });
  if (linkError) {
    // Undo: a new account that could not be linked would be left over, and a
    // changed email must not stay on an account the database refused.
    if (created) await admin.auth.admin.deleteUser(account);
    else if (previousEmail && previousEmail !== email) await admin.auth.admin.updateUserById(account, { email: previousEmail, email_confirm: true });
    if (linkError.code === "23514") return json(409, { ok: false, code: "staff", error: "This email belongs to a team member. Use another email for the driver." });
    if (linkError.code === "23505") return json(409, { ok: false, code: "taken", error: "This login already belongs to another driver." });
    if (linkError.code === "42501") return json(403, { ok: false, code: "denied", error: 'You need Drivers "edit" to give app access.' });
    return json(500, { ok: false, error: `Could not link the login: ${linkError.message}` });
  }

  return json(200, { ok: true, email, created });
});
