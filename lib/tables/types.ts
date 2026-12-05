/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * What can be edited and deleted from a page's table, per database table.
 * Read by the table on screen (which cells open on double-click, who sees
 * Edit and Delete) and by the server actions (which values are accepted).
 * Row Level Security in the database still decides in the end.
 */

import { may, type AreaKey, type Permissions } from "@/lib/access";

export type FieldKind = "text" | "textarea" | "number" | "money" | "date" | "select" | "bool";

export type FieldDef = {
  label: string;
  kind: FieldKind;
  /** Cannot be emptied. */
  required?: boolean;
  /** Text: most characters. Number: highest value. */
  max?: number;
  /** Number: lowest value. */
  min?: number;
  /** Number: whole numbers only. */
  int?: boolean;
  /** Select: the values allowed (the database check), shown as they are. */
  options?: readonly string[];
  /** Text: stored in capitals without spaces (plates). */
  upper?: boolean;
  /** Text: stored in lower case (email addresses). */
  lower?: boolean;
  /** Text: must match, e.g. "^[0-9]{4}$"; with the message to show. */
  pattern?: { re: string; message: string };
  /** Date: may not be before this other field of the row. */
  notBefore?: string;
};

/** Rows elsewhere that go (cascade) or lose their link (set null) when a row is deleted. */
export type Related = { table: string; column: string; one: string; many: string };

export type TableDef = {
  /** "vehicle", for "Delete vehicle?" and "Vehicle saved". */
  one: string;
  idKind: "uuid" | "text";
  /** Said in the delete confirmation, after the counts. */
  note?: string;
  /** The permission area (lib/access.ts) that decides who edits ("Edit") and deletes ("Edit + delete"). null = full access only. Mirrors the database rules. */
  area: AreaKey | null;
  fields: Record<string, FieldDef>;
  /** Deleted along with the row. */
  cascades?: Related[];
  /** Kept, but no longer linked to the row. */
  unlinks?: Related[];
  /** The row cannot be deleted while these exist. */
  blockers?: Related[];
};

export type FieldValue = string | number | boolean | null;

/** May add and change rows of this table. */
export const canEdit = (p: Permissions | null | undefined, def: TableDef) => !!p && (def.area ? may(p, def.area, 2) : p.fullAccess);
/** May delete rows of this table. */
export const canRemove = (p: Permissions | null | undefined, def: TableDef) => !!p && (def.area ? may(p, def.area, 3) : p.fullAccess);

/** The stored values of a row's editable fields, for the table's editors. */
export function pickRaw<T extends object>(row: T, keys: readonly (keyof T & string)[]): Record<string, FieldValue> {
  return Object.fromEntries(keys.map((k) => [k, (row[k] ?? null) as FieldValue]));
}
