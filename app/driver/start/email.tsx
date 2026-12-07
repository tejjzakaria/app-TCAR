"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { field, fieldLabel } from "../_ui/styles";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The driver types their private email; saved on their private details. */
export function PrivateEmailForm({ initial }: { initial: string }) {
  const t = useT("driverApp").start;
  const router = useRouter();
  const [email, setEmail] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!EMAIL.test(clean) || clean.length > 254) return setError(t.emailInvalid);
    setBusy(true);
    setError(null);
    const { error: err } = await createDriverBrowserClient().rpc("driver_set_private_email", { email: clean });
    if (err) {
      setBusy(false);
      return setError(err.code === "22023" ? t.emailInvalid : t.emailFailed);
    }
    router.refresh();
  }

  return (
    <form onSubmit={save} noValidate style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <label style={fieldLabel}>
        {t.emailLabel}
        <input
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={254}
          value={email}
          disabled={busy}
          aria-invalid={Boolean(error)}
          onChange={(e) => {
            setEmail(e.target.value);
            setError(null);
          }}
          style={field}
        />
      </label>
      {error && (
        <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--crit)" }}>
          {error}
        </p>
      )}
      <button type="submit" className="drv-cta press" style={{ height: 54 }} disabled={busy}>
        {busy && <span className="drv-spin" aria-hidden="true" />}
        {busy ? t.emailSaving : t.emailSave}
      </button>
    </form>
  );
}
