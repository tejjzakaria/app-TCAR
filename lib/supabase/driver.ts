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
import { after } from "next/server";
import { cache } from "react";
import { isVanCheckItem, VAN_CHECK_ITEMS, type ItemReason, type PhotosReason, type VanCheckItem } from "@/lib/van-check-rule";
import { DRIVER_COOKIE, SUPABASE_KEY, SUPABASE_URL, supabaseConfigured } from "./env";

/**
 * Supabase client for the driver app on the server, on the driver's own
 * session cookie. Driver accounts read nothing directly: only the driver_*
 * database functions answer them.
 */
export async function createDriverClient() {
  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookieOptions: { name: DRIVER_COOKIE },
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

/** The office's contact details and the deadlines it sets, from Settings → Company. */
export type DriverOffice = {
  name: string;
  phone: string | null;
  /** The WhatsApp number; the phone number when none is set. */
  whatsapp: string | null;
  email: string | null;
  /** ISO weekday (1 = Monday) and "HH:MM" by which hours are approved. */
  hoursDay: number;
  hoursTime: string;
  /** "HH:MM" before which drivers report sick. */
  sickBefore: string;
  /** Hours of notice to swap a shift. */
  swapHours: number;
  /** Working days the office takes to check a document. */
  reviewDays: number;
};

type RawOffice = {
  name: string;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  hours_day: number | null;
  hours_time: string | null;
  sick_before: string | null;
  swap_hours: number | null;
  review_days: number | null;
};

export type DriverMe = {
  id: string;
  fullName: string;
  firstName: string;
  phone: string | null;
  licences: string;
  startedOn: string | null;
  today: string;
  placements: { partner: string; depot: string }[];
  office: DriverOffice | null;
  /** Office messages they have not opened yet. */
  unreadMessages: number;
  /** The email they sign in with. */
  email: string | null;
  ibanLast4: string | null;
  licenceExpires: string | null;
  shiftReminders: boolean;
  /** Documents that expired, expire within 30 days, are missing or were asked for, with nothing sent yet. */
  docsAttention: number;
  /** Documents the office asked for with the login and not sent yet: the app opens only on /driver/start until none are left. */
  docsDue: string[];
};

type RawMe = {
  id: string;
  full_name: string;
  first_name: string;
  phone: string | null;
  licences: string;
  started_on: string | null;
  today: string;
  placements: { partner: string; depot: string }[] | null;
  office: RawOffice | null;
  unread_messages: number | null;
  email: string | null;
  iban_last4: string | null;
  licence_expires: string | null;
  shift_reminders: boolean | null;
  docs_attention: number | null;
};

type DriverLookup =
  | { state: "ok"; supabase: Awaited<ReturnType<typeof createDriverClient>>; me: DriverMe }
  | { state: "signed-out" | "gone" | "other-device" };

/**
 * The signed-in driver, without redirecting: "signed-out" without a session,
 * "other-device" when they signed in on another phone since (one phone at a
 * time), "gone" when the account is no longer linked to a driver who works
 * with us. Cached per request, so the layout's tab bar and the page share it.
 */
export const getDriver = cache(async (): Promise<DriverLookup> => {
  // Render per request, and allow clock reads (token expiry uses Date.now()).
  await cookies();
  await io();
  if (!supabaseConfigured) return { state: "signed-out" };
  const supabase = await createDriverClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return { state: "signed-out" };

  const [{ data, error }, due] = await Promise.all([supabase.rpc("driver_me"), supabase.rpc("driver_docs_due")]);
  if (error) throw new Error(error.message);
  const r = data as RawMe | null;
  if (!r) {
    const { data: why } = await supabase.rpc("driver_session_state");
    return { state: why === "other_device" ? "other-device" : "gone" };
  }
  // Note that the app was opened, for the office's overview. Written at most
  // every five minutes; a failure here never blocks the app.
  after(async () => {
    await supabase.rpc("driver_seen");
  });
  const o = r.office;

  const me: DriverMe = {
    id: r.id,
    fullName: r.full_name,
    firstName: r.first_name,
    phone: r.phone,
    licences: r.licences,
    startedOn: r.started_on,
    today: r.today,
    placements: r.placements ?? [],
    office: o
      ? {
          name: o.name,
          phone: o.phone,
          whatsapp: o.whatsapp ?? o.phone,
          email: o.email,
          hoursDay: o.hours_day ?? 2,
          hoursTime: o.hours_time ?? "12:00",
          sickBefore: o.sick_before ?? "06:00",
          swapHours: o.swap_hours ?? 48,
          reviewDays: o.review_days ?? 1,
        }
      : null,
    unreadMessages: r.unread_messages ?? 0,
    email: r.email ?? null,
    ibanLast4: r.iban_last4 ?? null,
    licenceExpires: r.licence_expires ?? null,
    shiftReminders: r.shift_reminders ?? true,
    docsAttention: r.docs_attention ?? 0,
    // Before the migration (20261208230000) the function is missing: nothing is due.
    docsDue: due.error ? [] : ((due.data ?? []) as string[]),
  };
  return { state: "ok", supabase, me };
});

/**
 * The signed-in driver. Redirects to the sign-in page without a session, to
 * /driver/sign-in?other=1 when they signed in on another phone since, and to
 * /driver/sign-in?gone=1 when the account is no longer linked to a driver who
 * works with us. While documents the office asked for are due, every page
 * sends the driver to /driver/start.
 */
export const requireDriver = cache(async () => {
  const d = await requireDriverSignedIn();
  // Documents the office asked for come first: until they are sent, only the upload screen opens.
  if (d.me.docsDue.length > 0) redirect("/driver/start");
  return d;
});

/** The signed-in driver, like requireDriver, but also while documents are still due (for /driver/start). */
export const requireDriverSignedIn = cache(async () => {
  const d = await getDriver();
  if (d.state !== "ok") redirect(d.state === "other-device" ? "/driver/sign-in?other=1" : d.state === "gone" ? "/driver/sign-in?gone=1" : "/driver/sign-in");
  return { supabase: d.supabase, me: d.me };
});

/**
 * The document types the signed-in driver may send from files; the rest only
 * with the app's camera (all of them before migration 20261209010000).
 */
export const loadPhotoFiles = cache(async (): Promise<string[]> => {
  const { supabase } = await requireDriverSignedIn();
  const { data, error } = await supabase.rpc("driver_photo_files");
  return !error && Array.isArray(data) ? (data as string[]) : [];
});

export type DriverShift = {
  id: string;
  day: string;
  partner: string;
  depot: string;
  district: string;
  route: string | null;
  vehicle: string | null;
  startsAt: string | null;
  endsAt: string | null;
  note: string | null;
  changed: boolean;
};

export type DriverWeek = { today: string; weekStart: string; published: boolean; shifts: DriverShift[] };

type RawWeek = {
  today: string;
  week_start: string;
  published: boolean;
  shifts: {
    id: string;
    day: string;
    partner: string;
    depot: string;
    district: string;
    route: string | null;
    vehicle: string | null;
    starts_at: string | null;
    ends_at: string | null;
    note: string | null;
    cancelled: boolean;
    changed: boolean;
  }[];
};

/** The signed-in driver's shifts in the week starting on `monday` (this week when null). */
export async function loadDriverWeek(monday: string | null): Promise<DriverWeek> {
  const { supabase } = await requireDriver();
  const { data, error } = await supabase.rpc("driver_week", monday ? { week_start: monday } : {});
  if (error) throw new Error(error.message);
  const r = data as RawWeek | null;
  if (!r) redirect("/driver/sign-in?gone=1");
  return {
    today: r.today,
    weekStart: r.week_start,
    published: r.published,
    // A shift taken off the day is gone (migration 20261209200000 leaves it
    // out; this keeps it so before that migration too).
    shifts: (r.shifts ?? []).filter((s) => !s.cancelled).map((s) => ({
      id: s.id,
      day: s.day,
      partner: s.partner,
      depot: s.depot,
      district: s.district,
      route: s.route,
      vehicle: s.vehicle,
      startsAt: s.starts_at,
      endsAt: s.ends_at,
      note: s.note,
      changed: s.changed,
    })),
  };
}

/**
 * The office phone number for the sign-in page, read before anyone is signed
 * in (driver_office_phone is open to everyone). Null when not on file.
 */
export async function loadOfficePhone(): Promise<string | null> {
  if (!supabaseConfigured) return null;
  const db = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: { getAll: () => [], setAll: () => {} },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.rpc("driver_office_phone");
  return !error && typeof data === "string" ? data : null;
}

export type DriverCheck = {
  id: string;
  plate: string;
  /** "planned": started without the scan, for the planned van (migration 20261209160000). */
  method: "plate" | "qr" | "typed" | "planned";
  matched: boolean;
  photos: string[];
  damage: boolean | null;
  damageNote: string | null;
  completedAt: string | null;
  /** The check has (or needs) photos or the damage question. False: the QR scan was enough today. */
  withPhotos: boolean;
  /** Why the photos are asked (migration 20261209120000). */
  photosReason: PhotosReason | null;
  /** What this check asks: the QR scan, the photos by kind, the damage question (migration 20261209160000). */
  items: VanCheckItem[];
};

/** What today's van check asks, per item, and why (null: not known). Only the items asked are in it. */
export type DriverPlan = Partial<Record<VanCheckItem, ItemReason | null>>;

/** A break the driver started (and ended) in the app (migration 20261209170000). */
export type DriverBreak = { id: string; start: string; end: string | null };

export type DriverClock = {
  in: string;
  out: string | null;
  breakMinutes: number | null;
  /** The database clocked them out at the planned end (migration 20261209110000). */
  auto: boolean;
  /** While clocked in: when the database will clock them out. Null before that migration. */
  autoAt: string | null;
  /** The breaks taken; null before migration 20261209170000 (no break buttons then). */
  breaks: DriverBreak[] | null;
};

/**
 * Whether today's van check asks for the six photos, and why (Settings → Van
 * check). From the check once scanned; before that what the rule says for the
 * planned van. Always needed before migration 20261209120000.
 */
export type DriverPhotos = { needed: boolean; reason: PhotosReason | null };

/**
 * The timecard a FedEx shift asks for before clocking out (migration
 * 20261209150000): needed, and when it was sent. Never needed before it.
 */
export type DriverTimecard = { needed: boolean; at: string | null };

/**
 * What the driver's other shifts of the same day already hold, once clocked
 * out: the minutes between clock-in and clock-out, and their break. The break
 * reminder counts the whole day (migration 20261209180000; zero before it).
 */
export type DriverEarlier = { workedMinutes: number; breakMinutes: number };

/** Today's shift as the van check and the clock see it. */
export type DriverTodayShift = Omit<DriverShift, "cancelled" | "changed"> & {
  check: DriverCheck | null;
  /** What the van check asks today (the check's items once it is there). */
  plan: DriverPlan;
  photos: DriverPhotos;
  clock: DriverClock | null;
  timecard: DriverTimecard;
  earlier: DriverEarlier;
};

type RawTodayShift = {
  id: string;
  day: string;
  partner: string;
  depot: string;
  district: string;
  route: string | null;
  vehicle: string | null;
  starts_at: string | null;
  ends_at: string | null;
  note: string | null;
  check: {
    id: string;
    plate: string;
    method: DriverCheck["method"];
    matched: boolean;
    photos: string[] | null;
    damage: boolean | null;
    damage_note: string | null;
    completed_at: string | null;
    /** Since migration 20261209120000. */
    with_photos?: boolean;
    photos_reason?: PhotosReason | null;
    /** Since migration 20261209160000. */
    items?: string[];
  } | null;
  /** Since migration 20261209120000. */
  photos?: { needed: boolean; reason: PhotosReason | null };
  /** Since migration 20261209160000. */
  plan?: Record<string, string | null>;
  /** auto and auto_at since migration 20261209110000; breaks since 20261209170000. */
  clock: {
    in: string;
    out: string | null;
    break_minutes: number | null;
    auto?: boolean;
    auto_at?: string | null;
    breaks?: DriverBreak[];
  } | null;
  /** Since migration 20261209150000. */
  timecard?: { needed: boolean; at: string | null };
  /** Since migration 20261209180000, in `shifts` only. */
  earlier?: { worked_minutes: number; break_minutes: number };
};

const REASONS = new Set(["every_shift", "first", "asked", "van_changed", "schedule", "no_van", "switched"]);

/** The plan as the database sends it, known items and reasons only. */
function readPlan(raw: Record<string, string | null>): DriverPlan {
  const out: DriverPlan = {};
  for (const [k, v] of Object.entries(raw)) {
    if (isVanCheckItem(k)) out[k] = typeof v === "string" && REASONS.has(v) ? (v as ItemReason) : null;
  }
  return out;
}

/** Before migration 20261209160000: the scan always, and the six photos with the damage question together. */
function legacyItems(withPhotos: boolean): VanCheckItem[] {
  return withPhotos ? [...VAN_CHECK_ITEMS] : ["qr"];
}

function legacyPlan(withPhotos: boolean, reason: PhotosReason | null): DriverPlan {
  return Object.fromEntries(legacyItems(withPhotos).map((i) => [i, i === "qr" ? "every_shift" : reason]));
}

function readTodayShift(s: RawTodayShift): DriverTodayShift {
  return {
    id: s.id,
    day: s.day,
    partner: s.partner,
    depot: s.depot,
    district: s.district,
    route: s.route,
    vehicle: s.vehicle,
    startsAt: s.starts_at,
    endsAt: s.ends_at,
    note: s.note,
    check: s.check && {
      id: s.check.id,
      plate: s.check.plate,
      method: s.check.method,
      matched: s.check.matched,
      photos: s.check.photos ?? [],
      damage: s.check.damage,
      damageNote: s.check.damage_note,
      completedAt: s.check.completed_at,
      withPhotos: s.check.with_photos ?? true,
      photosReason: s.check.photos_reason ?? null,
      items: s.check.items ? s.check.items.filter(isVanCheckItem) : legacyItems(s.check.with_photos ?? true),
    },
    plan: s.plan ? readPlan(s.plan) : legacyPlan(s.check ? (s.check.with_photos ?? true) : (s.photos?.needed ?? true), s.photos?.reason ?? null),
    photos: s.photos ?? { needed: true, reason: null },
    clock: s.clock && {
      in: s.clock.in,
      out: s.clock.out,
      breakMinutes: s.clock.break_minutes,
      auto: s.clock.auto ?? false,
      autoAt: s.clock.auto_at ?? null,
      breaks: s.clock.breaks ?? null,
    },
    timecard: s.timecard ?? { needed: false, at: null },
    earlier: { workedMinutes: s.earlier?.worked_minutes ?? 0, breakMinutes: s.earlier?.break_minutes ?? 0 },
  };
}

/**
 * What the driver works on now. `shifts`: every shift they may check or clock
 * for (today's, and one from yesterday still clocked in), in order; a driver
 * may start any one not done yet, one clocked in at a time. `shift`: the one
 * the app suggests (clocked in, else a van check under way, else the first not
 * clocked out). Before migration 20261209180000 `shifts` holds just `shift`.
 */
export async function loadDriverToday(): Promise<{ today: string; shift: DriverTodayShift | null; shifts: DriverTodayShift[] }> {
  const { supabase } = await requireDriver();
  const { data, error } = await supabase.rpc("driver_today");
  if (error) throw new Error(error.message);
  const r = data as { today: string; shift: RawTodayShift | null; shifts?: RawTodayShift[] } | null;
  if (!r) redirect("/driver/sign-in?gone=1");
  const shift = r.shift ? readTodayShift(r.shift) : null;
  const shifts = r.shifts ? r.shifts.map(readTodayShift) : shift ? [shift] : [];
  // The suggested shift with its `earlier` (only the list carries it).
  return { today: r.today, shift: shift && (shifts.find((x) => x.id === shift.id) ?? shift), shifts };
}

/** A clocked-out FedEx shift that still has no timecard (clocked out automatically). */
export type MissingTimecard = { id: string; day: string; route: string | null; district: string };

/**
 * The driver's shifts of the last 7 days that still need their timecard,
 * newest first. None before migration 20261209150000.
 */
export async function loadDriverTimecardsMissing(): Promise<MissingTimecard[]> {
  const { supabase } = await requireDriver();
  const { data, error } = await supabase.rpc("driver_timecards_missing");
  if (error) {
    // The function is not there yet (migration not applied).
    if (error.code === "PGRST202" || /driver_timecards_missing/.test(error.message)) return [];
    throw new Error(error.message);
  }
  return (data ?? []) as MissingTimecard[];
}
