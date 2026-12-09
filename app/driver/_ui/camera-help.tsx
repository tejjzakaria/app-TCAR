"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { CSSProperties } from "react";
import { useT } from "@/lib/i18n/client";
import { cameraPlatform, type CameraProblem } from "./camera-access";
import { D, Ic } from "./icons";

/**
 * What a driver sees when the app's camera did not start: what went wrong
 * in plain words, "Try again" (asks the browser once more), the steps that
 * turn the camera back on for this phone and the way the app is opened,
 * and a way on without the permission (the phone's own camera).
 *
 * `tone="dark"` for the full-screen camera, which is black.
 */
export function CameraHelp({
  problem,
  retrying,
  stillBlocked = false,
  onRetry,
  fallback,
  tone = "light",
}: {
  problem: CameraProblem;
  /** While "Try again" waits for the browser. */
  retrying: boolean;
  /** "Try again" came back blocked without the phone asking. */
  stillBlocked?: boolean;
  onRetry: () => void;
  /** The way on that needs no permission: the main button when given. */
  fallback?: { label: string; hint?: string; busy?: boolean; onClick: () => void };
  tone?: "light" | "dark";
}) {
  const t = useT("driverApp").camera;
  const dark = tone === "dark";
  const platform = cameraPlatform();
  const host = typeof window === "undefined" ? "" : window.location.host;
  const steps = t.steps(host)[platform];
  const android = platform.startsWith("android");
  const showSteps = problem === "denied" || problem === "blocked";
  const canRetry = problem !== "insecure";
  const muted = dark ? "rgba(255,255,255,.72)" : "var(--muted)";

  return (
    <section
      className={dark ? undefined : "glass"}
      aria-live="polite"
      style={{
        borderRadius: 24,
        padding: 18,
        display: "flex",
        flexDirection: "column",
        gap: 14,
        width: "100%",
        maxWidth: 440,
        textAlign: "left",
        ...(dark ? { background: "rgba(255,255,255,.08)", color: "#fff" } : {}),
      }}
    >
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        <span
          style={{
            width: 44,
            height: 44,
            flex: "none",
            borderRadius: 14,
            display: "grid",
            placeItems: "center",
            background: dark ? "rgba(255,255,255,.12)" : "var(--crit-bg)",
            color: dark ? "#fff" : "var(--crit)",
          }}
        >
          <Ic d={`${D.camera} M3 3l18 18`} size={22} />
        </span>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, lineHeight: 1.3 }}>{t.titles[problem]}</h2>
          <p style={{ margin: "4px 0 0", fontSize: 14, lineHeight: 1.5, color: muted }}>{t.bodies[problem]}</p>
        </div>
      </div>

      {stillBlocked && problem === "blocked" && (
        <p
          role="alert"
          style={{
            margin: 0,
            padding: "10px 12px",
            borderRadius: 14,
            fontSize: 14,
            fontWeight: 600,
            background: dark ? "rgba(245,194,107,.18)" : "var(--warn-bg)",
            color: dark ? "#F5C26B" : "var(--warn)",
          }}
        >
          {t.stillBlocked}
        </p>
      )}

      {showSteps && (
        // Open at once when the phone stopped asking: then the steps are the way.
        <details
          key={problem}
          open={problem === "blocked"}
          style={{ borderRadius: 16, background: dark ? "rgba(255,255,255,.06)" : "var(--field)" }}
        >
          <summary style={{ cursor: "pointer", padding: "12px 14px", fontSize: 15, fontWeight: 700, listStyle: "revert" }}>
            {t.howTo}
          </summary>
          <ol style={{ margin: 0, padding: "0 14px 14px", listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
            {steps.map((s, i) => (
              <li key={i} style={{ display: "flex", gap: 10, fontSize: 14, lineHeight: 1.45 }}>
                <span style={stepNo(dark)}>{i + 1}</span>
                <span style={{ minWidth: 0, paddingTop: 2 }}>{s}</span>
              </li>
            ))}
            {android && <li style={{ fontSize: 13, lineHeight: 1.45, color: muted }}>{t.androidTile}</li>}
          </ol>
        </details>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {fallback && (
          <>
            <button type="button" className="drv-cta press" onClick={fallback.onClick} disabled={fallback.busy}>
              {fallback.busy ? <span className="drv-spin" /> : <Ic d={D.camera} size={18} />}
              {fallback.label}
            </button>
            {fallback.hint && <p style={{ margin: "-4px 0 0", fontSize: 12, textAlign: "center", color: muted }}>{fallback.hint}</p>}
          </>
        )}
        {canRetry && (
          <button
            type="button"
            className={fallback ? "drv-btn2 press" : "drv-cta press"}
            onClick={onRetry}
            disabled={retrying}
            style={fallback && dark ? { background: "rgba(255,255,255,.12)", color: "#fff", border: 0 } : undefined}
          >
            {retrying ? t.trying : t.tryAgain}
          </button>
        )}
      </div>
    </section>
  );
}

function stepNo(dark: boolean): CSSProperties {
  return {
    width: 24,
    height: 24,
    flex: "none",
    borderRadius: "50%",
    display: "grid",
    placeItems: "center",
    fontSize: 12,
    fontWeight: 700,
    background: dark ? "#D4F25A" : "#063A1F",
    color: dark ? "#1B2A06" : "#D4F25A",
  };
}
