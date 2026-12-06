"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/client";
import { D, Ic } from "./icons";
import { usePush } from "./push";
import { h2, muted } from "./styles";

const LATER = "tc-driver-push-later";
const OFF = "tc-driver-push-off";
const noop = () => () => {};

/**
 * "Turn on notifications" on Today, while the phone has not been asked yet.
 * Hidden when they are on, blocked, turned off on Me, or for a week after
 * "Not now". On an iPhone outside the home screen the install card asks first.
 */
export function NotifyCard() {
  const t = useT("driverApp").push;
  const { state, busy, failed, on } = usePush();
  const [hidden, setHidden] = useState(false);
  const asked = useSyncExternalStore(
    noop,
    () =>
      Boolean(localStorage.getItem(OFF)) ||
      Date.now() - Number(localStorage.getItem(LATER) ?? 0) < 7 * 86_400_000 ||
      ("Notification" in window && Notification.permission !== "default"),
    () => true,
  );

  if (hidden || asked || state !== "off") return null;

  const later = () => {
    localStorage.setItem(LATER, String(Date.now()));
    setHidden(true);
  };

  return (
    <section
      className="glass"
      aria-labelledby="drv-notify"
      style={{ borderRadius: 24, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
    >
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        <span
          aria-hidden="true"
          style={{
            width: 40,
            height: 40,
            borderRadius: 13,
            flex: "none",
            display: "grid",
            placeItems: "center",
            background: "var(--tint)",
            color: "var(--green)",
          }}
        >
          <Ic d={D.bell} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id="drv-notify" style={{ ...h2, fontSize: 16 }}>
            {t.cardTitle}
          </h2>
          <p style={{ ...muted, fontSize: 13, marginTop: 3 }}>{t.cardBody}</p>
        </div>
        <button
          type="button"
          onClick={later}
          aria-label={t.later}
          style={{
            width: 44,
            height: 44,
            margin: "-8px -8px 0 0",
            border: 0,
            background: "transparent",
            color: "var(--muted)",
            cursor: "pointer",
            display: "grid",
            placeItems: "center",
          }}
        >
          <Ic d={D.close} size={18} />
        </button>
      </div>
      <button type="button" className="drv-cta press" style={{ height: 50 }} disabled={busy} onClick={() => void on()}>
        <Ic d={D.bell} size={18} />
        {busy ? t.turningOn : t.turnOn}
      </button>
      {failed && (
        <p role="alert" style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--crit)" }}>
          {t.failed}
        </p>
      )}
    </section>
  );
}
