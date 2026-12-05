"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useCallback, useState, type MouseEvent, type ReactNode } from "react";
import { rowDeleteImpact, saveRow } from "@/app/(app)/rows";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ICONS } from "@/components/Icon";
import { scheduleDelete, useHiddenRows } from "@/lib/pending-deletes";
import { useShell } from "@/lib/shell-store";
import { TABLES, type TableKey } from "@/lib/tables/registry";
import { canEdit, canRemove, type FieldValue, type TableDef } from "@/lib/tables/types";
import type { Impact } from "@/lib/tables/server";
import { parseField } from "@/lib/tables/validate";
import { toast } from "@/lib/toast";
import { EditableCell } from "./EditableCell";
import { EditRowDialog } from "./EditRowDialog";
import { RowMenu, RowMenuButton, type RowAction } from "./RowMenu";

export type { RowAction };

const PENCIL = "M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z";

export type RowKitConfig<T> = {
  table: TableKey;
  id: (row: T) => string;
  /** How the row is named in messages: "Vehicle 12ABC3 deleted". */
  name: (row: T) => string;
  /** The row's stored values of the editable fields, as in the database. */
  values: (row: T) => Record<string, FieldValue>;
  /** Fields in the Edit dialog, in order. Default: every registry field that values() returns. */
  dialogFields?: string[];
  /** The page's own actions, listed between Edit and Delete. */
  actions?: (row: T) => RowAction[];
  /** Turn editing or deleting off for some rows (both default to the role's rights). */
  canEdit?: (row: T) => boolean;
  canDelete?: (row: T) => boolean;
  /** Leave Delete out of the menu (e.g. the page deletes another way). */
  noDelete?: boolean;
  /** The menu's Edit label, when "Edit" alone would be unclear. */
  editLabel?: string;
};

export type RowKit<T> = {
  /** The rows without those waiting out a delete. */
  visible: (rows: T[]) => T[];
  /** A cell that opens its editor on double-click. */
  cell: (row: T, field: string, display: ReactNode, align?: "left" | "right" | "center") => ReactNode;
  /** The ⋯ button for the row's last cell (null when the row has no actions). */
  menu: (row: T) => ReactNode;
  /** Spread on the <tr>: right-click opens the same menu. */
  rowProps: (row: T) => { onContextMenu?: (e: MouseEvent) => void };
  /** The menu and dialogs; render once. */
  dialogs: ReactNode;
  /** The signed-in person may edit or delete this table at all. */
  mayEdit: boolean;
  mayDelete: boolean;
  /** Opens the Edit dialog for a row (e.g. from another kit's menu). */
  openEdit: (row: T) => void;
  /** The row may be edited by the signed-in person. */
  editable: (row: T) => boolean;
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const same = (a: FieldValue | undefined, b: FieldValue | undefined) =>
  (a ?? null) === (b ?? null) || (typeof a === "number" && Number(b) === a);

/**
 * Row actions and double-click editing for a page's table. Who may do what
 * comes from the registry (mirroring the database rules) and the signed-in
 * person's role.
 */
export function useRowKit<T>(cfg: RowKitConfig<T>): RowKit<T> {
  const def: TableDef = TABLES[cfg.table];
  const me = useShell()?.user;
  const hidden = useHiddenRows(cfg.table);
  const mayEdit = canEdit(me, def) && Object.keys(def.fields).length > 0;
  const mayDelete = canRemove(me, def) && !cfg.noDelete;

  const [editing, setEditing] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ row: T; at: { x: number; y: number } | null; anchor: HTMLElement | null } | null>(null);
  const [editRow, setEditRow] = useState<T | null>(null);
  const [del, setDel] = useState<{ row: T; impact: Impact | null; error: string | null } | null>(null);

  const editable = (row: T) => mayEdit && (cfg.canEdit?.(row) ?? true);
  const deletable = (row: T) => mayDelete && (cfg.canDelete?.(row) ?? true);

  const save = async (row: T, patch: Record<string, FieldValue>, label: string) => {
    const id = cfg.id(row);
    const before = cfg.values(row);
    const res = await saveRow(cfg.table, id, patch).catch(() => ({
      ok: false as const,
      error: "Could not reach the server. Try again.",
      field: undefined,
    }));
    if (!res.ok) return { error: res.error, field: res.field };
    const old = Object.fromEntries(Object.keys(patch).map((k) => [k, before[k] ?? null]));
    toast({
      text: label,
      action: {
        label: "Undo",
        run: () =>
          void saveRow(cfg.table, id, old).then((r) => {
            if (!r.ok) toast({ tone: "crit", text: `Could not undo: ${r.error}` });
          }),
      },
    });
    return null;
  };

  const startDelete = (row: T) => {
    setDel({ row, impact: null, error: null });
    void rowDeleteImpact(cfg.table, [cfg.id(row)])
      .then((r) => setDel((d) => (d && d.row === row ? (r.ok ? { ...d, impact: r.impact } : { ...d, error: r.error }) : d)))
      .catch(() => setDel((d) => (d ? { ...d, error: "Could not reach the server." } : d)));
  };

  const items = (row: T): RowAction[] => [
    ...(editable(row) ? [{ label: cfg.editLabel ?? "Edit", icon: PENCIL, onSelect: () => setEditRow(row) }] : []),
    ...(cfg.actions?.(row) ?? []),
    ...(deletable(row) ? [{ label: "Delete", icon: ICONS.trash, danger: true, separated: true, onSelect: () => startDelete(row) }] : []),
  ];

  const closeMenu = useCallback(() => setMenu(null), []);

  const cell: RowKit<T>["cell"] = (row, field, display, align) => {
    const fd = def.fields[field];
    if (!fd) return display;
    const key = `${cfg.id(row)}:${field}`;
    const value = cfg.values(row)[field] ?? null;
    return (
      <EditableCell
        key={key}
        def={fd}
        value={value}
        display={display}
        align={align}
        canEdit={editable(row)}
        editing={editing === key}
        onStart={() => setEditing(key)}
        onCancel={() => setEditing((k) => (k === key ? null : k))}
        onSave={async (raw) => {
          const parsed = parseField(fd, raw);
          if (!parsed.ok) return parsed.error;
          if (same(value, parsed.value)) {
            setEditing((k) => (k === key ? null : k));
            return null;
          }
          const err = await save(row, { [field]: parsed.value }, `${fd.label} saved`);
          if (err) return err.error;
          setEditing((k) => (k === key ? null : k));
          return null;
        }}
      />
    );
  };

  const menuButton: RowKit<T>["menu"] = (row) => {
    if (!items(row).length) return null;
    const open = !!menu && cfg.id(menu.row) === cfg.id(row) && !menu.at;
    return (
      <RowMenuButton
        label={`Actions for ${cfg.name(row)}`}
        open={open}
        onOpen={(el) => setMenu(open ? null : { row, at: null, anchor: el })}
      />
    );
  };

  const rowProps: RowKit<T>["rowProps"] = (row) => ({
    onContextMenu: (e) => {
      // Keep the browser's own menu on links and inside fields.
      const t = e.target as Element;
      if (t.closest("a, input, textarea, .ec-edit") || !items(row).length) return;
      e.preventDefault();
      setMenu({ row, at: { x: e.clientX, y: e.clientY }, anchor: null });
    },
  });

  const editFields = editRow
    ? (cfg.dialogFields ?? Object.keys(cfg.values(editRow)))
        .filter((k) => def.fields[k])
        .map((k) => ({ key: k, def: def.fields[k], value: cfg.values(editRow)[k] ?? null }))
    : [];

  const impact = del?.impact;
  const dialogs = (
    <>
      {menu && (
        <RowMenu
          items={items(menu.row)}
          at={menu.at}
          anchor={menu.anchor}
          label={`Actions for ${cfg.name(menu.row)}`}
          onClose={closeMenu}
        />
      )}
      {editRow && (
        <EditRowDialog
          title={`Edit ${def.one} · ${cfg.name(editRow)}`}
          fields={editFields}
          onClose={() => setEditRow(null)}
          onSave={(patch) => save(editRow, patch, `${cap(def.one)} saved`)}
        />
      )}
      <ConfirmDialog
        open={!!del}
        danger
        title={del ? `Delete ${def.one} ${cfg.name(del.row)}?` : ""}
        confirmLabel="Delete"
        confirmDisabled={!impact || impact.blockers.length > 0}
        onCancel={() => setDel(null)}
        onConfirm={() => {
          if (!del || !impact || impact.blockers.length) return;
          scheduleDelete(cfg.table, [cfg.id(del.row)], `${cap(def.one)} ${cfg.name(del.row)}`);
          setDel(null);
        }}
      >
        {del?.error ? (
          <span style={{ color: "var(--crit)" }}>{del.error}</span>
        ) : !impact ? (
          "Checking what goes with it…"
        ) : impact.blockers.length ? (
          <span style={{ color: "var(--crit)" }}>
            It cannot be deleted while it has {impact.blockers.map((b) => b.label).join(" and ")}. Delete or move those first.
          </span>
        ) : (
          <>
            {impact.cascades.length ? <>Also deleted: {impact.cascades.map((c) => c.label).join(", ")}. </> : null}
            {impact.unlinks.length ? <>Kept but unlinked: {impact.unlinks.map((c) => c.label).join(", ")}. </> : null}
            {impact.note && (impact.cascades.length || def.note) ? <>{impact.note} </> : null}
            You can undo this for 10 seconds.
          </>
        )}
      </ConfirmDialog>
    </>
  );

  return {
    visible: (rows) => (hidden.size ? rows.filter((r) => !hidden.has(cfg.id(r))) : rows),
    cell,
    menu: menuButton,
    rowProps,
    dialogs,
    mayEdit,
    mayDelete,
    openEdit: setEditRow,
    editable,
  };
}
