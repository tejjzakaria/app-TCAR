"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { F } from "@/lib/fonts";
import { createClient } from "@/lib/supabase/client";
import { logEvent } from "@/lib/activity";

/**
 * Reached from the password-reset email (via /auth/callback, which signs the
 * user in). Sets a new password, then opens the dashboard.
 */
export function ResetPassword() {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) return setError("Use at least 8 characters.");
    if (pw !== pw2) return setError("The two passwords don’t match.");
    setBusy(true);
    setError(null);
    const sb = createClient();
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) {
      setBusy(false);
      setError(
        error.message.toLowerCase().includes("session")
          ? "This reset link has expired. Request a new one from the sign-in page."
          : error.message,
      );
      return;
    }
    await logEvent(sb, "password_changed");
    router.replace("/dashboard");
    router.refresh();
  };

  const field = {
    width: "100%",
    height: 54,
    padding: "0 16px",
    borderRadius: 14,
    border: "1px solid var(--line)",
    background: "var(--field)",
    color: "var(--text)",
    font: `500 15px ${F.body}`,
  } as const;

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "var(--bg)", color: "var(--text)" }}>
      <form
        onSubmit={submit}
        noValidate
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
        <div style={{ font: `500 11px ${F.mono}`, letterSpacing: ".16em", color: "var(--muted)" }}>TEAM CARGO</div>
        <h1 style={{ margin: 0, fontFamily: F.display, fontWeight: 700, fontSize: 26, letterSpacing: "-.025em" }}>Choose a new password</h1>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 600 }}>
          New password
          <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} style={field} />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 600 }}>
          Repeat new password
          <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} style={field} />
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
          {busy ? "Saving…" : "Save password"}
        </button>
        <Link href="/" style={{ fontSize: 14, textAlign: "center" }}>
          Back to sign in
        </Link>
      </form>
    </main>
  );
}
