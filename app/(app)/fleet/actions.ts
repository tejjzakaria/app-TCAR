"use server";

/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { requireAccess } from "@/lib/supabase/server";
import { PHOTO_KINDS } from "@/lib/van-check";

export type CheckPhoto = { kind: string; url: string | null; takenAt: string | null };

/**
 * Short-lived links to a van check's photos, for the Fleet page. Row Level
 * Security decides: only people with Fleet access can read the check and open
 * its files.
 */
export async function vanCheckPhotos(checkId: string): Promise<{ ok: true; photos: CheckPhoto[] } | { ok: false }> {
  const { supabase, allowed } = await requireAccess("fleet", 1);
  if (!allowed || typeof checkId !== "string" || !/^[0-9a-f-]{36}$/i.test(checkId)) return { ok: false };

  const { data, error } = await supabase.from("van_checks").select("photos").eq("id", checkId).maybeSingle();
  if (error || !data) return { ok: false };
  const photos = (data.photos ?? {}) as Record<string, { path: string; taken_at: string }>;
  const paths = PHOTO_KINDS.map((k) => photos[k]?.path).filter((p): p is string => Boolean(p));
  const signed = paths.length ? await supabase.storage.from("van-checks").createSignedUrls(paths, 600) : { data: [], error: null };
  if (signed.error) return { ok: false };
  const urlOf = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));

  return {
    ok: true,
    photos: PHOTO_KINDS.map((k) => ({
      kind: k,
      url: photos[k] ? (urlOf.get(photos[k].path) ?? null) : null,
      takenAt: photos[k]?.taken_at ?? null,
    })),
  };
}
