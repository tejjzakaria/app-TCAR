/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Sends the driver app's push notifications.
//
// The database fills public.push_queue (triggers and a one-minute timer) and
// calls this function when something is due. Each call takes the due
// messages, writes them in the phone's language (English or Dutch), sends them
// with Web Push and reports back: sent, failed (tried again later), or phones
// that are gone (their subscription is deleted).
//
// The first run makes the VAPID key pair and stores it in the database with
// this function's address, so no key is ever typed in anywhere. Later runs
// keep the first keys.
//
// Calling it only drains what is already due, so it needs no caller check.
// Deploy with JWT verification off:
//   supabase functions deploy push-send --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

type Locale = "en" | "nl";
type Phone = { endpoint: string; p256dh: string; auth: string; locale: Locale };
type Item = { id: number; kind: string; key: string; data: Record<string, unknown>; phones: Phone[] };
type Shift = { id?: string; day: string; starts_at: string | null; ends_at: string | null; route: string | null; depot: string | null };
type Message = { title: string; body: string; url: string; tag: string };

const CONTACT = Deno.env.get("PUSH_CONTACT") ?? "https://app-tcar.vercel.app";
/** How long a push service keeps a message for a phone that is off, in seconds. */
const TTL: Record<string, number> = { reminder_soon: 60 * 60, reminder_evening: 12 * 60 * 60, welcome: 60 * 60 };
const DEFAULT_TTL = 3 * 24 * 60 * 60;
const BATCH = 100;
/** Stop taking new batches after this long, so one call never runs away. */
const BUDGET_MS = 40_000;

function fromJsonEnv(name: string): string | undefined {
  try {
    const keys = JSON.parse(Deno.env.get(name) ?? "{}") as Record<string, string>;
    return keys.default ?? Object.values(keys)[0];
  } catch {
    return undefined;
  }
}

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// ── Words ──────────────────────────────────────────────────────────────────

const DOCS: Record<Locale, Record<string, string>> = {
  en: {
    "ID card": "ID card",
    "Driving licence": "Driving licence",
    "Residence permit": "Residence permit",
    "VOG certificate": "VOG certificate",
    "BSN registration": "BSN registration",
    "KIWA statement": "KIWA statement",
    "NIWO certificate": "NIWO certificate",
    "Dangerous goods training": "Dangerous goods training",
    "Partner badge": "Partner badge",
  },
  nl: {
    "ID card": "ID-kaart",
    "Driving licence": "Rijbewijs",
    "Residence permit": "Verblijfsvergunning",
    "VOG certificate": "VOG",
    "BSN registration": "BSN-registratie",
    "KIWA statement": "KIWA-verklaring",
    "NIWO certificate": "NIWO-certificaat",
    "Dangerous goods training": "Training gevaarlijke stoffen",
    "Partner badge": "Toegangspas",
  },
};

const TAG: Record<Locale, string> = { en: "en-GB", nl: "nl-NL" };

/** "Tue 9 Dec" / "di 9 dec" for a YYYY-MM-DD day. */
function dayLabel(day: string, l: Locale): string {
  const d = new Date(`${day}T12:00:00Z`);
  return new Intl.DateTimeFormat(TAG[l], { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
    .format(d)
    .replace(/\.(?=\s|$)/g, "");
}

/** ISO week number of a YYYY-MM-DD day. */
function isoWeek(day: string): number {
  const d = new Date(`${day}T12:00:00Z`);
  const thursday = new Date(d);
  thursday.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const jan4 = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((thursday.getTime() - jan4.getTime()) / 86_400_000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
}

const monthName = (ym: string, l: Locale) =>
  new Intl.DateTimeFormat(TAG[l], { month: "long", timeZone: "UTC" }).format(new Date(`${ym}-15T12:00:00Z`));
const eur = (v: number, l: Locale) => new Intl.NumberFormat(TAG[l], { style: "currency", currency: "EUR" }).format(v);
const num = (v: number, l: Locale) => new Intl.NumberFormat(TAG[l], { maximumFractionDigits: 2 }).format(v);

/** "07:00–15:30" or "07:00" or "". */
const times = (s: Shift) => (s.starts_at ? (s.ends_at ? `${s.starts_at}–${s.ends_at}` : s.starts_at) : "");

/** "07:00–15:30 · Utrecht · route 12" */
function shiftLine(s: Shift, _l: Locale): string {
  const parts = [times(s), s.depot, s.route ? `route ${s.route}` : null];
  return parts.filter(Boolean).join(" · ");
}

function docName(data: Record<string, unknown>, l: Locale): string {
  const type = String(data.doc_type ?? "");
  if (type === "Partner badge" && data.partner) return l === "nl" ? `Pas ${data.partner}` : `${data.partner} badge`;
  return DOCS[l][type] ?? type;
}

function compose(item: Item, l: Locale): Message {
  const d = item.data;
  const nl = l === "nl";
  const tag = item.key;
  const shift = d.shift as Shift | undefined;
  const was = d.was as Shift | undefined;

  switch (item.kind) {
    case "reminder_evening": {
      const s = shift!;
      const more = Number(d.count ?? 1) > 1;
      return {
        title: s.starts_at
          ? nl
            ? `Morgen: dienst om ${s.starts_at}`
            : `Tomorrow: shift at ${s.starts_at}`
          : nl
            ? "Morgen werk je"
            : "You work tomorrow",
        body: [
          shiftLine(s, l),
          more ? (nl ? "Je hebt morgen meer dan één dienst." : "You have more than one shift tomorrow.") : null,
          nl ? "Doe eerst de buscheck." : "Do the van check first.",
        ]
          .filter(Boolean)
          .join(". ")
          .replace(/\.\./g, "."),
        url: "/driver",
        tag,
      };
    }
    case "reminder_soon": {
      const s = shift!;
      return {
        title: nl ? `Je dienst begint om ${s.starts_at}` : `Your shift starts at ${s.starts_at}`,
        body: nl
          ? `${s.depot ? `In ${s.depot}. ` : ""}Begin met de buscheck.`
          : `${s.depot ? `At ${s.depot}. ` : ""}Start with the van check.`,
        url: "/driver",
        tag,
      };
    }
    case "week_published": {
      const week = String(d.week_start);
      const n = Number(d.shifts ?? 0);
      const first = d.first_day ? dayLabel(String(d.first_day), l) : null;
      return {
        title: nl ? `Je rooster voor week ${isoWeek(week)} staat klaar` : `Your schedule for week ${isoWeek(week)} is ready`,
        body: nl
          ? `${n} ${n === 1 ? "dienst" : "diensten"}${first ? `, de eerste op ${first}` : ""}. Tik om ze te zien.`
          : `${n} ${n === 1 ? "shift" : "shifts"}${first ? `, the first on ${first}` : ""}. Tap to see them.`,
        url: `/driver/shifts?week=${week}`,
        tag,
      };
    }
    case "shift_added": {
      const s = shift!;
      return {
        title: nl ? `Nieuwe dienst: ${dayLabel(s.day, l)}` : `New shift: ${dayLabel(s.day, l)}`,
        body: shiftLine(s, l) || (nl ? "Tik voor de details." : "Tap for the details."),
        url: `/driver/shifts?week=${s.day}`,
        tag,
      };
    }
    case "shift_changed": {
      const s = shift!;
      // Only the times changed: show just those. Otherwise the whole shift.
      const onlyTimes = Boolean(was) && was!.day === s.day && was!.depot === s.depot && was!.route === s.route;
      const now = onlyTimes ? times(s) : shiftLine(s, l);
      const before = !was
        ? ""
        : onlyTimes
          ? times(was)
          : was.day !== s.day
            ? `${dayLabel(was.day, l)} ${times(was)}`.trim()
            : shiftLine(was, l);
      return {
        title: nl ? `Dienst gewijzigd: ${dayLabel(s.day, l)}` : `Shift changed: ${dayLabel(s.day, l)}`,
        body: nl ? `Nu: ${now}${before ? `. Was: ${before}` : ""}.` : `Now: ${now}${before ? `. Was: ${before}` : ""}.`,
        url: `/driver/shifts?week=${s.day}`,
        tag,
      };
    }
    case "shift_cancelled": {
      const s = shift!;
      const what = [s.starts_at, s.depot].filter(Boolean).join(nl ? " in " : " at ");
      return {
        title: nl ? `Dienst vervalt: ${dayLabel(s.day, l)}` : `Shift cancelled: ${dayLabel(s.day, l)}`,
        body: nl
          ? `Je dienst${what ? ` (${what})` : ""} gaat niet door. Vragen? Bel kantoor.`
          : `Your shift${what ? ` (${what})` : ""} is off. Questions? Call the office.`,
        url: `/driver/shifts?week=${s.day}`,
        tag,
      };
    }
    case "doc_rejected": {
      const name = docName(d, l);
      const note = typeof d.note === "string" && d.note.trim() ? d.note.trim() : null;
      return {
        title: nl ? `${name}: stuur opnieuw` : `${name}: please send it again`,
        body: note ?? (nl ? "We konden het niet goedkeuren. Tik voor meer." : "We couldn't accept it. Tap to see why."),
        url: "/driver/documents",
        tag,
      };
    }
    case "doc_accepted": {
      const name = docName(d, l);
      return {
        title: nl ? `${name} goedgekeurd` : `${name} accepted`,
        body: nl ? "Dank je, het zit nu in je dossier." : "Thanks, it's in your file now.",
        url: "/driver/documents",
        tag,
      };
    }
    case "doc_expiring": {
      const name = docName(d, l);
      const days = Number(d.days ?? 0);
      const when =
        days === 0 ? (nl ? "vandaag" : "today") : days === 1 ? (nl ? "morgen" : "tomorrow") : nl ? `over ${days} dagen` : `in ${days} days`;
      return {
        title: nl ? `${name} verloopt ${when}` : `${name} expires ${when}`,
        body: nl ? "Maak een foto van de nieuwe in de app." : "Take a photo of the new one in the app.",
        url: "/driver/documents",
        tag,
      };
    }
    case "hours_approved": {
      const week = String(d.week_start);
      const hours = Number(d.hours ?? 0);
      return {
        title: nl ? `Uren goedgekeurd: week ${isoWeek(week)}` : `Hours approved: week ${isoWeek(week)}`,
        body: nl ? `${num(hours, l)} uur. Ze gaan mee met je volgende loon.` : `${num(hours, l)} hours. They go with your next pay.`,
        url: "/driver/hours",
        tag,
      };
    }
    case "payslip": {
      const month = monthName(String(d.month), l);
      const net = d.net == null ? null : Number(d.net);
      return {
        title: nl ? `Je loonstrook van ${month} staat klaar` : `Your payslip for ${month} is ready`,
        body:
          net == null
            ? nl
              ? "Tik om hem te openen."
              : "Tap to open it."
            : nl
              ? `${eur(net, l)} netto. Tik om hem te openen.`
              : `${eur(net, l)} net. Tap to open it.`,
        url: "/driver/hours",
        tag,
      };
    }
    case "message": {
      const from = String(d.from ?? "Team Cargo");
      return {
        title: nl ? `Bericht van ${from}` : `Message from ${from}`,
        body: String(d.body ?? ""),
        url: "/driver/messages",
        tag,
      };
    }
    case "welcome":
    default:
      return {
        title: nl ? "Meldingen staan aan" : "Notifications are on",
        body: nl
          ? "We laten je weten wat er verandert aan je diensten, documenten en loon."
          : "We'll let you know about changes to your shifts, documents and pay.",
        url: "/driver",
        tag: "welcome",
      };
  }
}

// ── Sending ────────────────────────────────────────────────────────────────

/** The VAPID keys: made and stored on the first run. */
// deno-lint-ignore no-explicit-any
async function vapid(db: any, sendUrl: string) {
  const { data, error } = await db.rpc("push_vapid");
  if (error) throw new Error(`push_vapid: ${error.message}`);
  const stored = data as { vapid: webpush.ExportedVapidKeys | null; public_key: string | null; send_url: string | null };
  if (stored.vapid && stored.send_url === sendUrl) {
    return webpush.importVapidKeys(stored.vapid, { extractable: false });
  }
  let keys = stored.vapid;
  let publicKey: string | null = null;
  if (!keys) {
    const made = await webpush.generateVapidKeys({ extractable: true });
    keys = await webpush.exportVapidKeys(made);
    publicKey = await webpush.exportApplicationServerKey(made);
  }
  const saved = await db.rpc("push_setup", { keys, public_key: publicKey, send_url: sendUrl });
  if (saved.error) throw new Error(`push_setup: ${saved.error.message}`);
  // Another run may have stored its keys first: use what the database kept.
  const kept = (saved.data as { vapid: webpush.ExportedVapidKeys }).vapid;
  return webpush.importVapidKeys(kept, { extractable: false });
}

Deno.serve(async () => {
  const url = Deno.env.get("SUPABASE_URL");
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || fromJsonEnv("SUPABASE_SECRET_KEYS");
  if (!url || !secret) return json(500, { error: "Missing Supabase environment." });
  const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

  let server: webpush.ApplicationServer;
  try {
    const keys = await vapid(db, `${url}/functions/v1/push-send`);
    server = await webpush.ApplicationServer.new({ contactInformation: CONTACT, vapidKeys: keys });
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }

  const started = Date.now();
  let sent = 0;
  let failed = 0;
  let gone = 0;

  while (Date.now() - started < BUDGET_MS) {
    const { data, error } = await db.rpc("push_claim", { max: BATCH });
    if (error) return json(500, { error: `push_claim: ${error.message}`, sent, failed, gone });
    const items = (data ?? []) as Item[];
    if (items.length === 0) break;

    const results = await Promise.all(
      items.map(async (item) => {
        const goneHere: string[] = [];
        const errors: string[] = [];
        let delivered = 0;
        await Promise.all(
          item.phones.map(async (phone) => {
            const message = compose(item, phone.locale === "en" ? "en" : "nl");
            try {
              await server
                .subscribe({ endpoint: phone.endpoint, keys: { p256dh: phone.p256dh, auth: phone.auth } })
                .pushTextMessage(JSON.stringify(message), {
                  ttl: TTL[item.kind] ?? DEFAULT_TTL,
                  urgency: item.kind.startsWith("reminder") ? webpush.Urgency.High : webpush.Urgency.Normal,
                });
              delivered++;
            } catch (e) {
              if (e instanceof webpush.PushMessageError && e.isGone()) {
                goneHere.push(phone.endpoint);
              } else {
                errors.push(e instanceof Error ? e.message : String(e));
              }
            }
          }),
        );
        gone += goneHere.length;
        // Sent when at least one phone has it, or when there is no phone left to try.
        const ok = delivered > 0 || errors.length === 0;
        if (ok) sent++;
        else failed++;
        return { id: item.id, ok, error: errors.length ? errors.join("; ") : null, gone: goneHere };
      }),
    );

    const done = await db.rpc("push_finish", { results });
    if (done.error) return json(500, { error: `push_finish: ${done.error.message}`, sent, failed, gone });
    if (items.length < BATCH) break;
  }

  return json(200, { sent, failed, gone });
});
