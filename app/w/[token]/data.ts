/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

/** A link secret as the database makes them: 32 URL-safe characters. */
export const TOKEN = /^[A-Za-z0-9_-]{32}$/;

/**
 * A Supabase client without anyone's session: the link page runs as "anon"
 * even when an office user has the portal open in the same browser. The
 * database functions check the link secret themselves.
 */
export function linkClient() {
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: { getAll: () => [], setAll: () => {} },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type LinkShift = {
  day: string;
  partner: string;
  depot: string;
  route: string | null;
  vehicle: string | null;
  startsAt: string | null;
  endsAt: string | null;
  changed: boolean;
};

export type LinkData = {
  firstName: string;
  weekStart: string;
  today: string;
  note: string | null;
  answeredAt: string | null;
  /** The driver's answer per day: true, false, or missing. */
  days: Record<string, boolean>;
  published: boolean;
  shifts: LinkShift[];
};

type Raw = {
  first_name: string | null;
  week_start: string;
  today: string;
  note: string | null;
  answered_at: string | null;
  days: Record<string, boolean>;
  published: boolean;
  shifts: {
    day: string;
    partner: string;
    depot: string;
    route: string | null;
    vehicle: string | null;
    starts_at: string | null;
    ends_at: string | null;
    cancelled: boolean;
    changed: boolean;
  }[];
};

/** The link's week, or null when the link is unknown or expired. */
export async function loadLink(token: string): Promise<LinkData | null> {
  if (!TOKEN.test(token)) return null;
  const { data, error } = await linkClient().rpc("availability_link", { link: token });
  if (error) throw new Error(error.message);
  const r = data as Raw | null;
  if (!r) return null;
  return {
    firstName: r.first_name ?? "",
    weekStart: r.week_start,
    today: r.today,
    note: r.note,
    answeredAt: r.answered_at,
    days: r.days ?? {},
    published: r.published,
    // A shift taken off the day is gone (left out since migration 20261209200000).
    shifts: (r.shifts ?? []).filter((s) => !s.cancelled).map((s) => ({
      day: s.day,
      partner: s.partner,
      depot: s.depot,
      route: s.route,
      vehicle: s.vehicle,
      startsAt: s.starts_at,
      endsAt: s.ends_at,
      changed: s.changed,
    })),
  };
}
