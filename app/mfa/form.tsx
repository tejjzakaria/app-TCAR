"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { F } from "@/lib/fonts";
import { createClient } from "@/lib/supabase/client";
import { logEvent } from "@/lib/activity";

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
 */
export function TwoStep() {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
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
      if (statusError) return fail("Could not check your account. Try again in a moment.");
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
      if (enrollError || !enrolled) return fail(enrollError?.message ?? "Could not start the setup.");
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
      if (result === "timeout") fail("This is taking too long. Check your connection and try again.");
    } catch (err) {
      if (sessionGone(err as { name?: string; code?: string })) return endSession(router);
      fail("Could not check your account. Try again in a moment.");
    } finally {
      clearTimeout(timer);
    }
  }, [router]);

  useEffect(() => {
    // React runs effects twice in development: enrolling twice would leave a stray factor.
    if (started.current) return;
    started.current = true;
    void check();
  }, [check]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (step.kind !== "enroll" && step.kind !== "verify") return;
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) return setError("Enter the 6-digit code from your authenticator app.");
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
      const wrongCode = error.code === "mfa_verification_failed" || /invalid|expired|code/i.test(error.message);
      setError(
        !wrongCode
          ? error.message
          : step.kind === "enroll"
            ? "That code doesn’t match this QR code. If Team Cargo shows up more than once in your app, delete every Team Cargo entry, scan the QR code above again and enter the code of the new entry."
            : "That code didn’t work. Codes change every 30 seconds: enter the one your app shows now.",
      );
      return;
    }
    clearSetup();
    if (step.kind === "enroll") await logEvent(sb, "mfa_enrolled");
    await logEvent(sb, "signed_in");
    router.replace("/dashboard");
    router.refresh();
  };

  // Throws away the setup on screen and shows a new QR code.
  const startOver = () => {
    clearSetup();
    setCode("");
    setError(null);
    void check();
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
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "var(--bg)", color: "var(--text)" }}>
      <div style={card}>
        <div style={{ font: `500 11px ${F.mono}`, letterSpacing: ".16em", color: "var(--muted)" }}>TEAM CARGO · TWO-STEP SIGN-IN</div>

        {step.kind === "loading" && (
          <p role="status" style={{ margin: 0, color: "var(--muted)" }}>
            Checking your account…
          </p>
        )}

        {step.kind === "error" && (
          <>
            <h1 style={h1}>Something went wrong</h1>
            <p role="alert" style={{ margin: 0, color: "var(--err)" }}>
              {step.message}
            </p>
            <button type="button" onClick={() => void check()} style={{ ...ghost, alignSelf: "flex-start" }}>
              Try again
            </button>
          </>
        )}

        {step.kind === "denied" && (
          <>
            <h1 style={h1}>No access</h1>
            <p style={{ margin: 0, lineHeight: 1.5, color: "var(--muted)" }}>
              This account is not on the Team Cargo team list. Ask someone with full access to add your email address in Settings, then sign in again.
            </p>
          </>
        )}

        {(step.kind === "enroll" || step.kind === "verify") && (
          <form onSubmit={submit} noValidate style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h1 style={h1}>{enroll ? "Set up your authenticator app" : "Enter your code"}</h1>
            {enroll ? (
              <>
                <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.55, color: "var(--muted)", fontSize: 14 }}>
                  <li>Open an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password…).</li>
                  <li>Scan this code, or type the key below into the app.</li>
                  <li>Enter the 6-digit code the app shows.</li>
                </ol>
                <div style={{ display: "grid", placeItems: "center", padding: 14, borderRadius: 18, background: "#FFFFFF" }}>
                  {/* An SVG data URL from Supabase Auth: next/image adds nothing here. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={step.qr} alt="QR code to add Team Cargo to your authenticator app" width={184} height={184} />
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <code
                    aria-label="Setup key"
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
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </>
            ) : (
              <p style={{ margin: 0, lineHeight: 1.5, color: "var(--muted)", fontSize: 14 }}>
                Open your authenticator app and enter the 6-digit code for Team Cargo.
              </p>
            )}
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 600 }}>
              6-digit code
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, "").slice(0, 7))}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                placeholder="123 456"
                aria-invalid={error ? true : undefined}
                style={{
                  height: 54,
                  padding: "0 16px",
                  borderRadius: 14,
                  border: "1px solid var(--line)",
                  background: "var(--field)",
                  color: "var(--text)",
                  font: `600 20px ${F.mono}`,
                  letterSpacing: ".3em",
                }}
              />
            </label>
            {error && (
              <div role="alert" style={{ fontSize: 14, color: "var(--err)", fontWeight: 500 }}>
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
              {busy ? "Checking…" : enroll ? "Turn on two-step sign-in" : "Continue"}
            </button>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--muted)" }}>
              Codes are based on your phone’s clock: make sure it sets the time automatically.
            </p>
            {enroll ? (
              <button type="button" onClick={startOver} disabled={busy} style={{ ...ghost, alignSelf: "flex-start" }}>
                Start over with a new QR code
              </button>
            ) : (
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--muted)" }}>
                Lost your phone? Ask someone with full access to reset your two-step sign-in.
              </p>
            )}
          </form>
        )}

        {step.kind !== "loading" && (
          <button type="button" onClick={signOut} style={{ ...ghost, alignSelf: "center", border: 0, background: "transparent" }}>
            Sign out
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
  padding: 32,
  borderRadius: 28,
  background: "var(--glass)",
  border: "1px solid var(--glass-line)",
  boxShadow: "var(--glass-sh)",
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
