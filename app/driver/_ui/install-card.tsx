"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { D, Ic } from "./icons";
import { h2, muted } from "./styles";

/** Chrome's install prompt (not in TypeScript's DOM types yet). */
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const LATER = "tc-driver-install-later";

type Kind = "ios" | "prompt" | null;

/**
 * "Put the app on your home screen", until it is there. Android (Chrome,
 * Edge, Samsung Internet) gets an Install button; iPhone and iPad get the
 * Share → Add to Home Screen steps, because Safari has no install button.
 * Hidden once the app runs from the home screen, and for a week after "Not now".
 */
export function InstallCard() {
  const t = useT("driverApp").install;
  const [kind, setKind] = useState<Kind>(null);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    const standalone =
      matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const later = Number(localStorage.getItem(LATER) ?? 0);
    if (standalone || Date.now() - later < 7 * 86_400_000) return;

    const ua = navigator.userAgent;
    // iPadOS says it is a Mac; a Mac with a touch screen is an iPad.
    const ios = !/Android/i.test(ua) && (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
    // Shown after the first render, so server and phone render the same page first.
    const show = ios ? setTimeout(() => setKind("ios"), 0) : undefined;
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep Chrome's own mini bar away; our card asks instead
      setPrompt(e as InstallPrompt);
      setKind("prompt");
    };
    const onInstalled = () => setKind(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      clearTimeout(show);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!kind) return null;

  const later = () => {
    localStorage.setItem(LATER, String(Date.now()));
    setKind(null);
  };

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    setPrompt(null);
    if (outcome === "accepted") setKind(null);
  };

  return (
    <section className="glass" aria-labelledby="drv-install" style={{ borderRadius: 24, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        <span
          aria-hidden="true"
          style={{ width: 40, height: 40, borderRadius: 13, flex: "none", display: "grid", placeItems: "center", background: "var(--tint)", color: "var(--green)" }}
        >
          <Ic d={kind === "ios" ? D.plusBox : D.download} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id="drv-install" style={{ ...h2, fontSize: 16 }}>
            {t.title}
          </h2>
          <p style={{ ...muted, fontSize: 13, marginTop: 3 }}>{kind === "ios" ? t.ios : t.android}</p>
        </div>
        <button
          type="button"
          onClick={later}
          aria-label={t.later}
          style={{ width: 44, height: 44, margin: "-8px -8px 0 0", border: 0, background: "transparent", color: "var(--muted)", cursor: "pointer", display: "grid", placeItems: "center" }}
        >
          <Ic d={D.close} size={18} />
        </button>
      </div>
      {kind === "ios" ? (
        <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", gap: 8 }}>
          {[
            [D.share, t.iosShare],
            [D.plusBox, t.iosAdd],
          ].map(([d, label], i) => (
            <li
              key={label}
              style={{ flex: 1, display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderRadius: 14, background: "var(--field)", fontSize: 13, fontWeight: 600 }}
            >
              <span style={{ font: "500 11px var(--font-mono), monospace", color: "var(--muted)" }}>{i + 1}</span>
              <Ic d={d} size={18} style={{ color: "var(--green)" }} />
              <span style={{ minWidth: 0 }}>{label}</span>
            </li>
          ))}
        </ol>
      ) : (
        <button type="button" className="drv-cta press" style={{ height: 50 }} onClick={() => void install()}>
          <Ic d={D.download} size={18} />
          {t.install}
        </button>
      )}
    </section>
  );
}
