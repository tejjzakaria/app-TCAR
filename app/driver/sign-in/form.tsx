"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { AuthError } from "@supabase/supabase-js";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages";
import { e164, prettyPhone } from "@/lib/phone";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { D, Ic } from "../_ui/icons";
import { InstallCard } from "../_ui/install-card";
import { muted } from "../_ui/styles";

type Errors = Messages<"driverApp">["signIn"]["errors"];

/** Seconds before "Send a new code" works again. */
const RESEND_AFTER = 60;

/** Supabase's answer, in words a driver understands. */
function explain(error: AuthError, t: Errors): string {
  const code = error.code ?? "";
  const text = error.message.toLowerCase();
  if (error.name === "AuthRetryableFetchError" || error.status === 0) return t.network;
  if (error.status === 429 || code.startsWith("over_")) return t.rate;
  if (code === "otp_expired" || code === "invalid_credentials" || text.includes("expired or is invalid")) return t.code;
  // Sign-ups are off: a number without an account (not invited) gets this.
  if (code === "otp_disabled" || code === "signup_disabled" || code === "user_not_found" || text.includes("signups not allowed")) return t.unknown;
  if (code === "phone_provider_disabled" || code === "sms_send_failed" || text.includes("unsupported phone provider")) return t.notSetUp;
  return t.network;
}

/**
 * The driver signs in with their phone number: Supabase texts a 6-digit code
 * (sign-ups are off, so only numbers the office invited get one), and the code
 * starts a session on the driver app's own cookie.
 */
export function SignInForm({ help }: { help: ReactNode }) {
  const t = useT("driverApp").signIn;
  const router = useRouter();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [raw, setRaw] = useState("");
  const [phone, setPhone] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  // Sent here because the account is no longer linked to a driver: sign out.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("gone")) return;
    void createDriverBrowserClient()
      .auth.signOut({ scope: "local" })
      .finally(() => setError(t.errors.gone));
  }, [t.errors.gone]);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
  }, [step]);

  const send = async (number: string) => {
    setBusy(true);
    setError(null);
    const { error: err } = await createDriverBrowserClient().auth.signInWithOtp({
      phone: number,
      options: { shouldCreateUser: false, channel: "sms" },
    });
    setBusy(false);
    if (err) return setError(explain(err, t.errors));
    setPhone(number);
    setCode("");
    setWait(RESEND_AFTER);
    setStep("code");
  };

  const onPhone = (e: FormEvent) => {
    e.preventDefault();
    const number = e164(raw.trim());
    if (!number) return setError(t.errors.phone);
    void send(number);
  };

  const verify = async (token: string) => {
    if (!phone || busy) return;
    setBusy(true);
    setError(null);
    const { error: err } = await createDriverBrowserClient().auth.verifyOtp({ phone, token, type: "sms" });
    if (err) {
      setBusy(false);
      setCode("");
      codeRef.current?.focus();
      return setError(explain(err, t.errors));
    }
    // Stay busy: the next page takes over.
    router.replace("/driver");
    router.refresh();
  };

  const onCode = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    setError(null);
    if (digits.length === 6) void verify(digits);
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
        {step === "phone" ? (
          <form onSubmit={onPhone} noValidate style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 14, fontWeight: 600 }}>
              {t.phoneLabel}
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  height: 56,
                  padding: "0 16px",
                  borderRadius: 16,
                  border: `1px solid ${error ? "var(--crit)" : "var(--line)"}`,
                  background: "var(--field)",
                }}
              >
                <span aria-hidden="true" style={{ fontWeight: 600, color: "var(--muted)" }}>
                  +31
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder={t.phonePlaceholder}
                  value={raw}
                  onChange={(e) => {
                    setRaw(e.target.value);
                    setError(null);
                  }}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "drv-signin-error" : undefined}
                  style={{ flex: 1, minWidth: 0, border: 0, background: "transparent", font: `500 17px ${F.body}`, color: "var(--text)", outline: "none" }}
                />
              </span>
            </label>
            <button type="submit" className="drv-cta press" disabled={busy}>
              {busy ? t.sending : t.sendCode}
              {!busy && <Ic d={D.arrow} size={18} style={{ strokeWidth: 2.2 }} />}
            </button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (code.length === 6) void verify(code);
            }}
            style={{ display: "flex", flexDirection: "column", gap: 14 }}
          >
            <div>
              <label htmlFor="drv-code" style={{ fontSize: 14, fontWeight: 600 }}>
                {t.codeLabel}
              </label>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.sentTo(prettyPhone(phone ?? ""))}</div>
            </div>
            <div className="drv-code">
              {Array.from({ length: 6 }, (_, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  style={{
                    height: 56,
                    borderRadius: 14,
                    border: `1.5px solid ${i === Math.min(code.length, 5) && !busy ? "var(--green)" : error ? "var(--crit-line)" : "var(--line)"}`,
                    background: "var(--field)",
                    display: "grid",
                    placeItems: "center",
                    font: `700 22px ${F.display}`,
                  }}
                >
                  {code[i] ?? ""}
                </span>
              ))}
              <input
                id="drv-code"
                ref={codeRef}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={6}
                value={code}
                disabled={busy}
                onChange={(e) => onCode(e.target.value)}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "drv-signin-error" : undefined}
              />
            </div>
            <button type="submit" className="drv-cta press" disabled={busy || code.length < 6}>
              {busy ? t.checking : t.signIn}
              {!busy && <Ic d={D.arrow} size={18} style={{ strokeWidth: 2.2 }} />}
            </button>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => {
                  setStep("phone");
                  setError(null);
                }}
                style={linkBtn}
              >
                {t.otherNumber}
              </button>
              <button type="button" disabled={wait > 0 || busy} onClick={() => phone && void send(phone)} style={{ ...linkBtn, color: wait > 0 ? "var(--muted)" : "var(--green)" }}>
                {wait > 0 ? t.resendIn(wait) : t.resend}
              </button>
            </div>
          </form>
        )}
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

const linkBtn = {
  border: 0,
  background: "transparent",
  color: "var(--green)",
  font: `600 14px ${F.body}`,
  cursor: "pointer",
  minHeight: 44,
  padding: 0,
} as const;
