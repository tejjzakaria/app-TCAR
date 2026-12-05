"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Icon, ICONS } from "@/components/Icon";
import { F } from "@/lib/fonts";
import { useShellT } from "@/lib/i18n/client";
import { dismissToast, useToasts } from "@/lib/toast";

/** Shows the toasts from lib/toast. Rendered once, in the app layout. */
export function Toaster() {
  // In the app layout's prerendered shell: shell-safe texts (toasts only show after hydration anyway).
  const { t: tn } = useShellT("nav");
  const toasts = useToasts();
  return (
    <div
      aria-live="polite"
      style={{
        position: "fixed",
        left: "50%",
        bottom: 24,
        transform: "translateX(-50%)",
        zIndex: 60,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 8,
        pointerEvents: "none",
      }}
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === "crit" ? "alert" : "status"}
          className="toast-in"
          style={{
            pointerEvents: "auto",
            display: "flex",
            alignItems: "center",
            gap: 12,
            minHeight: 44,
            maxWidth: "min(560px, calc(100vw - 32px))",
            padding: "8px 8px 8px 16px",
            borderRadius: 14,
            background: "#0E1F15",
            color: "#F2F7F3",
            boxShadow: "0 20px 40px -18px rgba(6,40,20,.6)",
            font: `500 14px ${F.body}`,
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              flex: "none",
              background: t.tone === "crit" ? "#FF8A7E" : t.tone === "info" ? "#A9C1FF" : "#8BE29A",
            }}
          />
          <span style={{ flex: 1 }}>{t.text}</span>
          {t.action && (
            <button
              type="button"
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
              style={{
                height: 30,
                padding: "0 12px",
                borderRadius: 9,
                border: 0,
                background: "#D4F25A",
                color: "#1B2A06",
                font: `700 13px ${F.body}`,
                cursor: "pointer",
              }}
            >
              {t.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label={tn.dismiss}
            onClick={() => dismissToast(t.id)}
            style={{
              width: 30,
              height: 30,
              borderRadius: 9,
              border: 0,
              background: "transparent",
              color: "#9DB5A6",
              cursor: "pointer",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Icon d={ICONS.close} size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
