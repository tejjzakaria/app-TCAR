"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useState, useTransition, type CSSProperties } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { useShellT } from "@/lib/i18n/client";
import { reloadShell } from "@/lib/shell-store";

/**
 * Reloads the current page's data from the server (router.refresh: no full page load, what's typed in
 * client state stays) and the shared shell data such as the notifications. Spins until both are back.
 */
export function RefreshButton({ buttonStyle }: { buttonStyle: CSSProperties }) {
  // In the top bar, so in every page's prerendered loading state: shell-safe texts.
  const { t } = useShellT("nav");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shell, setShell] = useState(false);
  const busy = pending || shell;

  function refresh() {
    if (busy) return;
    setShell(true);
    void Promise.resolve(reloadShell()).finally(() => setShell(false));
    startTransition(() => router.refresh());
  }

  return (
    <button
      type="button"
      onClick={refresh}
      aria-label={busy ? t.refreshing : t.refresh}
      title={busy ? t.refreshing : t.refresh}
      aria-busy={busy}
      style={{ ...buttonStyle, cursor: busy ? "progress" : "pointer" }}
    >
      <Icon d={ICONS.refresh} size={18} className={busy ? "tc-spin" : undefined} />
    </button>
  );
}
