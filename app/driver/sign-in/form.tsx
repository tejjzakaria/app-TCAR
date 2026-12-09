"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { AuthError } from "@supabase/supabase-js";
import Image from "next/image";
import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { D, Ic } from "../_ui/icons";
import { InstallCard } from "../_ui/install-card";
import { currentPushEndpoint } from "../_ui/push";
import { muted } from "../_ui/styles";

type Errors = Messages<"driverApp">["signIn"]["errors"];

/** Supabase's answer, in words a driver understands. */
function explain(error: AuthError, t: Errors): string {
  const code = error.code ?? "";
  if (error.name === "AuthRetryableFetchError" || error.status === 0) return t.network;
  if (error.status === 429 || code.startsWith("over_")) return t.rate;
  if (code === "invalid_credentials" || code === "email_not_confirmed" || code === "user_banned" || error.status === 400) return t.wrong;
  return t.network;
}

/**
 * The driver signs in with the email and password the office gave them
 * (sign-ups are off, so only logins the office made work). The session lives
 * on the driver app's own cookie, apart from the portal's.
 */
export function SignInForm({ help }: { help: ReactNode }) {
  const t = useT("driverApp").signIn;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sent here because the account is no longer linked to a driver, or because
  // they signed in on another phone since: sign out on this phone.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const why = q.has("other") ? t.errors.otherDevice : q.has("gone") ? t.errors.gone : null;
    if (!why) return;
    void createDriverBrowserClient()
      .auth.signOut({ scope: "local" })
      .finally(() => setError(why));
  }, [t.errors.gone, t.errors.otherDevice]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const address = email.trim().toLowerCase();
    if (!address || !password) return setError(t.errors.missing);
    setBusy(true);
    setError(null);
    const supabase = createDriverBrowserClient();
    const { error: err } = await supabase.auth.signInWithPassword({ email: address, password });
    if (err) {
      setBusy(false);
      return setError(explain(err, t.errors));
    }
    // One phone at a time: this sign-in ends the driver's other ones. This
    // phone keeps its notifications; other phones stop getting them.
    const { error: claimError } = await supabase.rpc("driver_claim_session", { endpoint: await currentPushEndpoint() });
    if (claimError) {
      await supabase.auth.signOut({ scope: "local" });
      setBusy(false);
      return setError(t.errors.network);
    }
    // Stay busy: the next page takes over. A full load, so a team leader
    // opens on Team like when starting the app (proxy.ts).
    window.location.replace("/driver");
  };

  const [line1, line2] = t.title.split("\n");

  return (
    <main className="drv-main bare" style={{ gap: 22, paddingTop: "calc(env(safe-area-inset-top) + 48px)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Image src="/brand/mark.png" alt="" width={38} height={38} priority />
        <span style={{ font: `700 15px ${F.display}`, letterSpacing: ".14em" }}>
          TEAM <span style={{ color: "var(--green)" }}>CARGO</span>
        </span>
      </div>

      <div style={{ marginTop: 18 }}>
        <div style={{ font: `500 11px ${F.mono}`, letterSpacing: ".16em", color: "var(--green)" }}>{t.kicker}</div>
        <h1 style={{ margin: "8px 0 0", font: `700 34px ${F.display}`, lineHeight: 1.05, letterSpacing: "-.035em" }}>
          {line1}
          {line2 && (
            <>
              <br />
              {line2}
            </>
          )}
        </h1>
        <p style={{ ...muted, fontSize: 15, marginTop: 12 }}>{t.intro}</p>
      </div>

      <InstallCard />

      <div className="glass" style={{ borderRadius: 26, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
        <form onSubmit={onSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <label style={labelStyle}>
            {t.emailLabel}
            <span style={fieldBox(Boolean(error))}>
              <input
                type="email"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder={t.emailPlaceholder}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "drv-signin-error" : undefined}
                style={inputStyle}
              />
            </span>
          </label>
          <label style={labelStyle}>
            {t.passwordLabel}
            <span style={fieldBox(Boolean(error))}>
              <input
                type={show ? "text" : "password"}
                autoComplete="current-password"
                placeholder={t.passwordPlaceholder}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "drv-signin-error" : undefined}
                style={inputStyle}
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-pressed={show}
                aria-label={show ? t.hide : t.show}
                title={show ? t.hide : t.show}
                style={eyeBtn}
              >
                <Ic d={show ? D.eyeOff : D.eye} size={22} />
              </button>
            </span>
          </label>
          <button type="submit" className="drv-cta press" disabled={busy}>
            {busy ? t.checking : t.signIn}
            {!busy && <Ic d={D.arrow} size={18} style={{ strokeWidth: 2.2 }} />}
          </button>
        </form>
        <div aria-live="assertive">
          {error && (
            <p id="drv-signin-error" role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 600, lineHeight: 1.45, color: "var(--crit)" }}>
              {error}
            </p>
          )}
        </div>
      </div>

      <div style={{ marginTop: "auto" }}>{help}</div>
    </main>
  );
}

const labelStyle: CSSProperties = { display: "flex", flexDirection: "column", gap: 8, fontSize: 14, fontWeight: 600 };

const fieldBox = (invalid: boolean): CSSProperties => ({
  display: "flex",
  alignItems: "center",
  gap: 10,
  height: 56,
  padding: "0 16px",
  borderRadius: 16,
  border: `1px solid ${invalid ? "var(--crit)" : "var(--line)"}`,
  background: "var(--field)",
});

/** 17px keeps iOS from zooming in on focus. */
const inputStyle: CSSProperties = {
  flex: 1,
  minWidth: 0,
  border: 0,
  background: "transparent",
  font: `500 17px ${F.body}`,
  color: "var(--text)",
  outline: "none",
};

const eyeBtn: CSSProperties = {
  border: 0,
  background: "transparent",
  color: "var(--muted)",
  cursor: "pointer",
  width: 44,
  height: 44,
  marginRight: -10,
  padding: 0,
  flex: "none",
  display: "grid",
  placeItems: "center",
};
