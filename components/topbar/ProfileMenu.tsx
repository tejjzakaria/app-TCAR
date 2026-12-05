"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { Segmented } from "@/components/Choice";
import { Icon, ICONS } from "@/components/Icon";
import { useSignOut } from "@/components/SignOutButton";
import { AREAS, may, type Permissions } from "@/lib/access";
import { F } from "@/lib/fonts";
import { useShell } from "@/lib/shell-store";
import { useTheme, type ThemePref } from "@/lib/theme";
import { panel, useMenu } from "./menu";

/** "Drivers, Documents, Fleet +4": the areas this person can open. */
function areaLine(p: Permissions): string {
  if (p.fullAccess) return "Everything, including the team";
  const names = AREAS.filter((a) => may(p, a.key)).map((a) => a.label);
  if (!names.length) return "No areas yet";
  return names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3}` : "");
}

/** The avatar in the top bar: who is signed in, settings, theme and sign out. */
export function ProfileMenu() {
  const shell = useShell();
  const user = shell?.user;
  const { open, setOpen, wrapRef, buttonRef } = useMenu();
  const { pref, setTheme } = useTheme();
  const { signOut, busy } = useSignOut();

  const links: { href: string; label: string; d: string; logs?: boolean }[] = [
    { href: "/settings", label: "Settings", d: ICONS.settings },
    { href: "/settings?tab=notifications", label: "Notification settings", d: ICONS.bell },
    { href: "/logs", label: "Activity log", d: ICONS.logs, logs: true },
  ];

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={user ? `Account: ${user.name}` : "Account"}
        className="pf-btn"
        style={{
          height: 44,
          padding: "0 8px 0 4px",
          borderRadius: 14,
          border: "1px solid var(--glass-line)",
          background: "var(--field)",
          color: "var(--text)",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        <Avatar initials={user?.initials} size={34} />
        <Icon
          d={ICONS.chevronDown}
          size={15}
          strokeWidth={2.2}
          style={{ color: "var(--muted)", transition: "transform .2s", transform: open ? "rotate(180deg)" : "none" }}
        />
      </button>

      {open && (
        <div className="menu" role="menu" aria-label="Account" style={{ ...panel, width: 300, padding: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 10px 14px" }}>
            <Avatar initials={user?.initials} size={44} />
            <div style={{ flex: 1, minWidth: 0 }}>
              {user ? (
                <>
                  <div style={{ fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {user.name}
                  </div>
                  <div
                    style={{ fontSize: 12.5, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                  >
                    {user.email}
                  </div>
                </>
              ) : (
                <>
                  <div style={{ width: "70%", height: 12, borderRadius: 6, background: "var(--chip)", marginBottom: 6 }} />
                  <div style={{ width: "90%", height: 10, borderRadius: 6, background: "var(--chip)" }} />
                </>
              )}
            </div>
          </div>
          {user && (
            <div
              style={{
                margin: "0 10px 10px",
                padding: "8px 10px",
                borderRadius: 12,
                background: "var(--chip)",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span style={{ font: `700 11px ${F.body}`, padding: "2px 8px", borderRadius: 99, background: "#063A1F", color: "#D4F25A" }}>
                {user.fullAccess ? "Full access" : "Custom access"}
              </span>
              <span style={{ fontSize: 12, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {areaLine(user)}
              </span>
            </div>
          )}

          <div style={{ borderTop: "1px solid var(--row-line)", padding: "6px 0" }}>
            {links
              .filter((l) => !l.logs || may(user, "logs"))
              .map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  role="menuitem"
                  className="mi"
                  onClick={() => setOpen(false)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    height: 40,
                    padding: "0 10px",
                    borderRadius: 12,
                    textDecoration: "none",
                    color: "var(--text)",
                    fontSize: 14,
                  }}
                >
                  <Icon d={l.d} size={16} style={{ color: "var(--muted)" }} />
                  {l.label}
                </Link>
              ))}
          </div>

          <div style={{ borderTop: "1px solid var(--row-line)", padding: "10px 10px 12px" }}>
            <div style={{ font: `500 10px ${F.mono}`, letterSpacing: ".16em", color: "var(--muted)", marginBottom: 8 }}>THEME</div>
            <Segmented
              label="Theme"
              height={34}
              value={pref}
              onChange={(v) => setTheme(v as ThemePref)}
              options={[
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
                { value: "system", label: "System" },
              ]}
            />
          </div>

          <div style={{ borderTop: "1px solid var(--row-line)", paddingTop: 6 }}>
            <button
              type="button"
              role="menuitem"
              className="mi"
              onClick={() => void signOut()}
              disabled={busy}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                gap: 12,
                height: 40,
                padding: "0 10px",
                borderRadius: 12,
                border: 0,
                background: "transparent",
                color: "var(--crit)",
                font: `600 14px ${F.body}`,
                cursor: busy ? "wait" : "pointer",
                opacity: busy ? 0.6 : 1,
              }}
            >
              <Icon d={ICONS.signOut} size={16} />
              {busy ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Avatar({ initials, size }: { initials?: string; size: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        flex: "none",
        borderRadius: size * 0.32,
        display: "grid",
        placeItems: "center",
        background: initials ? "#063A1F" : "var(--chip)",
        color: "#D4F25A",
        font: `700 ${Math.round(size * 0.34)}px ${F.display}`,
      }}
    >
      {initials ?? ""}
    </span>
  );
}
