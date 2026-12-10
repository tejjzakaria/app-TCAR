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
type Shift = {
  id?: string;
  day: string;
  starts_at: string | null;
  ends_at: string | null;
  route: string | null;
  depot: string | null;
  /** The van's plate (since migration 20261209070000). */
  vehicle?: string | null;
};
type Message = { title: string; body: string; url: string; tag: string };

const CONTACT = Deno.env.get("PUSH_CONTACT") ?? "https://app-tcar.vercel.app";
/** How long a push service keeps a message for a phone that is off, in seconds. */
const TTL: Record<string, number> = { reminder_soon: 60 * 60, reminder_evening: 12 * 60 * 60, welcome: 60 * 60, team_late: 2 * 60 * 60, break_reminder: 2 * 60 * 60, team_weekly: 24 * 60 * 60 };
const DEFAULT_TTL = 3 * 24 * 60 * 60;
/**
 * Shown on the phone at once (high urgency): reminders, shift news, swaps,
 * messages, an automatic clock-out, the break reminder and a team leader's alerts (not the weekly
 * summary). The rest may wait until the phone wakes, to save its battery.
 */
const URGENT = /^(reminder_|shift_|swap_|message$|clock_auto$|break_reminder$|team_(sick|late|damage|request|van)$)/;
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
function shiftLine(s: Shift): string {
  return [times(s), s.depot, s.route ? `route ${s.route}` : null].filter(Boolean).join(" · ");
}

/** Only what changed: "Start 07:30 → 09:30 · route CX125 → CX124". */
function changes(was: Shift, s: Shift, l: Locale): string {
  const diff = (a: string | null | undefined, b: string | null | undefined) => (a ?? null) !== (b ?? null);
  const v = (x: string | null | undefined) => x ?? "–";
  const parts: string[] = [];
  if (was.day !== s.day) parts.push(`${dayLabel(was.day, l)} → ${dayLabel(s.day, l)}`);
  const start = diff(was.starts_at, s.starts_at);
  const end = diff(was.ends_at, s.ends_at);
  if (start && end) parts.push(`${times(was) || "–"} → ${times(s) || "–"}`);
  else if (start) parts.push(`start ${v(was.starts_at)} → ${v(s.starts_at)}`);
  else if (end) parts.push(`${l === "nl" ? "einde" : "end"} ${v(was.ends_at)} → ${v(s.ends_at)}`);
  if (diff(was.depot, s.depot)) parts.push(`${v(was.depot)} → ${v(s.depot)}`);
  if (diff(was.route, s.route)) parts.push(`route ${v(was.route)} → ${v(s.route)}`);
  // Older queued messages have no van: only a van on both sides is a change.
  if ("vehicle" in was && "vehicle" in s && diff(was.vehicle, s.vehicle))
    parts.push(`${l === "nl" ? "bus" : "van"} ${v(was.vehicle && plate(was.vehicle))} → ${v(s.vehicle && plate(s.vehicle))}`);
  return parts.join(" · ");
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** A Dutch plate with its dashes ("V482TK" → "V-482-TK"), as showPlate in lib/van-check.ts. */
function plate(p: string): string {
  const groups = p.match(/[A-Z]+|[0-9]+/g);
  if (!groups || p.length !== 6) return p;
  const parts = groups.length === 2 ? groups.flatMap((g) => (g.length === 4 ? [g.slice(0, 2), g.slice(2)] : [g])) : groups;
  return parts.length === 3 ? parts.join("-") : p;
}

/** "ma 22 dec" or "ma 22 dec – vr 26 dec". */
const dayRange = (from: string, to: string, l: Locale) =>
  from === to ? dayLabel(from, l) : `${dayLabel(from, l)} – ${dayLabel(to, l)}`;

const LEAVE: Record<Locale, Record<string, string>> = {
  en: { Holiday: "Holiday", ATV: "ATV", Unpaid: "Unpaid leave" },
  nl: { Holiday: "Vakantie", ATV: "ATV", Unpaid: "Onbetaald verlof" },
};

function docName(data: Record<string, unknown>, l: Locale): string {
  const type = String(data.doc_type ?? "");
  if (type === "Partner badge" && data.partner) return l === "nl" ? `Pas ${data.partner}` : `${data.partner} badge`;
  return DOCS[l][type] ?? type;
}

/**
 * Every notification has the same shape, sized for a locked iPhone (which
 * adds "from Team Cargo" under the title itself):
 * - title: what happened and, for a shift, which day. One short line.
 * - body: only the facts the driver needs, one line where it can be. A change
 *   shows just what changed, as "old → new". No "tap to see": tapping always
 *   opens the right page.
 */
function compose(item: Item, l: Locale): Message {
  const d = item.data;
  const nl = l === "nl";
  const tag = item.key;
  const shift = d.shift as Shift | undefined;
  const was = d.was as Shift | undefined;

  switch (item.kind) {
    case "reminder_evening": {
      const s = shift!;
      const count = Number(d.count ?? 1);
      const facts = [s.depot, s.route ? `route ${s.route}` : null, count > 1 ? (nl ? `${count} diensten` : `${count} shifts`) : null];
      const first = facts.filter(Boolean).join(" · ");
      return {
        title: s.starts_at ? (nl ? `Morgen om ${s.starts_at}` : `Tomorrow at ${s.starts_at}`) : nl ? "Morgen werk je" : "You work tomorrow",
        body: (first ? `${cap(first)}. ` : "") + (nl ? "Eerst de buscheck." : "Van check first."),
        url: "/driver",
        tag,
      };
    }
    case "reminder_soon": {
      const s = shift!;
      return {
        title: s.starts_at ? (nl ? `Dienst om ${s.starts_at}` : `Shift at ${s.starts_at}`) : nl ? "Je dienst begint zo" : "Your shift starts soon",
        body: cap([s.depot, nl ? "eerst de buscheck" : "van check first"].filter(Boolean).join(" · ")),
        url: "/driver",
        tag,
      };
    }
    case "week_published": {
      const week = String(d.week_start);
      const n = Number(d.shifts ?? 0);
      const first = d.first_day ? dayLabel(String(d.first_day), l) : null;
      const count = nl ? `${n} ${n === 1 ? "dienst" : "diensten"}` : `${n} ${n === 1 ? "shift" : "shifts"}`;
      return {
        title: nl ? `Rooster week ${isoWeek(week)}` : `Week ${isoWeek(week)} schedule`,
        body: first ? (nl ? `${count}, vanaf ${first}` : `${count}, from ${first}`) : count,
        url: `/driver/shifts?week=${week}`,
        tag,
      };
    }
    case "shift_added": {
      const s = shift!;
      return {
        title: nl ? `Nieuwe dienst ${dayLabel(s.day, l)}` : `New shift ${dayLabel(s.day, l)}`,
        body: cap(shiftLine(s)) || (nl ? "Bekijk hem in de app" : "See it in the app"),
        url: `/driver/shifts?week=${s.day}`,
        tag,
      };
    }
    case "shift_changed": {
      const s = shift!;
      const moved = Boolean(was) && was!.day !== s.day;
      const diff = was ? changes(was, s, l) : "";
      return {
        title: moved
          ? nl ? "Dienst verplaatst" : "Shift moved"
          : nl ? `Dienst ${dayLabel(s.day, l)} gewijzigd` : `${dayLabel(s.day, l)} shift changed`,
        // A driver may have more than one shift that day: say which route changed.
        body: cap(diff ? (s.route && !/route/.test(diff) ? `route ${s.route} · ${diff}` : diff) : shiftLine(s)),
        url: `/driver/shifts?week=${s.day}`,
        tag,
      };
    }
    case "shift_cancelled": {
      const s = shift!;
      const what = [times(s), s.depot, s.route ? `route ${s.route}` : null].filter(Boolean).join(" · ");
      return {
        title: nl ? `Dienst ${dayLabel(s.day, l)} vervalt` : `${dayLabel(s.day, l)} shift cancelled`,
        body: (what ? `${what}. ` : "") + (nl ? "Vragen? Bel kantoor." : "Questions? Call the office."),
        url: `/driver/shifts?week=${s.day}`,
        tag,
      };
    }
    case "doc_rejected": {
      const name = docName(d, l);
      const note = typeof d.note === "string" && d.note.trim() ? d.note.trim() : null;
      return {
        title: nl ? `${name} afgekeurd` : `${name} not accepted`,
        body: note ?? (nl ? "Stuur een nieuwe foto." : "Please send a new photo."),
        url: "/driver/documents",
        tag,
      };
    }
    case "doc_accepted": {
      const name = docName(d, l);
      return {
        title: nl ? `${name} goedgekeurd` : `${name} accepted`,
        body: nl ? "Staat in je dossier." : "It's in your file.",
        url: "/driver/documents",
        tag,
      };
    }
    case "doc_expiring": {
      const name = docName(d, l);
      const days = Number(d.days ?? 0);
      const when =
        days === 0 ? (nl ? "Vandaag" : "Today") : days === 1 ? (nl ? "Morgen" : "Tomorrow") : nl ? `Over ${days} dagen` : `In ${days} days`;
      return {
        title: nl ? `${name} verloopt` : `${name} expires`,
        body: nl ? `${when}. Stuur een foto van de nieuwe.` : `${when}. Send a photo of the new one.`,
        url: "/driver/documents",
        tag,
      };
    }
    case "hours_approved": {
      const week = String(d.week_start);
      const hours = Number(d.hours ?? 0);
      return {
        title: nl ? `Uren week ${isoWeek(week)} goedgekeurd` : `Week ${isoWeek(week)} hours approved`,
        body: nl ? `${num(hours, l)} uur, met je volgende loon` : `${num(hours, l)} hours, in your next pay`,
        url: "/driver/hours",
        tag,
      };
    }
    case "payslip": {
      const month = monthName(String(d.month), l);
      const net = d.net == null ? null : Number(d.net);
      return {
        title: nl ? `Loonstrook ${month}` : `${cap(month)} payslip`,
        body: net == null ? (nl ? "Open hem in de app" : "Open it in the app") : nl ? `${eur(net, l)} netto` : `${eur(net, l)} net`,
        url: "/driver/hours",
        tag,
      };
    }
    case "leave_decided": {
      const range = dayRange(String(d.starts_on), String(d.ends_on), l);
      const kind = LEAVE[l][String(d.kind)] ?? String(d.kind);
      const note = typeof d.note === "string" && d.note.trim() ? d.note.trim() : null;
      return d.approved
        ? { title: nl ? "Verlof goedgekeurd" : "Leave approved", body: `${cap(range)} · ${kind}`, url: "/driver/leave", tag }
        : { title: nl ? "Verlof afgewezen" : "Leave not approved", body: note ? `${cap(range)}: ${note}` : cap(range), url: "/driver/leave", tag };
    }
    case "swap_request": {
      const s = shift!;
      const what = [times(s), s.depot].filter(Boolean).join(" · ");
      return {
        title: nl ? `Ruilverzoek ${dayLabel(s.day, l)}` : `Swap request ${dayLabel(s.day, l)}`,
        body: nl ? `${d.name} vraagt of jij ${what || "deze dienst"} overneemt` : `${d.name} asks you to take ${what || "this shift"}`,
        url: `/driver/shifts?week=${s.day}`,
        tag,
      };
    }
    case "swap_update": {
      const s = shift!;
      const day = dayLabel(s.day, l);
      const name = String(d.name ?? "");
      const note = typeof d.note === "string" && d.note.trim() ? d.note.trim() : null;
      const url = `/driver/shifts?week=${s.day}`;
      switch (d.event) {
        case "accepted":
          return {
            title: nl ? "Ruil geaccepteerd" : "Swap accepted",
            body: nl ? `${name} neemt ${day} over. Wacht op de planner.` : `${name} takes ${day}. Waiting for the planner.`,
            url,
            tag,
          };
        case "declined":
          return { title: nl ? "Ruil afgewezen" : "Swap declined", body: nl ? `${name} kan ${day} niet` : `${name} can't do ${day}`, url, tag };
        case "approved_from":
          return {
            title: nl ? "Ruil rond" : "Swap done",
            body: nl ? `${name} neemt je dienst ${day} over` : `${name} takes your ${day} shift`,
            url,
            tag,
          };
        case "approved_to":
          return { title: nl ? `Nieuwe dienst ${day}` : `New shift ${day}`, body: cap(shiftLine(s)) || name, url, tag };
        default:
          return {
            title: nl ? "Ruil niet goedgekeurd" : "Swap not approved",
            body: note ?? (nl ? `${cap(day)} blijft zoals gepland` : `${cap(day)} stays as planned`),
            url,
            tag,
          };
      }
    }
    case "message": {
      // iPhone already shows who it is from ("from Team Cargo").
      return {
        title: nl ? "Nieuw bericht" : "New message",
        body: String(d.body ?? ""),
        url: "/driver/messages",
        tag,
      };
    }
    // ── Auto clock-out at the planned end (migration 20261209110000) ──
    case "clock_auto": {
      const out = String(d.out ?? shift?.ends_at ?? "");
      const pause = Number(d.break_minutes ?? 0);
      const breakText = pause ? (nl ? ` · ${pause} min pauze` : ` · ${pause} min break`) : "";
      return {
        title: nl ? `Automatisch uitgeklokt om ${out}` : `Clocked out automatically at ${out}`,
        body:
          (nl ? `Het geplande einde van je dienst${breakText}. ` : `The planned end of your shift${breakText}. `) +
          (nl ? "Langer gewerkt? Laat het kantoor het weten." : "Worked longer? Let the office know."),
        url: "/driver",
        tag,
      };
    }
    // ── Break reminder: 5½ hours clocked in without a break (migration 20261209170000) ──
    case "break_reminder": {
      const since = String(d.in ?? "");
      return {
        title: nl ? "Tijd voor je pauze" : "Time for your break",
        body: nl
          ? `Je bent sinds ${since} ingeklokt en hebt nog geen pauze genomen. Tik op Pauze starten in de app.`
          : `You've been clocked in since ${since} and haven't taken a break yet. Tap Start break in the app.`,
        url: "/driver",
        tag,
      };
    }
    // ── A team leader's alerts (migration 20261209090000) ──
    case "team_sick": {
      const shifts = (d.shifts as Shift[] | undefined) ?? [];
      const back = d.back_on ? (nl ? `terug ${dayLabel(String(d.back_on), l)}` : `back ${dayLabel(String(d.back_on), l)}`) : null;
      const first = shifts[0];
      const what = first ? `${dayLabel(first.day, l)} ${shiftLine(first)}`.trim() : dayLabel(String(d.starts_on), l);
      const more = shifts.length > 1 ? (nl ? ` (+${shifts.length - 1} diensten)` : ` (+${shifts.length - 1} shifts)`) : "";
      return {
        title: nl ? `${d.name} is ziek` : `${d.name} called in sick`,
        body: [cap(what) + more, back].filter(Boolean).join(" · "),
        url: `/driver/team?day=${first?.day ?? String(d.starts_on)}`,
        tag,
      };
    }
    case "team_late": {
      const s = shift!;
      return {
        title: nl ? `${d.name} niet ingeklokt` : `${d.name} hasn't clocked in`,
        body: nl ? `Dienst ${shiftLine(s)}` : `Shift ${shiftLine(s)}`,
        url: `/driver/team?day=${s.day}`,
        tag,
      };
    }
    case "team_damage": {
      const s = shift!;
      const note = typeof d.note === "string" && d.note.trim() ? d.note.trim() : null;
      return {
        title: nl ? `Schade gemeld · ${plate(String(d.plate))}` : `Damage reported · ${plate(String(d.plate))}`,
        body: note ? `${d.name}: ${note}` : nl ? `${d.name}, buscheck ${dayLabel(s.day, l)}` : `${d.name}, van check ${dayLabel(s.day, l)}`,
        url: `/driver/team?day=${s.day}`,
        tag,
      };
    }
    case "team_van": {
      // A driver switched van by scanning another one (migration 20261210090000).
      const s = shift!;
      const from = typeof d.from === "string" && d.from ? plate(d.from) : null;
      const to = plate(String(d.plate));
      return {
        title: nl ? `Bus gewisseld · ${to}` : `Van switched · ${to}`,
        body: from
          ? nl
            ? `${d.name} neemt ${to} in plaats van ${from} · ${dayLabel(s.day, l)} ${times(s)}`.trim()
            : `${d.name} takes ${to} instead of ${from} · ${dayLabel(s.day, l)} ${times(s)}`.trim()
          : `${d.name} · ${dayLabel(s.day, l)} ${times(s)}`.trim(),
        url: `/driver/team?day=${s.day}`,
        tag,
      };
    }
    case "team_request": {
      if (d.type === "swap") {
        const s = shift!;
        return {
          title: nl ? "Ruil wacht op jou" : "Swap waiting on you",
          body: `${d.from} → ${d.to} · ${dayLabel(s.day, l)} ${times(s)}`.trim(),
          url: "/driver/team/requests",
          tag,
        };
      }
      const range = dayRange(String(d.starts_on), String(d.ends_on), l);
      const kind = LEAVE[l][String(d.kind)] ?? String(d.kind);
      return {
        title: nl ? `Verlofaanvraag ${d.name}` : `Leave request from ${d.name}`,
        body: `${cap(range)} · ${kind}`,
        url: "/driver/team/requests",
        tag,
      };
    }
    case "team_weekly": {
      const n = (k: string) => Number(d[k] ?? 0);
      const week = isoWeek(String(d.week_start));
      const parts = nl
        ? [`${n("shifts")} diensten`, `${n("late")} te laat`, `${n("no_show")} niet verschenen`, `${n("sick")} ziek`, `${n("damage") + n("incidents")} schade/incidenten`]
        : [`${n("shifts")} shifts`, `${n("late")} late`, `${n("no_show")} no-show`, `${n("sick")} sick`, `${n("damage") + n("incidents")} damage/incidents`];
      const next = d.published
        ? nl
          ? `Deze week: ${n("planned")} gepland.`
          : `This week: ${n("planned")} planned.`
        : nl
          ? "Deze week is nog niet gepubliceerd."
          : "This week isn't published yet.";
      return {
        title: nl ? `Week ${week} van je team` : `Your team's week ${week}`,
        body: `${parts.join(" · ")}. ${next}`,
        url: "/driver/team",
        tag,
      };
    }
    case "welcome":
    default:
      return {
        title: nl ? "Meldingen staan aan" : "Notifications are on",
        body: nl ? "Voor je diensten, documenten en loon." : "For your shifts, documents and pay.",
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
                  urgency: URGENT.test(item.kind) ? webpush.Urgency.High : webpush.Urgency.Normal,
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
