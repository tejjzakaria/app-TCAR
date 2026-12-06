/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Gives a driver access to the driver app, or takes it away.
//
//   action "invite":  makes (or updates) a phone-only sign-in account on the
//                     driver's number, links it to the driver, and texts them
//                     the app's address when Twilio is set up.
//   action "revoke":  unlinks the account and deletes it, which ends every
//                     session on every phone.
//
// Who may call it: a team member with Drivers "edit" who entered their
// authenticator code (aal2). The checks and the link itself run as the caller
// (their session, so Row Level Security and the activity log apply). Only
// making and deleting the account uses the secret key, which Supabase provides
// inside the function (SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEYS) and
// which never leaves it.
//
// Secrets (Edge Functions → Secrets), all optional; without them no text goes
// out and the office shares the address itself:
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM   as for send-links
//   LINK_BASE_URL                                        the portal's address
//
// Deploy with JWT verification off (the caller is checked below):
//   supabase functions deploy invite-driver --no-verify-jwt

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

/** A phone number in international form (+31612345678), or null. Dutch numbers without a country code get +31. */
function e164(raw: string | null): string | null {
  if (!raw) return null;
  let n = raw.replace(/[\s().-]/g, "");
  if (n.startsWith("00")) n = `+${n.slice(2)}`;
  else if (/^0[1-9]\d{8}$/.test(n)) n = `+31${n.slice(1)}`;
  else if (/^6\d{8}$/.test(n)) n = `+31${n}`;
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : null;
}

type Twilio = { sid: string; token: string; from: string; base: string };

function twilioConfig(): Twilio | null {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID") ?? "";
  const token = Deno.env.get("TWILIO_AUTH_TOKEN") ?? "";
  const from = (Deno.env.get("TWILIO_FROM") ?? "").trim();
  const base = (Deno.env.get("LINK_BASE_URL") ?? "").trim().replace(/\/+$/, "");
  if (!/^AC[0-9a-f]{32}$/i.test(sid) || !token || !from) return null;
  try {
    const url = new URL(base);
    if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash) return null;
  } catch {
    return null;
  }
  return { sid, token, from, base };
}

async function sendSms(cfg: Twilio, to: string, body: string): Promise<string | null> {
  const form = new URLSearchParams({ To: to, Body: body });
  if (/^MG[0-9a-f]{32}$/i.test(cfg.from)) form.set("MessagingServiceSid", cfg.from);
  else form.set("From", cfg.from);
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${cfg.sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${cfg.sid}:${cfg.token}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });
    if (res.ok) return null;
    const err = (await res.json().catch(() => null)) as { message?: string; code?: number } | null;
    return err?.message ? `${err.message}${err.code ? ` (${err.code})` : ""}` : `Twilio answered ${res.status}`;
  } catch {
    return "Could not reach Twilio";
  }
}

/** Plain characters only (GSM-7), so the text stays one or two SMS long. */
const message = (url: string) =>
  `Team Cargo: open de chauffeursapp en log in met dit nummer / open the driver app and sign in with this number: ${url}`;

/**
 * An existing phone-only account on this number, found by paging through the
 * accounts (the admin API cannot search by phone). Used when making one says
 * the number is taken, for example after an earlier attempt stopped halfway.
 */
async function findByPhone(admin: SupabaseClient, phone: string): Promise<{ id: string; email?: string } | null> {
  const want = phone.replace(/^\+/, "");
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return null;
    const hit = data.users.find((u) => u.phone === want);
    if (hit) return { id: hit.id, email: hit.email };
    if (data.users.length < 1000) return null;
  }
  return null;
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
  let body: { driverId?: unknown; action?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, error: "Invalid request." });
  }
  const driverId = typeof body.driverId === "string" && UUID.test(body.driverId) ? body.driverId : null;
  const action = body.action === "revoke" ? "revoke" : body.action === "invite" ? "invite" : null;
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

  // ── Invite ──
  const { data: driver, error: driverError } = await db
    .from("drivers")
    .select("id, full_name, phone, employment")
    .eq("id", driverId)
    .maybeSingle();
  if (driverError) return json(403, { ok: false, code: "denied", error: "Could not read the driver." });
  if (!driver) return json(404, { ok: false, code: "unknown", error: "Unknown driver." });
  if (driver.employment !== "Onboarding" && driver.employment !== "Active")
    return json(409, { ok: false, code: "inactive", error: "Only drivers who work with us can use the app." });
  const phone = e164(driver.phone);
  if (!phone) return json(422, { ok: false, code: "phone", error: "Add a valid mobile number to the driver first." });

  const { data: existing } = await db.from("driver_logins").select("user_id").eq("driver_id", driverId).maybeSingle();
  const attrs = { phone, phone_confirm: true, user_metadata: { full_name: driver.full_name, kind: "driver" } };

  let account: string | null = null;
  if (existing?.user_id) {
    // Same account, the number as it is now (the office may have changed it).
    const { data, error } = await admin.auth.admin.updateUserById(existing.user_id, attrs);
    if (!error && data.user) account = data.user.id;
    else if (error && error.status !== 404) {
      if (error.code === "phone_exists") return json(409, { ok: false, code: "taken", error: "Another sign-in account already uses this number." });
      return json(502, { ok: false, error: `Supabase could not update the account: ${error.message}` });
    }
  }
  if (!account) {
    const { data, error } = await admin.auth.admin.createUser(attrs);
    if (data?.user) account = data.user.id;
    else if (error?.code === "phone_exists" || /already.*registered/i.test(error?.message ?? "")) {
      // An account on this number already exists. Reuse it only when it is a
      // phone-only account (never a team member's); the database checks again.
      const found = await findByPhone(admin, phone);
      if (!found || found.email) return json(409, { ok: false, code: "taken", error: "Another sign-in account already uses this number." });
      await admin.auth.admin.updateUserById(found.id, attrs);
      account = found.id;
    } else return json(502, { ok: false, error: `Supabase could not make the account: ${error?.message ?? "unknown error"}` });
  }

  const { error: linkError } = await db.rpc("driver_login_link", { driver: driverId, account, phone });
  if (linkError) {
    if (linkError.code === "23505") return json(409, { ok: false, code: "taken", error: "This number is already used by another driver's app account." });
    if (linkError.code === "42501") return json(403, { ok: false, code: "denied", error: 'You need Drivers "edit" to give app access.' });
    return json(500, { ok: false, error: `Could not link the account: ${linkError.message}` });
  }

  // 3. Text the driver the app's address, when texts are set up here.
  const cfg = twilioConfig();
  if (!cfg) return json(200, { ok: true, texted: false, phone });
  const smsError = await sendSms(cfg, phone, message(`${cfg.base}/driver`));
  return json(200, { ok: true, texted: !smsError, smsError, phone });
});
