"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useT } from "@/lib/i18n/client";
import { usePush } from "../_ui/push";

/** Notifications on this phone: a switch, or why it cannot be switched on. */
export function NotificationsSwitch() {
  const t = useT("driverApp").push;
  const { state, busy, failed, on, off } = usePush();
  const hint = busy
    ? t.turningOn
    : state === "on"
      ? t.hintOn
      : state === "denied"
        ? t.hintDenied
        : state === "ios-install"
          ? t.hintIos
          : state === "unsupported"
            ? t.hintUnsupported
            : t.hintOff;
  const can = state === "on" || state === "off";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 }}>
        <span style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{t.label}</span>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>{hint}</span>
        </span>
        <input
          type="checkbox"
          className="drv-switch"
          checked={state === "on"}
          disabled={busy || !can}
          aria-busy={state === "loading" || busy}
          onChange={(e) => void (e.target.checked ? on() : off())}
        />
      </label>
      {failed && (
        <span role="alert" style={{ fontSize: 12, fontWeight: 600, color: "var(--crit)" }}>
          {state === "on" ? t.failedOff : t.failed}
        </span>
      )}
    </div>
  );
}
