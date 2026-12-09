"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { F } from "@/lib/fonts";
import { useHydrated, useShellT } from "@/lib/i18n/client";
import { Icon, ICONS } from "./Icon";
import { setNavOpen, useNavOpen } from "./navDrawer";
import { NewDriverDialog } from "./NewDriverDialog";
import { LanguageSwitch } from "./topbar/LanguageSwitch";
import { NotificationsMenu } from "./topbar/NotificationsMenu";
import { ProfileMenu } from "./topbar/ProfileMenu";
import { RefreshButton } from "./topbar/RefreshButton";
import { UploadDocumentsDialog } from "./UploadDocumentsDialog";

const QUICK = [
  {
    label: "addDriver",
    hint: "addDriverHint",
    key: "D",
    href: "/drivers",
    dialog: "driver",
    d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6",
  },
  {
    label: "uploadDocument",
    hint: "uploadDocumentHint",
    key: "U",
    href: "/documents",
    dialog: "upload",
    d: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M12 18v-6M9 15l3-3 3 3",
  },
] as const;

/** Amsterdam time as HH:MM, refreshed every 15 s. Empty until mounted (no time during prerender). */
export function useAmsClock() {
  const [clock, setClock] = useState("");
  useEffect(() => {
    const tick = () => {
      try {
        setClock(new Date().toLocaleTimeString("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" }));
      } catch {
        setClock("");
      }
    };
    tick();
    const id = setInterval(tick, 15000);
    return () => clearInterval(id);
  }, []);
  return clock;
}

const iconBtn = {
  position: "relative",
  width: 44,
  height: 44,
  borderRadius: 14,
  border: "1px solid var(--glass-line)",
  background: "var(--field)",
  cursor: "pointer",
  display: "grid",
  placeItems: "center",
  color: "var(--text)",
} as const;

type Props = {
  eyebrow: ReactNode;
  heading: ReactNode;
};

/**
 * Page header: eyebrow + title, Amsterdam clock, search, refresh, notifications, Quick add and the profile menu.
 * Also part of every page's prerendered loading state, hence useShellT.
 */
export function Topbar({ eyebrow, heading }: Props) {
  const { t, tx } = useShellT("nav");
  // The dialogs hold a lot of text; they mount once the page has hydrated (they start closed).
  const hydrated = useHydrated();
  const clock = useAmsClock();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"driver" | "upload" | null>(null);
  const navOpen = useNavOpen();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div style={{ position: "relative", zIndex: 10, width: "100%", color: "var(--text)" }}>
      {open && (
        <button
          type="button"
          aria-label={t.closeMenu}
          onClick={() => setOpen(false)}
          style={{ position: "fixed", inset: 0, zIndex: 1, border: 0, background: "rgba(15,23,18,.04)", cursor: "default" }}
        />
      )}
      <header
        className="glass tb"
        style={{
          position: "relative",
          zIndex: 2,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
          padding: "14px 16px 14px 24px",
          borderRadius: 24,
        }}
      >
        {/* Phones only (globals.css): opens the sidebar as a drawer. */}
        <button
          type="button"
          className="tb-menu"
          aria-label={t.openNav}
          aria-expanded={navOpen}
          onClick={() => setNavOpen(true)}
          style={{ ...iconBtn, display: "none" }}
        >
          <Icon d={ICONS.menu} />
        </button>
        <div className="tb-title" style={{ minWidth: 0 }}>
          <div style={{ font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--muted)" }}>{eyebrow}</div>
          <h1
            className="tb-h1"
            style={{ margin: "4px 0 0", font: `700 26px ${F.display}`, letterSpacing: "-.025em", lineHeight: 1.15, overflow: "hidden" }}
          >
            <span className="title-in">{heading}</span>
          </h1>
        </div>

        <div className="tb-actions" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span
            className="tb-wide"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              height: 44,
              padding: "0 14px",
              borderRadius: 14,
              background: "var(--field)",
              font: `500 12px ${F.mono}`,
              color: "var(--muted)",
            }}
          >
            <span
              aria-hidden="true"
              style={{ width: 7, height: 7, borderRadius: "50%", background: "#00A651", boxShadow: "0 0 0 4px rgba(0,166,81,.18)" }}
            />
            AMS {clock || "--:--"}
          </span>

          <label className="tb-wide" style={{ position: "relative", display: "block" }}>
            <span className="sr-only-tc">{tx((m) => m.search)}</span>
            <Icon d={ICONS.search} style={{ position: "absolute", left: 14, top: 13, color: "var(--muted)" }} />
            <input
              type="search"
              placeholder={t.searchPlaceholder}
              style={{
                width: 240,
                maxWidth: "100%",
                height: 44,
                padding: "0 48px 0 42px",
                borderRadius: 14,
                border: "1px solid var(--glass-line)",
                background: "var(--field)",
                font: `400 14px ${F.body}`,
                color: "var(--text)",
              }}
            />
            <span
              style={{
                position: "absolute",
                right: 10,
                top: 11,
                font: `500 11px ${F.mono}`,
                padding: "3px 6px",
                borderRadius: 6,
                background: "var(--chip)",
                color: "var(--muted)",
              }}
            >
              ⌘K
            </span>
          </label>

          <LanguageSwitch />

          <RefreshButton buttonStyle={iconBtn} />

          <NotificationsMenu buttonStyle={iconBtn} />

          <div style={{ position: "relative" }}>
            <button
              type="button"
              className="qa"
              aria-label={t.quickAdd}
              onClick={() => setOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={open}
              style={{
                height: 44,
                padding: "0 14px 0 16px",
                border: 0,
                borderRadius: 14,
                background: "#D4F25A",
                color: "#1B2A06",
                font: `600 14px ${F.body}`,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 8,
                boxShadow: "0 8px 20px -10px rgba(110,140,10,.7)",
              }}
            >
              <Icon d={ICONS.plus} strokeWidth={2.4} />
              <span className="tb-qa-text">{tx((m) => m.quickAdd)}</span>
              <Icon
                className="tb-qa-text"
                d={ICONS.chevronDown}
                size={16}
                strokeWidth={2.2}
                style={{ transition: "transform .2s", transform: open ? "rotate(180deg)" : "none" }}
              />
            </button>
            {open && (
              <div
                className="menu qa-menu"
                role="menu"
                aria-label={t.quickAdd}
                style={{
                  position: "absolute",
                  right: 0,
                  top: 52,
                  width: 300,
                  maxWidth: "calc(100vw - 40px)",
                  padding: 8,
                  borderRadius: 20,
                  background: "var(--menu)",
                  border: "1px solid var(--glass-line)",
                  boxShadow: "0 30px 60px -24px rgba(6,40,20,.45)",
                }}
              >
                <div style={{ font: `500 10px ${F.mono}`, letterSpacing: ".16em", color: "var(--muted)", padding: "8px 10px 6px" }}>
                  {t.quickAddCaps}
                </div>
                {QUICK.map((q) => (
                  <Link
                    key={q.key}
                    href={q.href}
                    role="menuitem"
                    className="mi"
                    onClick={(e) => {
                      setOpen(false);
                      e.preventDefault();
                      setDialog(q.dialog);
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "8px 10px",
                      borderRadius: 12,
                      textDecoration: "none",
                      color: "var(--text)",
                      fontWeight: 400,
                    }}
                  >
                    <span
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 11,
                        flex: "none",
                        display: "grid",
                        placeItems: "center",
                        background: "#063A1F",
                        color: "#D4F25A",
                      }}
                    >
                      <Icon d={q.d} size={17} />
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 14, fontWeight: 600 }}>{t[q.label]}</span>
                      <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{t[q.hint]}</span>
                    </span>
                    <span
                      style={{
                        font: `500 11px ${F.mono}`,
                        padding: "3px 7px",
                        borderRadius: 6,
                        background: "var(--chip)",
                        color: "var(--muted)",
                      }}
                    >
                      {q.key}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <ProfileMenu />
        </div>
      </header>
      {hydrated && (
        <>
          <NewDriverDialog open={dialog === "driver"} onClose={() => setDialog(null)} />
          <UploadDocumentsDialog open={dialog === "upload"} onClose={() => setDialog(null)} />
        </>
      )}
    </div>
  );
}
