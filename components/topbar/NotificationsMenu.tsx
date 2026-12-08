"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { Segmented } from "@/components/Choice";
import { Icon, ICONS } from "@/components/Icon";
import { timeAgo } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useShellT } from "@/lib/i18n/client";
import type { AppNotification, NotificationKind } from "@/lib/notifications";
import { markRead, useShell } from "@/lib/shell-store";
import { panel, useMenu } from "./menu";

const KIND_ICON: Record<NotificationKind, string> = {
  doc: ICONS.documents,
  application: ICONS.applications,
  shift: ICONS.planning,
  invoice: ICONS.invoicing,
  flags: ICONS.flag,
  sick: ICONS.planning,
  docSent: ICONS.documents,
  vanCheck: ICONS.fleet,
  leave: ICONS.leave,
  swap: ICONS.planning,
  fineDispute: ICONS.deductions,
  mfaReset: ICONS.lock,
};
const TONE: Record<AppNotification["tone"], { bg: string; fg: string }> = {
  crit: { bg: "var(--crit-bg)", fg: "var(--crit)" },
  warn: { bg: "var(--warn-bg)", fg: "var(--warn)" },
  info: { bg: "var(--info-bg)", fg: "var(--info)" },
};

/** The bell: things to act on, built from live data, with read and unread per person. */
export function NotificationsMenu({ buttonStyle }: { buttonStyle: CSSProperties }) {
  // In the top bar, so in every page's prerendered loading state: shell-safe texts.
  const { t, locale } = useShellT("nav");
  const shell = useShell();
  const { open, setOpen, wrapRef, buttonRef } = useMenu();
  const [tab, setTab] = useState<"all" | "unread">("all");

  const all = shell?.notifications ?? [];
  const unread = all.filter((n) => !n.read);
  const shown = tab === "unread" ? unread : all;
  const canMark = shell?.canMarkRead ?? false;
  const badge = unread.length > 99 ? "99+" : String(unread.length);

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread.length ? t.notificationsUnread(unread.length) : t.notifications}
        style={{ ...buttonStyle, position: "relative" }}
      >
        <Icon d={ICONS.bell} size={19} />
        {unread.length > 0 && (
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              top: 5,
              right: 4,
              minWidth: 18,
              height: 18,
              padding: "0 5px",
              borderRadius: 99,
              background: "var(--crit)",
              color: "#fff",
              font: `700 10px/18px ${F.body}`,
              textAlign: "center",
              boxShadow: "0 0 0 2px var(--field)",
            }}
          >
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          className="menu"
          role="dialog"
          aria-label={t.notifications}
          style={{
            ...panel,
            width: "min(420px, calc(100vw - 32px))",
            display: "flex",
            flexDirection: "column",
            maxHeight: "min(600px, calc(100vh - 120px))",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 16px 10px" }}>
            <div style={{ flex: 1, font: `700 17px ${F.display}`, letterSpacing: "-.01em" }}>{t.notifications}</div>
            {canMark && unread.length > 0 && (
              <button
                type="button"
                onClick={() => void markRead(unread.map((n) => n.key))}
                style={{
                  border: 0,
                  background: "transparent",
                  color: "var(--green)",
                  font: `600 13px ${F.body}`,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 6px",
                  borderRadius: 8,
                }}
              >
                <Icon d={ICONS.checkAll} size={16} />
                {t.markAllRead}
              </button>
            )}
          </div>
          <div style={{ padding: "0 16px 10px" }}>
            <Segmented
              label={t.show}
              height={34}
              value={tab}
              onChange={(v) => setTab(v as "all" | "unread")}
              options={[
                { value: "all", label: t.allCount(all.length) },
                { value: "unread", label: t.unreadCount(unread.length) },
              ]}
            />
          </div>

          <div
            className="nt-list"
            style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "2px 8px 8px", borderTop: "1px solid var(--row-line)" }}
          >
            {!shell ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 8 }}>
                {[0, 1, 2].map((i) => (
                  <div key={i} style={{ height: 54, borderRadius: 14, background: "var(--chip)", opacity: 0.6 }} />
                ))}
              </div>
            ) : shown.length === 0 ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 8,
                  padding: "36px 16px",
                  textAlign: "center",
                }}
              >
                <span
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 14,
                    display: "grid",
                    placeItems: "center",
                    background: "var(--ok-bg)",
                    color: "var(--ok)",
                  }}
                >
                  <Icon d={ICONS.check} size={20} strokeWidth={2.4} />
                </span>
                <div style={{ fontWeight: 600 }}>{t.caughtUp}</div>
                <div style={{ fontSize: 13, color: "var(--muted)" }}>
                  {tab === "unread" && all.length ? t.nothingUnread : t.nothingNeeded}
                </div>
              </div>
            ) : (
              shown.map((n) => {
                const tone = TONE[n.tone];
                return (
                  <div key={n.key} className="nt" style={{ position: "relative", marginTop: 4 }}>
                    <Link
                      href={n.href}
                      className="mi"
                      onClick={() => {
                        if (canMark && !n.read) void markRead([n.key]);
                        setOpen(false);
                      }}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 12,
                        padding: "10px 40px 10px 10px",
                        borderRadius: 14,
                        textDecoration: "none",
                        color: "var(--text)",
                        background: n.read ? "transparent" : "var(--tint)",
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 34,
                          height: 34,
                          flex: "none",
                          borderRadius: 11,
                          display: "grid",
                          placeItems: "center",
                          background: tone.bg,
                          color: tone.fg,
                        }}
                      >
                        <Icon d={KIND_ICON[n.kind]} size={16} />
                      </span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: 13.5, fontWeight: n.read ? 500 : 700, lineHeight: 1.35 }}>
                          {n.title}
                        </span>
                        <span
                          style={{
                            display: "block",
                            fontSize: 12.5,
                            color: "var(--muted)",
                            marginTop: 2,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {n.body}
                        </span>
                        <span
                          style={{
                            display: "block",
                            font: `500 10.5px ${F.mono}`,
                            letterSpacing: ".06em",
                            color: "var(--faint)",
                            marginTop: 4,
                          }}
                        >
                          {t.kinds[n.kind].toUpperCase()} · {timeAgo(n.at, locale ?? "en").toUpperCase()}
                        </span>
                      </span>
                      {!n.read && <span className="sr-only">{t.unread}</span>}
                    </Link>
                    {canMark && (
                      <button
                        type="button"
                        className="nt-act"
                        onClick={() => void markRead([n.key], !n.read)}
                        aria-label={n.read ? t.markUnreadOf(n.title) : t.markReadOf(n.title)}
                        title={n.read ? t.markUnread : t.markRead}
                        style={{
                          position: "absolute",
                          top: 10,
                          right: 8,
                          width: 26,
                          height: 26,
                          borderRadius: 8,
                          border: 0,
                          background: "transparent",
                          cursor: "pointer",
                          display: "grid",
                          placeItems: "center",
                          color: "var(--muted)",
                        }}
                      >
                        {n.read ? (
                          <span style={{ width: 8, height: 8, borderRadius: "50%", border: "1.5px solid currentColor" }} />
                        ) : (
                          <span style={{ width: 9, height: 9, borderRadius: "50%", background: "var(--green)" }} />
                        )}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div
            style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px 12px", borderTop: "1px solid var(--row-line)" }}
          >
            <span style={{ flex: 1, fontSize: 12, color: "var(--muted)" }}>
              {shell && !canMark ? t.cantSaveRead : t.updatesEvery}
            </span>
            <Link
              href="/settings?tab=notifications"
              onClick={() => setOpen(false)}
              style={{
                font: `600 13px ${F.body}`,
                color: "var(--green)",
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Icon d={ICONS.settings} size={14} />
              {t.notificationSettings}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
