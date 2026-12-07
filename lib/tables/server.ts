/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { revalidatePath } from "next/cache";
import type { CurrentUser } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { deleteNote, fieldDef, isTableKey, lowerLabel, nounOf, tableDef, type TableKey } from "./registry";
import { canEdit, canRemove, type FieldValue, type Related, type TableDef, type TableTexts } from "./types";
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
/** The delete confirmation counts for up to this many rows at once (the bulk bar's limit); the deletes go in parts of MAX_DELETE. */
const MAX_IMPACT = 1000;

const validId = (def: TableDef, id: unknown): id is string => typeof id === "string" && (def.idKind === "uuid" ? UUID : TEXT_ID).test(id);
/** "Only people allowed to edit Fleet & equipment can change vehicles." / "… with full access …". */
async function onlyWho(t: TableTexts, def: TableDef, level: "edit" | "delete") {
  const area = def.area ? (await getT("access")).areas[def.area].label : null;
  return level === "edit" ? t.onlyEdit(area, nounOf(t, def)) : t.onlyDelete(area, nounOf(t, def));
}

/** A database error as something the person can act on. */
function friendly(t: TableTexts, table: TableKey, def: TableDef, error: { code?: string; message: string }, field?: string): string {
  const label = field ? lowerLabel(fieldDef(t, table, field)?.label ?? field) : null;
  const noun = nounOf(t, def);
  if (error.code === "23505") return t.duplicate(noun, label);
  if (error.code === "23514") return t.notAllowedValue(label);
  if (error.code === "23503") return t.stillUsed(noun);
  if (error.code === "42501") return t.cannotChange(noun);
  return t.couldNotSave(error.message);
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
    return (await getT("table")).ownAccess;
  }
  const leaving = touched.filter(losesFull).length;
  if (leaving) {
    const { count } = await supabase
      .from("team_members")
      .select("id", { count: "exact", head: true })
      .eq("full_access", true)
      .eq("active", true);
    if ((count ?? 0) - leaving < 1) return (await getT("table")).lastFullAccess;
  }
  return null;
}

/** Saves one or more fields of one row, checked against the registry. */
export async function updateRow(supabase: Supabase, user: CurrentUser, table: string, id: unknown, patch: unknown): Promise<RowResult> {
  const t = await getT("table");
  const def = tableDef(table);
  if (!def || !isTableKey(table)) return { ok: false, error: t.notEditable };
  const noun = nounOf(t, def);
  if (!validId(def, id)) return { ok: false, error: t.unknownRow(noun) };
  if (!canEdit(user, def)) return { ok: false, error: await onlyWho(t, def, "edit") };
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return { ok: false, error: t.nothingToSave };

  const values: Record<string, FieldValue> = {};
  for (const [field, raw] of Object.entries(patch as Record<string, unknown>)) {
    const fd = fieldDef(t, table, field);
    if (!fd) return { ok: false, error: t.fieldLocked(field) };
    const parsed = parseField(fd, raw, t);
    if (!parsed.ok) return { ok: false, error: parsed.error, field };
    values[field] = parsed.value;
  }
  const fields = Object.keys(values);
  if (!fields.length) return { ok: false, error: t.nothingToSave };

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
    if (error || !current) return { ok: false, error: t.rowGone(noun) };
    const merged = { ...current, ...values };
    for (const [f, fd] of pairs) {
      const a = merged[f];
      const b = merged[fd.notBefore!];
      if (typeof a === "string" && typeof b === "string" && a < b) {
        const other = fieldDef(t, table, fd.notBefore!);
        return {
          ok: false,
          error: t.notBefore(fieldDef(t, table, f)?.label ?? f, other ? lowerLabel(other.label) : t.theStart),
          field: f,
        };
      }
    }
    if (nameChange) {
      const full = [merged.first_name, merged.name_prefix, merged.last_name].filter((p) => typeof p === "string" && p).join(" ");
      if (!full) return { ok: false, error: t.needsName, field: "last_name" };
      (values as Record<string, FieldValue>).full_name = full;
    }
  }

  if (table === "team_members" && "active" in values) {
    const stop = await teamGuard(supabase, user, [id], { active: values.active });
    if (stop) return { ok: false, error: stop };
  }

  const { data, error } = await supabase.from(table).update(values).eq("id", id).select("id");
  if (error) return { ok: false, error: friendly(t, table, def, error, fields[0]), field: fields[0] };
  if (!data?.length) return { ok: false, error: t.rowGoneOrNoEdit(noun) };

  revalidatePath("/", "layout");
  return { ok: true };
}

/** Name parts make up a driver's full name, so they are changed one row at a time. */
const NAME_PARTS = ["first_name", "name_prefix", "last_name"];
/** Rows per request: a longer list of ids would make the request too long. */
const CHUNK = 200;

/**
 * Gives one or more fields the same value on many rows at once (the bulk bar's
 * Change field), with the same checks as a single save: the registry, the
 * person's rights and dates that may not come before another date of the row.
 */
export async function updateRows(supabase: Supabase, user: CurrentUser, table: string, ids: unknown, patch: unknown): Promise<RowResult> {
  const t = await getT("table");
  const def = tableDef(table);
  if (!def || !isTableKey(table)) return { ok: false, error: t.notEditable };
  if (!Array.isArray(ids) || !ids.length || ids.length > CHUNK || !ids.every((id) => validId(def, id)))
    return { ok: false, error: t.invalidSelection };
  if (!canEdit(user, def)) return { ok: false, error: await onlyWho(t, def, "edit") };
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return { ok: false, error: t.nothingToSave };
  const list = [...new Set(ids as string[])];
  const noun = nounOf(t, def);

  const values: Record<string, FieldValue> = {};
  for (const [field, raw] of Object.entries(patch as Record<string, unknown>)) {
    const fd = fieldDef(t, table, field);
    if (!fd) return { ok: false, error: t.fieldLocked(field) };
    if (table === "drivers" && NAME_PARTS.includes(field)) return { ok: false, error: t.notInBulk(fd.label), field };
    const parsed = parseField(fd, raw, t);
    if (!parsed.ok) return { ok: false, error: parsed.error, field };
    values[field] = parsed.value;
  }
  const fields = Object.keys(values);
  if (!fields.length) return { ok: false, error: t.nothingToSave };

  // Dates that may not come before another date: checked against each row's own other date.
  const pairs = Object.entries(def.fields).filter(([f, fd]) => fd.notBefore && (f in values || fd.notBefore in values));
  if (pairs.length) {
    const need = [...new Set(pairs.flatMap(([f, fd]) => [f, fd.notBefore!]))];
    const { data, error } = await supabase
      .from(table)
      .select(["id", ...need].join(", "))
      .in("id", list);
    if (error || !data) return { ok: false, error: t.couldNotSave(error?.message ?? "") };
    const current = data as unknown as Record<string, FieldValue>[];
    for (const [f, fd] of pairs) {
      const bad = current.filter((row) => {
        const merged = { ...row, ...values };
        const a = merged[f];
        const b = merged[fd.notBefore!];
        return typeof a === "string" && typeof b === "string" && a < b;
      }).length;
      if (bad) {
        const other = fieldDef(t, table, fd.notBefore!);
        return {
          ok: false,
          error: t.inRows(bad, t.notBefore(fieldDef(t, table, f)?.label ?? f, other ? lowerLabel(other.label) : t.theStart)),
          field: f,
        };
      }
    }
  }

  if (table === "team_members" && "active" in values) {
    const stop = await teamGuard(supabase, user, list, { active: values.active });
    if (stop) return { ok: false, error: stop };
  }

  const { data, error } = await supabase.from(table).update(values).in("id", list).select("id");
  if (error) return { ok: false, error: friendly(t, table, def, error, fields[0]), field: fields[0] };
  if ((data?.length ?? 0) !== list.length) {
    return { ok: false, error: data?.length ? t.partlySaved(data.length, list.length) : t.rowGoneOrNoEdit(noun) };
  }

  revalidatePath("/", "layout");
  return { ok: true };
}

async function count(supabase: Supabase, r: Related, ids: string[]) {
  let total = 0;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { count: n } = await supabase
      .from(r.table)
      .select("*", { count: "exact", head: true })
      .in(r.column, ids.slice(i, i + CHUNK));
    total += n ?? 0;
  }
  return total;
}

/** What deleting a row would take with it, for the confirmation. */
export async function deleteImpact(
  supabase: Supabase,
  user: CurrentUser,
  table: string,
  ids: unknown,
): Promise<{ ok: true; impact: Impact } | { ok: false; error: string }> {
  const t = await getT("table");
  const def = tableDef(table);
  if (!def || !isTableKey(table)) return { ok: false, error: t.notEditable };
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_IMPACT || !ids.every((id) => validId(def, id)))
    return { ok: false, error: t.invalidSelection };
  if (!canRemove(user, def)) return { ok: false, error: await onlyWho(t, def, "delete") };
  const list = async (rels: Related[] = []) =>
    (await Promise.all(rels.map(async (r) => ({ r, n: await count(supabase, r, ids) }))))
      .filter((x) => x.n > 0)
      .map(({ r, n }) => ({ label: t.rowCount(n, nounOf(t, r)), count: n }));
  const [cascades, unlinks, blockers] = await Promise.all([list(def.cascades), list(def.unlinks), list(def.blockers)]);
  return { ok: true, impact: { cascades, unlinks, blockers, note: deleteNote(t, table) } };
}

/** Files in Storage that belong to the rows, removed after the rows are gone. */
async function filesOf(supabase: Supabase, table: string, ids: string[]): Promise<{ bucket: string; paths: string[] }[]> {
  if (table === "partner_statements") {
    const { data } = await supabase.from("partner_statements").select("file_path").in("id", ids);
    return [{ bucket: "partner-statements", paths: (data ?? []).map((r) => r.file_path as string).filter(Boolean) }];
  }
  if (table === "driver_documents") {
    // The file on record and every photo the driver sent for it (front and back).
    const { data } = await supabase.from("driver_documents").select("file_path, photos").in("id", ids);
    const rows = (data ?? []) as { file_path: string | null; photos: string[] | null }[];
    return [{ bucket: "driver-documents", paths: [...new Set(rows.flatMap((r) => [r.file_path, ...(r.photos ?? [])]).filter((p): p is string => Boolean(p)))] }];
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
  const t = await getT("table");
  const def = tableDef(table);
  if (!def || !isTableKey(table)) return { ok: false, error: t.notEditable };
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_DELETE || !ids.every((id) => validId(def, id)))
    return { ok: false, error: t.invalidSelection };
  if (!canRemove(user, def)) return { ok: false, error: await onlyWho(t, def, "delete") };
  const list = [...new Set(ids as string[])];
  const noun = nounOf(t, def);

  for (const b of def.blockers ?? []) {
    const n = await count(supabase, b, list);
    if (n) return { ok: false, error: t.blockedBy(noun, t.rowCount(n, nounOf(t, b))) };
  }
  if (table === "team_members") {
    const stop = await teamGuard(supabase, user, list, "delete");
    if (stop) return { ok: false, error: stop };
  }

  const files = await filesOf(supabase, table, list);
  const { data, error } = await supabase.from(table).delete().in("id", list).select("id");
  if (error) return { ok: false, error: friendly(t, table, def, error) };
  if ((data?.length ?? 0) !== list.length) {
    return { ok: false, error: data?.length ? t.partlyDeleted(data.length, list.length) : t.rowGoneOrNoDelete(noun) };
  }
  for (const f of files) {
    for (let i = 0; i < f.paths.length; i += 100) await supabase.storage.from(f.bucket).remove(f.paths.slice(i, i + 100));
  }

  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Tables the driver profile adds rows to. The server sets the link to the
 * driver; a numbered table also gets the driver's next number (contract 1, 2 …).
 */
const DRIVER_CHILDREN: Partial<Record<TableKey, { numbered?: string }>> = {
  driver_items: {},
  driver_contracts: { numbered: "number" },
  driver_housing: {},
  driver_charges: {},
};

/** Adds one row to a driver's table, every field checked against the registry, as updateRow does. */
export async function insertRow(
  supabase: Supabase,
  user: CurrentUser,
  table: string,
  driverId: unknown,
  values: unknown,
): Promise<RowResult> {
  const t = await getT("table");
  const def = tableDef(table);
  const child = isTableKey(table) ? DRIVER_CHILDREN[table] : undefined;
  if (!def || !isTableKey(table) || !child) return { ok: false, error: t.notEditable };
  if (typeof driverId !== "string" || !UUID.test(driverId)) return { ok: false, error: t.unknownRow(t.nouns.driver) };
  if (!canEdit(user, def)) return { ok: false, error: await onlyWho(t, def, "edit") };
  if (!values || typeof values !== "object" || Array.isArray(values)) return { ok: false, error: t.nothingToSave };

  const row: Record<string, FieldValue> = {};
  for (const [field, raw] of Object.entries(values as Record<string, unknown>)) {
    const fd = fieldDef(t, table, field);
    if (!fd) return { ok: false, error: t.fieldLocked(field) };
    const parsed = parseField(fd, raw, t);
    if (!parsed.ok) return { ok: false, error: parsed.error, field };
    if (parsed.value !== null) row[field] = parsed.value;
  }
  // Required fields left out are as empty as ones sent empty.
  for (const [field, spec] of Object.entries(def.fields)) {
    if (spec.required && !(field in row)) return { ok: false, error: t.empty(fieldDef(t, table, field)?.label ?? field), field };
  }
  for (const [f, fd] of Object.entries(def.fields)) {
    const a = row[f];
    const b = fd.notBefore ? row[fd.notBefore] : null;
    if (typeof a === "string" && typeof b === "string" && a < b) {
      const other = fieldDef(t, table, fd.notBefore!);
      return { ok: false, error: t.notBefore(fieldDef(t, table, f)?.label ?? f, other ? lowerLabel(other.label) : t.theStart), field: f };
    }
  }

  const { data: driver, error: driverError } = await supabase.from("drivers").select("id").eq("id", driverId).maybeSingle();
  if (driverError || !driver) return { ok: false, error: t.rowGone(t.nouns.driver) };

  if (child.numbered) {
    const { data: last } = await supabase
      .from(table)
      .select(child.numbered)
      .eq("driver_id", driverId)
      .order(child.numbered, { ascending: false })
      .limit(1)
      .maybeSingle<Record<string, number>>();
    row[child.numbered] = (last?.[child.numbered] ?? 0) + 1;
  }

  const { error } = await supabase.from(table).insert({ ...row, driver_id: driverId });
  if (error) return { ok: false, error: friendly(t, table, def, error) };

  revalidatePath("/", "layout");
  return { ok: true };
}
