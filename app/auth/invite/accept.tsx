"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { F } from "@/lib/fonts";
import { useLocale } from "@/lib/i18n/client";
import { createClient } from "@/lib/supabase/client";

const TEXT = {
  en: {
    eyebrow: "TEAM CARGO INVITE",
    working: "Signing you in…",
    expired: "This invite link has expired or was already used. Ask the person who invited you to send a new one.",
    broken: "This invite link is incomplete. Open it again from the email, or ask for a new invite.",
    back: "Go to sign in",
  },
  nl: {
    eyebrow: "UITNODIGING TEAM CARGO",
    working: "Je wordt aangemeld…",
    expired: "Deze uitnodigingslink is verlopen of al gebruikt. Vraag degene die je uitnodigde om een nieuwe te sturen.",
    broken: "Deze uitnodigingslink is onvolledig. Open hem opnieuw vanuit de e-mail, of vraag een nieuwe uitnodiging.",
    back: "Naar aanmelden",
  },
} as const;

type State = "working" | "expired" | "broken";

/**
 * Reached from the Supabase invite email. The link carries the new session in
 * the address (after #), which only the browser can read: sign in with it,
 * then go on to choose a password. Two-step sign-in is set up after that.
 */
export function AcceptInvite() {
  const router = useRouter();
  const t = TEXT[useLocale()];
  const [state, setState] = useState<State>("working");

  // Runs once (the link's tokens are cleared from the address right away).
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.hash.slice(1));
    // Keep the tokens out of the address bar and the history.
    window.history.replaceState(null, "", window.location.pathname);

    void (async () => {
      const access_token = params.get("access_token");
      const refresh_token = params.get("refresh_token");
      if (params.get("error") || params.get("error_code")) return setState("expired");
      if (!access_token || !refresh_token) return setState("broken");
      const { error } = await createClient().auth.setSession({ access_token, refresh_token });
      if (error) return setState("expired");
      router.replace("/reset-password");
    })();
  }, [router]);

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "var(--bg)", color: "var(--text)" }}>
      <div
        role={state === "working" ? "status" : "alert"}
        style={{
          width: "100%",
          maxWidth: 420,
          display: "flex",
          flexDirection: "column",
          gap: 14,
          padding: 32,
          borderRadius: 28,
          background: "var(--glass)",
          border: "1px solid var(--glass-line)",
          boxShadow: "var(--glass-sh)",
        }}
      >
        <div style={{ font: `500 11px ${F.mono}`, letterSpacing: ".16em", color: "var(--muted)" }}>{t.eyebrow}</div>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, fontWeight: 500 }}>{t[state]}</p>
        {state !== "working" && (
          <Link href="/" style={{ fontSize: 14 }}>
            {t.back}
          </Link>
        )}
      </div>
    </main>
  );
}
