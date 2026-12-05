/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Texts drivers their personal weekly link through Twilio.
//
//   kind "ask":      "tap the days you can work" — to drivers placed that week
//                    whose link was not texted yet (or the drivers named).
//   kind "schedule": "your schedule is ready" — to drivers planned that week,
//                    once the week is published (or the drivers named).
//   dryRun: true     counts who would get a text and sends nothing.
//
// Everything runs as the caller (their session, so Row Level Security
// applies): only people with Planning "edit" who entered their authenticator
// code can read and change the links. No Supabase secret key is used.
//
// Secrets (Edge Functions → Secrets):
//   TWILIO_ACCOUNT_SID   AC…
//   TWILIO_AUTH_TOKEN    the account's auth token
//   TWILIO_FROM          a Twilio phone number (+31…), an alphanumeric sender
//                        ("TeamCargo", max 11 characters) or a Messaging
//                        Service SID (MG…)
//   LINK_BASE_URL        the portal's public address, e.g. https://portal.example.nl
//
// Deploy with JWT verification off (the caller is checked below):
//   supabase functions deploy send-links --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX = 400;

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function claims(token: string): Record<string, unknown> {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), "=")));
  } catch {
    return {};
  }
}

/** The project's public (anon/publishable) key: from the caller, else the environment. */
function publicKey(req: Request): string | undefined {
  const fromCaller = req.headers.get("apikey");
  if (fromCaller) return fromCaller;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}") as Record<string, string>;
    return keys.default ?? Object.values(keys)[0] ?? Deno.env.get("SUPABASE_ANON_KEY");
  } catch {
    return Deno.env.get("SUPABASE_ANON_KEY");
  }
}

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const isMonday = (iso: string) => ISO_DATE.test(iso) && new Date(`${iso}T00:00:00Z`).getUTCDay() === 1;

function isoWeek(monday: string) {
  const thursday = addDays(monday, 3);
  const jan1 = `${thursday.slice(0, 4)}-01-01`;
  return Math.floor((Date.parse(`${thursday}T00:00:00Z`) - Date.parse(`${jan1}T00:00:00Z`)) / 86_400_000 / 7) + 1;
}

/** A phone number in international form (+31612345678), or null. Dutch numbers without a country code get +31. */
function e164(raw: string | null): string | null {
  if (!raw) return null;
  let n = raw.replace(/[\s().-]/g, "");
  if (n.startsWith("00")) n = `+${n.slice(2)}`;
  else if (/^0[1-9]\d{8}$/.test(n)) n = `+31${n.slice(1)}`;
  else if (/^6\d{8}$/.test(n)) n = `+31${n}`;
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : null;
}

/** Plain characters only (GSM-7), so a text stays one or two SMS long. */
function message(kind: "ask" | "schedule", week: number, url: string) {
  return kind === "ask"
    ? `Team Cargo week ${week}: tik aan welke dagen je kunt werken / tap the days you can work: ${url}`
    : `Team Cargo: je rooster voor week ${week} staat klaar / your schedule for week ${week} is ready: ${url}`;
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

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, error: "Use POST." });

  // 1. The caller: signed in with the authenticator code, Planning "edit".
  const auth = req.headers.get("Authorization") ?? "";
  const jwt = auth.replace(/^Bearer\s+/i, "");
  const url = Deno.env.get("SUPABASE_URL");
  const key = publicKey(req);
  if (!url || !key) return json(500, { ok: false, error: "The SMS function is not set up." });
  if (!jwt || claims(jwt).role !== "authenticated") return json(401, { ok: false, error: "Sign in first." });
  if (claims(jwt).aal !== "aal2") return json(401, { ok: false, error: "Enter your authenticator code first." });
  const db = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: me, error: meError } = await db.rpc("my_staff_access");
  if (meError) return json(401, { ok: false, error: "Your session has ended. Sign in again." });
  const row = (Array.isArray(me) ? me[0] : me) as { on_team: boolean; full_access: boolean; access: Record<string, unknown> } | null;
  const level = Number(row?.access?.planning ?? 0);
  if (!row?.on_team || !(row.full_access || level >= 2))
    return json(403, { ok: false, code: "denied", error: 'You need Planning "edit" to text drivers.' });

  // 2. What to send.
  let body: { weekStart?: unknown; kind?: unknown; driverIds?: unknown; dryRun?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, error: "Invalid request." });
  }
  const monday = typeof body.weekStart === "string" ? body.weekStart : "";
  const kind = body.kind === "schedule" ? "schedule" : body.kind === "ask" ? "ask" : null;
  const named = Array.isArray(body.driverIds) ? body.driverIds : null;
  if (!isMonday(monday) || !kind) return json(400, { ok: false, error: "Invalid request." });
  if (named && (named.length > MAX || !named.every((id) => typeof id === "string" && UUID.test(id))))
    return json(400, { ok: false, error: "Invalid request." });
  const sunday = addDays(monday, 6);

  // 3. Who: the drivers named, else everyone the kind is for.
  let ids: string[];
  if (named) ids = [...new Set(named as string[])];
  else if (kind === "ask") {
    const { data, error } = await db
      .from("placements")
      .select("driver_id")
      .lte("starts_on", sunday)
      .or(`ends_on.is.null,ends_on.gte.${monday}`);
    if (error) return json(500, { ok: false, error: `Could not read placements: ${error.message}` });
    ids = [...new Set((data ?? []).map((r: { driver_id: string }) => r.driver_id))];
  } else {
    const { data: week } = await db.from("plan_weeks").select("published_at").eq("week_start", monday).maybeSingle();
    if (!week?.published_at) return json(409, { ok: false, code: "unpublished", error: "Publish the week first." });
    const { data, error } = await db
      .from("plan_shifts")
      .select("driver_id")
      .gte("day", monday)
      .lte("day", sunday)
      .neq("status", "cancelled");
    if (error) return json(500, { ok: false, error: `Could not read shifts: ${error.message}` });
    ids = [...new Set((data ?? []).map((r: { driver_id: string }) => r.driver_id))];
  }
  if (ids.length > MAX) ids = ids.slice(0, MAX);

  const [driversRes, linksRes] = await Promise.all([
    ids.length ? db.from("drivers").select("id, phone").in("id", ids) : Promise.resolve({ data: [], error: null }),
    ids.length
      ? db.from("availability_links").select("id, driver_id, token, sent_at").eq("week_start", monday).in("driver_id", ids)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (driversRes.error || linksRes.error)
    return json(403, { ok: false, code: "denied", error: "Could not read the drivers or their links." });
  const phone = new Map((driversRes.data ?? []).map((d: { id: string; phone: string | null }) => [d.id, e164(d.phone)]));
  const links = new Map(
    (linksRes.data ?? []).map((l: { id: string; driver_id: string; token: string; sent_at: string | null }) => [l.driver_id, l]),
  );

  // An "ask" to everyone skips drivers already texted this week; named drivers always get it.
  const targets = ids.filter((id) => named || kind === "schedule" || !links.get(id)?.sent_at);
  const noPhone = targets.filter((id) => !phone.get(id));
  const toSend = targets.filter((id) => phone.get(id));
  const cfg = twilioConfig();

  if (body.dryRun === true) return json(200, { ok: true, count: toSend.length, noPhone: noPhone.length, configured: Boolean(cfg) });
  if (!cfg) return json(503, { ok: false, code: "setup", error: "SMS is not set up: add the Twilio secrets and LINK_BASE_URL." });

  // 4. Make missing links, then text each driver.
  const missing = toSend.filter((id) => !links.has(id));
  if (missing.length) {
    const { data, error } = await db
      .from("availability_links")
      .upsert(
        missing.map((id) => ({ driver_id: id, week_start: monday })),
        { onConflict: "driver_id,week_start", ignoreDuplicates: true },
      )
      .select("id, driver_id, token, sent_at");
    if (error) return json(500, { ok: false, error: `Could not make links: ${error.message}` });
    for (const l of data ?? []) links.set(l.driver_id, l);
  }

  const week = isoWeek(monday);
  const failed: { driverId: string; error: string }[] = [];
  const sentIds: string[] = [];
  // A few at a time, to stay well inside Twilio's rate limits.
  for (let i = 0; i < toSend.length; i += 5) {
    await Promise.all(
      toSend.slice(i, i + 5).map(async (id) => {
        const link = links.get(id);
        if (!link) return failed.push({ driverId: id, error: "No link" });
        const err = await sendSms(cfg, phone.get(id)!, message(kind, week, `${cfg.base}/w/${link.token}`));
        if (err) failed.push({ driverId: id, error: err });
        else sentIds.push(link.id);
      }),
    );
  }
  if (sentIds.length) await db.from("availability_links").update({ sent_at: new Date().toISOString() }).in("id", sentIds);

  return json(200, { ok: true, sent: sentIds.length, failed, noPhone: noPhone.length });
});
