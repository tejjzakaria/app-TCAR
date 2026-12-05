/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { todayIso } from "@/lib/dates";
import { getFormat, getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import type { Application, ApplicationsData, AppState } from "./view";

const RECENT_DAYS = 7;

type Row = {
  id: string;
  full_name: string;
  source: string;
  licences: string | null;
  experience: string | null;
  languages: string | null;
  area: string | null;
  note: string | null;
  state: string;
  created_at: string;
};

const STATES: readonly AppState[] = ["new", "invited", "declined"];

/** Everything the Applications page shows, read as the signed-in user. */
export async function loadApplications(): Promise<ApplicationsData> {
  const { supabase } = await requireUser();
  const [t, f] = await Promise.all([getT("applications"), getFormat()]);
  const today = todayIso();
  const now = new Date();

  const { data, error } = await supabase
    .from("applications")
    .select("id, full_name, source, licences, experience, languages, area, note, state, created_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error(t.errors.loadFailed(error.message));

  const rows = (data ?? []) as Row[];
  const weekAgo = now.getTime() - RECENT_DAYS * 86_400_000;
  const apps: Application[] = rows.map((r) => ({
    id: r.id,
    name: r.full_name,
    when: f.ago(r.created_at, now),
    source: r.source,
    lic: r.licences,
    exp: r.experience,
    lang: r.languages,
    area: r.area,
    note: r.note,
    recent: new Date(r.created_at).getTime() >= weekAgo,
    thisMonth: todayIso(new Date(r.created_at)).slice(0, 7) === today.slice(0, 7),
    raw: pickRaw(r, ["full_name", "source", "licences", "experience", "languages", "area", "note", "state"]),
  }));
  const state: Record<string, AppState> = Object.fromEntries(
    rows.map((r) => [r.id, STATES.includes(r.state as AppState) ? (r.state as AppState) : "new"]),
  );

  return { apps, state };
}
