"use server";

/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { getT } from "@/lib/i18n/server";
import { requireAccess } from "@/lib/supabase/server";
import type { ArchiveKind, ArchiveResult, RestoreResult, Skipped } from "./types";

/** What each kind needs: the access area, the database functions and the pages that list them. */
const KINDS = {
  drivers: {
    area: "drivers",
    archive: "archive_drivers",
    restore: "restore_drivers",
    paths: ["/drivers", "/planning", "/fleet", "/placements"],
  },
  vehicles: { area: "fleet", archive: "archive_vehicles", restore: "restore_vehicles", paths: ["/fleet", "/planning"] },
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX = 1000;

function cleanIds(ids: unknown): string[] | null {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX) return null;
  return ids.every((id) => typeof id === "string" && UUID.test(id)) ? [...new Set(ids as string[])] : null;
}

/**
 * Archives drivers or vehicles that are safe to archive (see migration
 * 20261208190000_archive.sql) and says which were left out and why. With
 * force, all but the Amazon ones are archived, and their open placements and
 * van assignments end today.
 */
export async function archiveRecords(kind: ArchiveKind, ids: string[], reason: string | null, force: boolean): Promise<ArchiveResult> {
  const t = (await getT("table")).archive;
  const k = KINDS[kind];
  if (!k) return { ok: false, error: t.failed("unknown kind") };
  const { supabase, allowed } = await requireAccess(k.area, 2);
  if (!allowed) return { ok: false, error: t.failed((await getT("common")).notAllowed) };
  const list = cleanIds(ids);
  if (!list) return { ok: false, error: t.failed("invalid selection") };
  const why = typeof reason === "string" ? reason.trim().slice(0, 300) || null : null;

  const { data, error } = await supabase.rpc(k.archive, { ids: list, reason: why, force: force === true });
  if (error) {
    if (error.code === "42883" || error.code === "PGRST202") return { ok: false, error: t.notReady };
    if (error.hint === "placements") return { ok: false, error: t.needsPlacements };
    return { ok: false, error: t.failed(error.message) };
  }
  const res = (data ?? {}) as { archived?: string[]; skipped?: Skipped[] };
  for (const p of k.paths) revalidatePath(p);
  return { ok: true, archived: res.archived ?? [], skipped: res.skipped ?? [] };
}

/** Puts archived drivers or vehicles back in the lists. */
export async function restoreRecords(kind: ArchiveKind, ids: string[]): Promise<RestoreResult> {
  const t = (await getT("table")).archive;
  const k = KINDS[kind];
  if (!k) return { ok: false, error: t.restoreFailed("unknown kind") };
  const { supabase, allowed } = await requireAccess(k.area, 2);
  if (!allowed) return { ok: false, error: t.restoreFailed((await getT("common")).notAllowed) };
  const list = cleanIds(ids);
  if (!list) return { ok: false, error: t.restoreFailed("invalid selection") };

  const { data, error } = await supabase.rpc(k.restore, { ids: list });
  if (error) {
    if (error.code === "42883" || error.code === "PGRST202") return { ok: false, error: t.notReady };
    return { ok: false, error: t.restoreFailed(error.message) };
  }
  for (const p of k.paths) revalidatePath(p);
  return { ok: true, restored: Number(data ?? 0) };
}
