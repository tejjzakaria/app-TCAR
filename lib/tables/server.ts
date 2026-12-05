/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { revalidatePath } from "next/cache";
import type { CurrentUser } from "@/lib/supabase/server";
import { tableDef } from "./registry";
import { AREAS } from "@/lib/access";
import { canEdit, canRemove, type FieldValue, type Related, type TableDef } from "./types";
import { parseField } from "./validate";

type Supabase = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type RowResult = { ok: true } | { ok: false; error: string; field?: string };
export type Impact = {
  cascades: { label: string; count: number }[];
  unlinks: { label: string; count: number }[];
  blockers: { label: string; count: number }[];
  note: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEXT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_DELETE = 200;

const validId = (def: TableDef, id: unknown): id is string => typeof id === "string" && (def.idKind === "uuid" ? UUID : TEXT_ID).test(id);
/** "people who can edit Fleet & equipment" / "people with full access". */
const who = (def: TableDef, level: "edit" | "delete") => {
  const area = def.area && AREAS.find((a) => a.key === def.area);
  return area ? `people allowed to ${level === "edit" ? "edit" : "delete in"} ${area.label}` : "people with full access";
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A database error as something the person can act on. */
function friendly(def: TableDef, error: { code?: string; message: string }, field?: string): string {
  const label = field ? (def.fields[field]?.label ?? field).toLowerCase() : "value";
  if (error.code === "23505") return `Another ${def.one} already has this ${label}.`;
  if (error.code === "23514") return `That ${label} is not allowed here.`;
  if (error.code === "23503") return `This ${def.one} is still used elsewhere.`;
  if (error.code === "42501") return `You cannot change this ${def.one}.`;
  return `Could not save: ${error.message}`;
}

/** Team members: nobody locks themselves out, and one active member with full access always stays. */
export async function teamGuard(
  supabase: Supabase,
  user: CurrentUser,
  ids: string[],
  change: { fullAccess?: boolean; active?: FieldValue; access?: boolean } | "delete",
) {
  const { data: rows } = await supabase.from("team_members").select("id, email, full_access, active").in("id", ids);
  const touched = (rows ?? []) as { id: string; email: string | null; full_access: boolean; active: boolean }[];
  const losesFull = (r: { full_access: boolean; active: boolean }) =>
    r.full_access && r.active && (change === "delete" || change.fullAccess === false || change.active === false);
  const isMe = (r: { email: string | null }) => r.email?.toLowerCase() === user.email.toLowerCase();
  if (touched.some((r) => isMe(r) && (change === "delete" || losesFull(r) || change.active === false || change.access))) {
    return "You cannot change your own access. Ask someone else with full access.";
  }
  const leaving = touched.filter(losesFull).length;
  if (leaving) {
    const { count } = await supabase
      .from("team_members")
      .select("id", { count: "exact", head: true })
      .eq("full_access", true)
      .eq("active", true);
    if ((count ?? 0) - leaving < 1) return "At least one active team member needs full access.";
  }
  return null;
}

/** Saves one or more fields of one row, checked against the registry. */
export async function updateRow(supabase: Supabase, user: CurrentUser, table: string, id: unknown, patch: unknown): Promise<RowResult> {
  const def = tableDef(table);
  if (!def) return { ok: false, error: "This table cannot be edited." };
  if (!validId(def, id)) return { ok: false, error: `Unknown ${def.one}.` };
  if (!canEdit(user, def)) return { ok: false, error: `Only ${who(def, "edit")} can change ${def.one}s.` };
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return { ok: false, error: "Nothing to save." };

  const values: Record<string, FieldValue> = {};
  for (const [field, raw] of Object.entries(patch as Record<string, unknown>)) {
    const fd = Object.hasOwn(def.fields, field) ? def.fields[field] : null;
    if (!fd) return { ok: false, error: `${field} cannot be changed here.` };
    const parsed = parseField(fd, raw);
    if (!parsed.ok) return { ok: false, error: parsed.error, field };
    values[field] = parsed.value;
  }
  const fields = Object.keys(values);
  if (!fields.length) return { ok: false, error: "Nothing to save." };

  // Dates that may not come before another date of the same row, and name parts.
  const pairs = Object.entries(def.fields).filter(([f, fd]) => fd.notBefore && (f in values || fd.notBefore in values));
  const nameChange = table === "drivers" && ["first_name", "name_prefix", "last_name"].some((f) => f in values);
  const need = [
    ...new Set([...pairs.flatMap(([f, fd]) => [f, fd.notBefore!]), ...(nameChange ? ["first_name", "name_prefix", "last_name"] : [])]),
  ];
  if (need.length) {
    const { data: current, error } = await supabase
      .from(table)
      .select(need.join(", "))
      .eq("id", id)
      .maybeSingle<Record<string, FieldValue>>();
    if (error || !current) return { ok: false, error: `This ${def.one} no longer exists.` };
    const merged = { ...current, ...values };
    for (const [f, fd] of pairs) {
      const a = merged[f];
      const b = merged[fd.notBefore!];
      if (typeof a === "string" && typeof b === "string" && a < b) {
        return {
          ok: false,
          error: `${fd.label} cannot be before ${def.fields[fd.notBefore!]?.label.toLowerCase() ?? "the start"}.`,
          field: f,
        };
      }
    }
    if (nameChange) {
      const full = [merged.first_name, merged.name_prefix, merged.last_name].filter((p) => typeof p === "string" && p).join(" ");
      if (!full) return { ok: false, error: "A driver needs a name.", field: "last_name" };
      (values as Record<string, FieldValue>).full_name = full;
    }
  }

  if (table === "team_members" && "active" in values) {
    const stop = await teamGuard(supabase, user, [id], { active: values.active });
    if (stop) return { ok: false, error: stop };
  }

  const { data, error } = await supabase.from(table).update(values).eq("id", id).select("id");
  if (error) return { ok: false, error: friendly(def, error, fields[0]), field: fields[0] };
  if (!data?.length) return { ok: false, error: `This ${def.one} no longer exists, or you cannot change it.` };

  revalidatePath("/", "layout");
  return { ok: true };
}

async function count(supabase: Supabase, r: Related, ids: string[]) {
  const { count: n } = await supabase.from(r.table).select("*", { count: "exact", head: true }).in(r.column, ids);
  return n ?? 0;
}

/** What deleting a row would take with it, for the confirmation. */
export async function deleteImpact(
  supabase: Supabase,
  user: CurrentUser,
  table: string,
  ids: unknown,
): Promise<{ ok: true; impact: Impact } | { ok: false; error: string }> {
  const def = tableDef(table);
  if (!def) return { ok: false, error: "This table cannot be edited." };
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_DELETE || !ids.every((id) => validId(def, id)))
    return { ok: false, error: "Invalid selection." };
  if (!canRemove(user, def)) return { ok: false, error: `Only ${who(def, "delete")} can delete ${def.one}s.` };
  const list = async (rels: Related[] = []) =>
    (await Promise.all(rels.map(async (r) => ({ r, n: await count(supabase, r, ids) }))))
      .filter((x) => x.n > 0)
      .map(({ r, n }) => ({ label: `${n.toLocaleString("en-US")} ${n === 1 ? r.one : r.many}`, count: n }));
  const [cascades, unlinks, blockers] = await Promise.all([list(def.cascades), list(def.unlinks), list(def.blockers)]);
  return { ok: true, impact: { cascades, unlinks, blockers, note: def.note ?? null } };
}

/** Files in Storage that belong to the rows, removed after the rows are gone. */
async function filesOf(supabase: Supabase, table: string, ids: string[]): Promise<{ bucket: string; paths: string[] }[]> {
  if (table === "partner_statements") {
    const { data } = await supabase.from("partner_statements").select("file_path").in("id", ids);
    return [{ bucket: "partner-statements", paths: (data ?? []).map((r) => r.file_path as string).filter(Boolean) }];
  }
  if (table === "driver_documents") {
    const { data } = await supabase.from("driver_documents").select("file_path").in("id", ids);
    return [{ bucket: "driver-documents", paths: (data ?? []).map((r) => r.file_path as string).filter(Boolean) }];
  }
  if (table === "drivers") {
    // Everything in each driver's folder: document scans and the scans read when they were added.
    const storage = supabase.storage.from("driver-documents");
    const paths = (
      await Promise.all(ids.map(async (id) => ((await storage.list(id, { limit: 1000 })).data ?? []).map((f) => `${id}/${f.name}`)))
    ).flat();
    const { data } = await supabase.from("driver_documents").select("file_path").in("driver_id", ids);
    return [
      { bucket: "driver-documents", paths: [...new Set([...paths, ...(data ?? []).map((r) => r.file_path as string).filter(Boolean)])] },
    ];
  }
  return [];
}

/** Deletes rows (with what cascades in the database), then their files. */
export async function deleteRows(supabase: Supabase, user: CurrentUser, table: string, ids: unknown): Promise<RowResult> {
  const def = tableDef(table);
  if (!def) return { ok: false, error: "This table cannot be edited." };
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_DELETE || !ids.every((id) => validId(def, id)))
    return { ok: false, error: "Invalid selection." };
  if (!canRemove(user, def)) return { ok: false, error: `Only ${who(def, "delete")} can delete ${def.one}s.` };
  const list = [...new Set(ids as string[])];

  for (const b of def.blockers ?? []) {
    const n = await count(supabase, b, list);
    if (n) return { ok: false, error: `${cap(def.one)} has ${n} ${n === 1 ? b.one : b.many}; delete or move those first.` };
  }
  if (table === "team_members") {
    const stop = await teamGuard(supabase, user, list, "delete");
    if (stop) return { ok: false, error: stop };
  }

  const files = await filesOf(supabase, table, list);
  const { data, error } = await supabase.from(table).delete().in("id", list).select("id");
  if (error) return { ok: false, error: friendly(def, error) };
  if ((data?.length ?? 0) !== list.length) {
    return {
      ok: false,
      error: data?.length
        ? `Only ${data.length} of ${list.length} could be deleted.`
        : `This ${def.one} no longer exists, or you cannot delete it.`,
    };
  }
  for (const f of files) {
    for (let i = 0; i < f.paths.length; i += 100) await supabase.storage.from(f.bucket).remove(f.paths.slice(i, i + 100));
  }

  revalidatePath("/", "layout");
  return { ok: true };
}
