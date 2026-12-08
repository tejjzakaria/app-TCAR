"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { TEAM_ALERTS, type TeamAlert } from "@/lib/driver-team";
import { useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { listCard, row } from "../../_ui/styles";

/** One switch per alert. Saved straight away; flips back when saving fails. */
export function AlertSwitches({ initialOff }: { initialOff: TeamAlert[] }) {
  const t = useT("team").alerts;
  const [off, setOff] = useState<TeamAlert[]>(initialOff);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function flip(k: TeamAlert, on: boolean) {
    const before = off;
    const next = on ? off.filter((x) => x !== k) : [...off, k];
    setOff(next);
    setBusy(true);
    setFailed(false);
    const { error } = await createDriverBrowserClient().rpc("voorman_alerts_set", { off: next });
    setBusy(false);
    if (error) {
      setOff(before);
      setFailed(true);
    }
  }

  return (
    <section className="glass" aria-label={t.pageTitle} style={listCard}>
      {TEAM_ALERTS.map((k, i) => (
        <div key={k} style={{ ...row(i === TEAM_ALERTS.length - 1), display: "block" }}>
          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 }}>
            <span style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>{t.kinds[k].label}</span>
              <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.kinds[k].hint}</span>
            </span>
            <input type="checkbox" className="drv-switch" checked={!off.includes(k)} disabled={busy} onChange={(e) => void flip(k, e.target.checked)} />
          </label>
        </div>
      ))}
      {failed && (
        <p role="alert" style={{ margin: "0 12px 12px", fontSize: 12, fontWeight: 600, color: "var(--crit)" }}>
          {t.saveFailed}
        </p>
      )}
    </section>
  );
}
