"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { F } from "@/lib/fonts";
import { createClient } from "@/lib/supabase/client";
import { logEvent } from "@/lib/activity";
import { useT } from "@/lib/i18n/client";
import { CODE_LENGTH, CodeInput } from "./code-input";

/** The server ended this session (signed out elsewhere, or revoked by someone with full access). */
function sessionGone(error: { name?: string; code?: string; status?: number } | null | undefined) {
  return !!error && (error.name === "AuthSessionMissingError" || error.code === "session_not_found" || error.code === "session_expired");
}

type AppRouter = ReturnType<typeof useRouter>;

/** How long the account check may take before the page offers to try again. */
const CHECK_TIMEOUT_MS = 15_000;

/** Clears a dead session from this browser, so the sign-in page does not bounce back to /mfa. */
async function endSession(router: AppRouter) {
  clearSetup();
  await createClient()
    .auth.signOut({ scope: "local" })
    .catch(() => {});
  router.replace("/?error=session");
  router.refresh();
}

type Setup = { factorId: string; qr: string; secret: string };

// The setup on screen, kept for this tab only until the first code is accepted
// (Supabase shows a setup key once, so a reload could not show it again).
const SETUP_KEY = "tc-mfa-setup";

function savedSetup(): Setup | null {
  try {
    const raw = sessionStorage.getItem(SETUP_KEY);
    const v = raw ? (JSON.parse(raw) as Partial<Setup>) : null;
    return v?.factorId && v.qr && v.secret ? { factorId: v.factorId, qr: v.qr, secret: v.secret } : null;
  } catch {
    return null;
  }
}

function saveSetup(setup: Setup) {
  try {
    sessionStorage.setItem(SETUP_KEY, JSON.stringify(setup));
  } catch {}
}

function clearSetup() {
  try {
    sessionStorage.removeItem(SETUP_KEY);
  } catch {}
}

type Step =
  | { kind: "loading" }
  | { kind: "denied" }
  | ({ kind: "enroll" } & Setup)
  | { kind: "verify"; factorId: string }
  | { kind: "error"; message: string };

/**
 * Two-step sign-in, required for every team member after the password or
 * email link. The first time, the user links an authenticator app (scan the QR
 * code, enter a code); after that, they enter the app's current 6-digit code.
 * Accounts that are not on the team list get a "no access" message instead.
 * Someone who can no longer get codes asks for a reset, which a person with
 * full access carries out (Settings → Team): a password alone never resets it.
 */
export function TwoStep() {
  const router = useRouter();
  const t = useT("auth").mfa;
  const [step, setStep] = useState<Step>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bumped on every wrong code, to shake the boxes.
  const [wrongTries, setWrongTries] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  const codeId = useId();
  const [copied, setCopied] = useState(false);
  // Asking for a reset of the authenticator: the panel, then the request.
  const [lost, setLost] = useState<"closed" | "open" | "asking" | "asked">("closed");
  const [lostError, setLostError] = useState<string | null>(null);
  const started = useRef(false);
  const checkId = useRef(0);

  // Works out which screen to show. Every step is guarded: an error, an ended
  // session or a call that never answers ends on a screen, never on "Checking…".
  const check = useCallback(async () => {
    // A slower, older check must not overwrite the screen of a newer one.
    const id = ++checkId.current;
    const show = (next: Step) => {
      if (id === checkId.current) setStep(next);
    };
    setStep({ kind: "loading" });
    const sb = createClient();
    const fail = (message: string) => show({ kind: "error", message });

    const run = async (): Promise<void> => {
      // getUser asks the server, so it also notices a session that was ended elsewhere.
      const { data: auth, error: userError } = await sb.auth.getUser();
      if (!auth.user || sessionGone(userError)) return endSession(router);

      const { data: aal, error: aalError } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      if (sessionGone(aalError)) return endSession(router);
      if (aal?.currentLevel === "aal2") return router.replace("/dashboard");

      const { data: status, error: statusError } = await sb.rpc("my_staff_status").maybeSingle<{ on_team: boolean }>();
      if (statusError) return fail(t.errCheck);
      if (!status?.on_team) return show({ kind: "denied" });

      const { data: factors, error: listError } = await sb.auth.mfa.listFactors();
      if (sessionGone(listError)) return endSession(router);
      if (listError) return fail(listError.message);

      const ready = factors.totp[0];
      if (ready) return show({ kind: "verify", factorId: ready.id });

      // A reload keeps the setup that is on screen, so a QR code that was already
      // scanned stays valid. Other unfinished setups are cleared.
      const unfinished = factors.all.filter((f) => f.factor_type === "totp" && f.status === "unverified");
      const kept = savedSetup();
      if (kept && unfinished.some((f) => f.id === kept.factorId)) {
        for (const f of unfinished.filter((f) => f.id !== kept.factorId)) await sb.auth.mfa.unenroll({ factorId: f.id });
        return show({ kind: "enroll", ...kept });
      }
      clearSetup();
      for (const f of unfinished) {
        const { error: unenrollError } = await sb.auth.mfa.unenroll({ factorId: f.id });
        if (sessionGone(unenrollError)) return endSession(router);
      }
      const { data: enrolled, error: enrollError } = await sb.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Authenticator ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
        issuer: "Team Cargo",
      });
      if (sessionGone(enrollError)) return endSession(router);
      if (enrollError || !enrolled) return fail(enrollError?.message ?? t.errSetup);
      const setup = { factorId: enrolled.id, qr: enrolled.totp.qr_code, secret: enrolled.totp.secret };
      saveSetup(setup);
      show({ kind: "enroll", ...setup });
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), CHECK_TIMEOUT_MS);
    });
    try {
      const result = await Promise.race([run(), timeout]);
      if (result === "timeout") fail(t.errTimeout);
    } catch (err) {
      if (sessionGone(err as { name?: string; code?: string })) return endSession(router);
      fail(t.errCheck);
    } finally {
      clearTimeout(timer);
    }
  }, [router, t]);

  useEffect(() => {
    // React runs effects twice in development: enrolling twice would leave a stray factor.
    if (started.current) return;
    started.current = true;
    void check();
  }, [check]);

  const verify = async (value: string) => {
    if (busy || (step.kind !== "enroll" && step.kind !== "verify")) return;
    const digits = value.replace(/\D/g, "");
    if (digits.length !== CODE_LENGTH) {
      codeRef.current?.focus();
      return setError(t.errCode);
    }
    setBusy(true);
    setError(null);
    const sb = createClient();
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: step.factorId, code: digits });
    if (sessionGone(error)) return endSession(router);
    if (error) {
      if (error.code === "mfa_verification_failed")
        void logEvent(sb, "mfa_failed", null, { during: step.kind === "enroll" ? "setup" : "sign-in" });
      setBusy(false);
      setCode("");
      setWrongTries((n) => n + 1);
      // Back to the first box, ready for the next code.
      requestAnimationFrame(() => codeRef.current?.focus());
      const wrongCode = error.code === "mfa_verification_failed" || /invalid|expired|code/i.test(error.message);
      setError(
        !wrongCode
          ? error.message
          : step.kind === "enroll"
            ? t.errEnrollCode
            : t.errVerifyCode,
      );
      return;
    }
    clearSetup();
    if (step.kind === "enroll") await logEvent(sb, "mfa_enrolled");
    await logEvent(sb, "signed_in");
    router.replace("/dashboard");
    router.refresh();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void verify(code);
  };

  // Throws away the setup on screen and shows a new QR code.
  const startOver = () => {
    clearSetup();
    setCode("");
    setError(null);
    void check();
  };

  const askReset = async () => {
    setLost("asking");
    setLostError(null);
    const { error } = await createClient().rpc("request_mfa_reset");
    if (sessionGone(error)) return endSession(router);
    if (error) {
      setLost("open");
      setLostError(t.errAsk);
      return;
    }
    setLost("asked");
  };

  // Only this browser: other devices stay signed in.
  const signOut = async () => {
    clearSetup();
    const sb = createClient();
    await logEvent(sb, "signed_out");
    await sb.auth.signOut({ scope: "local" });
    router.replace("/");
    router.refresh();
  };

  const copySecret = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const enroll = step.kind === "enroll";

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: "clamp(16px, 4vw, 24px)", background: "var(--bg)", color: "var(--text)" }}>
      <div style={card}>
        <div style={{ font: `500 11px ${F.mono}`, letterSpacing: ".16em", color: "var(--muted)" }}>{t.eyebrow}</div>

        {step.kind === "loading" && (
          <p role="status" style={{ margin: 0, color: "var(--muted)" }}>
            {t.checkingAccount}
          </p>
        )}

        {step.kind === "error" && (
          <>
            <h1 style={h1}>{t.errTitle}</h1>
            <p role="alert" style={{ margin: 0, color: "var(--err)" }}>
              {step.message}
            </p>
            <button type="button" onClick={() => void check()} style={{ ...ghost, alignSelf: "flex-start" }}>
              {t.tryAgain}
            </button>
          </>
        )}

        {step.kind === "denied" && (
          <>
            <h1 style={h1}>{t.deniedTitle}</h1>
            <p style={{ margin: 0, lineHeight: 1.5, color: "var(--muted)" }}>
              {t.deniedBody}
            </p>
          </>
        )}

        {(step.kind === "enroll" || step.kind === "verify") && (
          <form onSubmit={submit} noValidate style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h1 style={h1}>{enroll ? t.enrollTitle : t.verifyTitle}</h1>
            {enroll ? (
              <>
                <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.55, color: "var(--muted)", fontSize: 14 }}>
                  <li>{t.step1}</li>
                  <li>{t.step2}</li>
                  <li>{t.step3}</li>
                </ol>
                <div style={{ display: "grid", placeItems: "center", padding: 14, borderRadius: 18, background: "#FFFFFF" }}>
                  {/* An SVG data URL from Supabase Auth: next/image adds nothing here. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={step.qr} alt={t.qrAlt} width={184} height={184} />
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <code
                    aria-label={t.setupKey}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: "10px 12px",
                      borderRadius: 12,
                      background: "var(--field)",
                      border: "1px solid var(--line)",
                      font: `500 13px ${F.mono}`,
                      letterSpacing: ".06em",
                      wordBreak: "break-all",
                    }}
                  >
                    {step.secret.replace(/(.{4})/g, "$1 ").trim()}
                  </code>
                  <button type="button" onClick={() => copySecret(step.secret)} style={ghost}>
                    {copied ? t.copied : t.copy}
                  </button>
                </div>
              </>
            ) : (
              <p style={{ margin: 0, lineHeight: 1.5, color: "var(--muted)", fontSize: 14 }}>
                {t.verifyLead}
              </p>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <label htmlFor={codeId} style={{ fontSize: 13, fontWeight: 600 }}>
                {t.codeLabel}
              </label>
              <CodeInput
                ref={codeRef}
                id={codeId}
                value={code}
                onChange={(digits) => {
                  setCode(digits);
                  if (error) setError(null);
                }}
                onComplete={(digits) => void verify(digits)}
                invalid={!!error}
                shake={wrongTries}
                busy={busy}
                autoFocus
                describedBy={error ? `${codeId}-error` : undefined}
              />
            </div>
            {error && (
              <div id={`${codeId}-error`} role="alert" style={{ fontSize: 14, color: "var(--err)", fontWeight: 500 }}>
                {error}
              </div>
            )}
            <button
              type="submit"
              className="tc-btn"
              disabled={busy}
              style={{
                height: 54,
                border: 0,
                borderRadius: 14,
                background: "var(--primary)",
                color: "var(--on-primary)",
                font: `600 15px ${F.body}`,
                cursor: busy ? "wait" : "pointer",
              }}
            >
              {busy ? t.checking : enroll ? t.turnOn : t.continue}
            </button>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--muted)" }}>
              {t.clockHint}
            </p>
            {enroll ? (
              <button type="button" onClick={startOver} disabled={busy} style={{ ...ghost, alignSelf: "flex-start" }}>
                {t.startOver}
              </button>
            ) : lost === "closed" ? (
              <button
                type="button"
                onClick={() => setLost("open")}
                style={{ ...ghost, alignSelf: "flex-start" }}
              >
                {t.lostButton}
              </button>
            ) : (
              <section aria-label={t.lostTitle} role={lost === "asked" ? "status" : undefined} style={lostPanel}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{lost === "asked" ? t.askedTitle : t.lostTitle}</div>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--muted)" }}>
                  {lost === "asked" ? t.askedBody : t.lostBody}
                </p>
                {lostError && (
                  <div role="alert" style={{ fontSize: 13, color: "var(--err)", fontWeight: 500 }}>
                    {lostError}
                  </div>
                )}
                {lost !== "asked" && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={() => void askReset()}
                      disabled={lost === "asking"}
                      style={{ ...ghost, background: "var(--primary)", color: "var(--on-primary)", border: 0 }}
                    >
                      {lost === "asking" ? t.asking : t.askReset}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLost("closed");
                        setLostError(null);
                      }}
                      disabled={lost === "asking"}
                      style={ghost}
                    >
                      {t.cancel}
                    </button>
                  </div>
                )}
              </section>
            )}
          </form>
        )}

        {step.kind !== "loading" && (
          <button type="button" onClick={signOut} style={{ ...ghost, alignSelf: "center", border: 0, background: "transparent" }}>
            {t.signOut}
          </button>
        )}
      </div>
    </main>
  );
}

const card: CSSProperties = {
  width: "100%",
  maxWidth: 440,
  display: "flex",
  flexDirection: "column",
  gap: 16,
  padding: "clamp(22px, 6vw, 32px)",
  borderRadius: 28,
  background: "var(--glass)",
  border: "1px solid var(--glass-line)",
  boxShadow: "var(--glass-sh)",
};

const lostPanel: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 10,
  padding: "14px 16px",
  borderRadius: 16,
  border: "1px solid var(--line)",
  background: "var(--field)",
};

const h1: CSSProperties = { margin: 0, fontFamily: F.display, fontWeight: 700, fontSize: 26, letterSpacing: "-.025em" };

const ghost: CSSProperties = {
  height: 40,
  padding: "0 14px",
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  font: `600 14px ${F.body}`,
  cursor: "pointer",
};
