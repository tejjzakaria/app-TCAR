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
import { useT } from "@/lib/i18n/client";
import { scheduleDelete, useHiddenRows } from "@/lib/pending-deletes";
import { useShell } from "@/lib/shell-store";
import { fieldDef, nounOf, TABLES, type TableKey } from "@/lib/tables/registry";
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

const same = (a: FieldValue | undefined, b: FieldValue | undefined) =>
  (a ?? null) === (b ?? null) || (typeof a === "number" && Number(b) === a);

/**
 * Row actions and double-click editing for a page's table. Who may do what
 * comes from the registry (mirroring the database rules) and the signed-in
 * person's role.
 */
export function useRowKit<T>(cfg: RowKitConfig<T>): RowKit<T> {
  const def: TableDef = TABLES[cfg.table];
  const t = useT("table");
  const tc = useT("common");
  const noun = nounOf(t, def);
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
      error: t.couldNotReach,
      field: undefined,
    }));
    if (!res.ok) return { error: res.error, field: res.field };
    const old = Object.fromEntries(Object.keys(patch).map((k) => [k, before[k] ?? null]));
    toast({
      text: label,
      action: {
        label: tc.undo,
        run: () =>
          void saveRow(cfg.table, id, old).then((r) => {
            if (!r.ok) toast({ tone: "crit", text: t.couldNotUndo(r.error) });
          }),
      },
    });
    return null;
  };

  const startDelete = (row: T) => {
    setDel({ row, impact: null, error: null });
    void rowDeleteImpact(cfg.table, [cfg.id(row)])
      .then((r) => setDel((d) => (d && d.row === row ? (r.ok ? { ...d, impact: r.impact } : { ...d, error: r.error }) : d)))
      .catch(() => setDel((d) => (d ? { ...d, error: tc.couldNotReach } : d)));
  };

  const items = (row: T): RowAction[] => [
    ...(editable(row) ? [{ label: cfg.editLabel ?? tc.edit, icon: PENCIL, onSelect: () => setEditRow(row) }] : []),
    ...(cfg.actions?.(row) ?? []),
    ...(deletable(row) ? [{ label: tc.delete, icon: ICONS.trash, danger: true, separated: true, onSelect: () => startDelete(row) }] : []),
  ];

  const closeMenu = useCallback(() => setMenu(null), []);

  const cell: RowKit<T>["cell"] = (row, field, display, align) => {
    const fd = fieldDef(t, cfg.table, field);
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
          const parsed = parseField(fd, raw, t);
          if (!parsed.ok) return parsed.error;
          if (same(value, parsed.value)) {
            setEditing((k) => (k === key ? null : k));
            return null;
          }
          const err = await save(row, { [field]: parsed.value }, t.fieldSaved(fd.label));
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
        label={t.actionsFor(cfg.name(row))}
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
        .flatMap((k) => {
          const fd = fieldDef(t, cfg.table, k);
          return fd ? [{ key: k, def: fd, value: cfg.values(editRow)[k] ?? null }] : [];
        })
    : [];

  const impact = del?.impact;
  const dialogs = (
    <>
      {menu && (
        <RowMenu
          items={items(menu.row)}
          at={menu.at}
          anchor={menu.anchor}
          label={t.actionsFor(cfg.name(menu.row))}
          onClose={closeMenu}
        />
      )}
      {editRow && (
        <EditRowDialog
          title={t.editTitle(noun, cfg.name(editRow))}
          fields={editFields}
          onClose={() => setEditRow(null)}
          onSave={(patch) => save(editRow, patch, t.rowSaved(noun))}
        />
      )}
      <ConfirmDialog
        open={!!del}
        danger
        title={del ? t.deleteTitle(noun, cfg.name(del.row)) : ""}
        confirmLabel={tc.delete}
        confirmDisabled={!impact || impact.blockers.length > 0}
        onCancel={() => setDel(null)}
        onConfirm={() => {
          if (!del || !impact || impact.blockers.length) return;
          const name = cfg.name(del.row);
          scheduleDelete(cfg.table, [cfg.id(del.row)], {
            deleted: t.deleted(noun, name),
            notDeleted: (error) => t.notDeleted(noun, name, error),
            undo: tc.undo,
            couldNotReach: tc.couldNotReach,
          });
          setDel(null);
        }}
      >
        {del?.error ? (
          <span style={{ color: "var(--crit)" }}>{del.error}</span>
        ) : !impact ? (
          t.checking
        ) : impact.blockers.length ? (
          <span style={{ color: "var(--crit)" }}>{t.blocked(impact.blockers.map((b) => b.label))}</span>
        ) : (
          <>
            {impact.cascades.length ? <>{t.alsoDeleted(impact.cascades.map((c) => c.label))} </> : null}
            {impact.unlinks.length ? <>{t.keptUnlinked(impact.unlinks.map((c) => c.label))} </> : null}
            {impact.note ? <>{impact.note} </> : null}
            {t.canUndo}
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
