"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { supabaseConfigured } from "@/lib/supabase/env";
import { Icon, ICONS } from "./Icon";
import { logEvent } from "@/lib/activity";
import { useShellT } from "@/lib/i18n/client";

/** Ends this browser's Supabase session (other devices stay signed in) and returns to the sign-in page. */
export function useSignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const signOut = async () => {
    setBusy(true);
    if (supabaseConfigured) {
      const sb = createClient();
      await logEvent(sb, "signed_out");
      await sb.auth.signOut({ scope: "local" }).catch(() => {});
    }
    router.replace("/");
    router.refresh();
  };
  return { signOut, busy };
}

/** An icon button that signs out. */
export function SignOutButton() {
  const { signOut, busy } = useSignOut();
  // useShellT, not useT: this button may sit in the prerendered top bar.
  const { t } = useShellT("ui");

  return (
    <button
      type="button"
      onClick={signOut}
      disabled={busy}
      aria-label={t.signOut}
      title={t.signOut}
      style={{
        width: 34,
        height: 34,
        borderRadius: 10,
        display: "grid",
        placeItems: "center",
        color: "var(--muted)",
        background: "transparent",
        border: 0,
        cursor: busy ? "wait" : "pointer",
        opacity: busy ? 0.5 : 1,
      }}
    >
      <Icon d={ICONS.signOut} size={17} />
    </button>
  );
}
