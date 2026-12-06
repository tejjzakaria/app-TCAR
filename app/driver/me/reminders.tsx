"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";

/** The shift reminder switch. Saved straight away; flips back when saving fails. */
export function RemindersSwitch({ initial }: { initial: boolean }) {
  const t = useT("driverApp").me;
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 }}>
        <span style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{t.reminders}</span>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.remindersHint}</span>
        </span>
        <input
          type="checkbox"
          className="drv-switch"
          checked={on}
          disabled={busy}
          onChange={async (e) => {
            const next = e.target.checked;
            setOn(next);
            setBusy(true);
            setFailed(false);
            const { error } = await createDriverBrowserClient().rpc("driver_set_reminders", { enabled: next });
            setBusy(false);
            if (error) {
              setOn(!next);
              setFailed(true);
            }
          }}
        />
      </label>
      {failed && (
        <span role="alert" style={{ fontSize: 12, fontWeight: 600, color: "var(--crit)" }}>
          {t.remindersSaveFailed}
        </span>
      )}
    </div>
  );
}
