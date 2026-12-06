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
import { turnOffHere } from "../_ui/push";

/** Signs the driver out on this phone only. */
export function SignOutButton() {
  const t = useT("driverApp").me;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="drv-btn2 press"
      disabled={busy}
      style={{ height: 50, color: "var(--crit)" }}
      onClick={async () => {
        setBusy(true);
        // Stop notifications for this account on this phone; never let it hold up signing out.
        await Promise.race([turnOffHere().catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);
        await createDriverBrowserClient().auth.signOut({ scope: "local" });
        router.replace("/driver/sign-in");
        router.refresh();
      }}
    >
      {busy ? t.signingOut : t.signOut}
    </button>
  );
}
