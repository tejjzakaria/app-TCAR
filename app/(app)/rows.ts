"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { requireUser } from "@/lib/supabase/server";
import * as rows from "@/lib/tables/server";
import type { FieldValue } from "@/lib/tables/types";

/** Edits and deletes from the tables on every page (see lib/tables/registry.ts). */

export async function saveRow(table: string, id: string, patch: Record<string, FieldValue | string>) {
  const { supabase, user } = await requireUser();
  return rows.updateRow(supabase, user, table, id, patch);
}

export async function rowDeleteImpact(table: string, ids: string[]) {
  const { supabase, user } = await requireUser();
  return rows.deleteImpact(supabase, user, table, ids);
}

export async function deleteTableRows(table: string, ids: string[]) {
  const { supabase, user } = await requireUser();
  return rows.deleteRows(supabase, user, table, ids);
}

/** The same values on many rows at once (at most 200 per call; the bulk bar sends them in parts). */
export async function saveRows(table: string, ids: string[], patch: Record<string, FieldValue | string>) {
  const { supabase, user } = await requireUser();
  return rows.updateRows(supabase, user, table, ids, patch);
}

/** A new row in one of a driver's tables (items, contracts, housing, deductions), from the driver profile. */
export async function addDriverRow(table: string, driverId: string, values: Record<string, FieldValue | string>) {
  const { supabase, user } = await requireUser();
  return rows.insertRow(supabase, user, table, driverId, values);
}
