"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { EditRowDialog, type EditField } from "@/components/table/EditRowDialog";
import { capFirst } from "@/lib/dates";
import { useT } from "@/lib/i18n/client";
import { TABLES, fieldDef } from "@/lib/tables/registry";
import type { FieldValue } from "@/lib/tables/types";
import { toast } from "@/lib/toast";
import { addDriverRow } from "../../rows";

/** The driver's tables the profile adds rows to (the server allows these only). */
export type DriverTable = "driver_items" | "driver_contracts" | "driver_housing" | "driver_charges";

/**
 * A new row in one of the driver's tables: every editable field of the table,
 * starting from `initial`. The server links it to the driver.
 */
export function AddDriverRowDialog({
  table,
  driverId,
  title,
  initial,
  onClose,
}: {
  table: DriverTable;
  driverId: string;
  title: string;
  initial: Record<string, FieldValue>;
  onClose: () => void;
}) {
  const tt = useT("table");
  const tc = useT("common");
  const t = useT("driver").manage;
  const router = useRouter();
  const def = TABLES[table];
  const fields: EditField[] = Object.keys(def.fields).flatMap((key) => {
    const fd = fieldDef(tt, table, key);
    return fd ? [{ key, def: fd, value: initial[key] ?? null }] : [];
  });

  return (
    <EditRowDialog
      title={title}
      fields={fields}
      submitAll
      submitLabel={tc.add}
      onClose={onClose}
      onSave={async (values) => {
        const res = await addDriverRow(table, driverId, values).catch(() => ({ ok: false as const, error: t.couldNotSave }));
        if (!res.ok) return { error: res.error, field: "field" in res ? res.field : undefined };
        toast({ text: t.added(capFirst(tt.nouns[def.noun].one)) });
        router.refresh();
        return null;
      }}
    />
  );
}
