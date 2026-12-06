"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { may, type AreaKey, type Permissions } from "@/lib/access";
import { num } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useShellT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages";
import { Icon, ICONS } from "./Icon";
import { setNavOpen, useNavOpen } from "./navDrawer";

export type SidebarUser = { name: string; initials: string } & Permissions;
/** Live counts for the nav badges, keyed by link. A missing count hides the badge. */
export type SidebarCounts = Partial<Record<"/drivers" | "/applications" | "/documents", number>>;

type Item = {
  /** Also the key of its label in the nav texts. */
  href: keyof Messages<"nav">["links"];
  d: string;
  badgeKey?: keyof SidebarCounts;
  badgeBg?: string;
  badgeFg?: string;
  /** Shown to people who may at least view this area (lib/access.ts). */
  area?: AreaKey;
};

/**
 * Sections in order. A pinned section stays at the bottom while the others scroll.
 * `label` names the section in the nav texts and is the key folded sections are remembered by.
 */
const GROUPS: { label: keyof Messages<"nav">["groups"]; items: Item[]; pinned?: boolean }[] = [
  {
    label: "OVERVIEW",
    items: [{ href: "/dashboard", d: ICONS.dashboard }],
  },
  {
    label: "PEOPLE",
    items: [
      { href: "/drivers", d: ICONS.drivers, area: "drivers", badgeKey: "/drivers" },
      {
        href: "/applications",
        area: "applications",
        d: ICONS.applications,
        badgeKey: "/applications",
        badgeBg: "#D4F25A",
        badgeFg: "#1B2A06",
      },
      {
        href: "/documents",
        area: "documents",
        d: ICONS.documents,
        badgeKey: "/documents",
        badgeBg: "var(--crit-bg)",
        badgeFg: "var(--crit)",
      },
      { href: "/leave", d: ICONS.leave, area: "leave" },
    ],
  },
  {
    label: "OPERATIONS",
    items: [
      { href: "/planning", d: ICONS.planning, area: "planning" },
      { href: "/placements", d: ICONS.placements, area: "placements" },
      { href: "/partners", d: ICONS.partners, area: "partners" },
      { href: "/fleet", d: ICONS.fleet, area: "fleet" },
    ],
  },
  {
    label: "FINANCE",
    items: [
      { href: "/hours", d: ICONS.hours, area: "hours" },
      { href: "/partner-work", d: ICONS.route, area: "partner_work" },
      { href: "/invoicing", d: ICONS.invoicing, area: "invoicing" },
      { href: "/deductions", d: ICONS.deductions, area: "deductions" },
      { href: "/payroll", d: ICONS.payroll, area: "payroll" },
      { href: "/bank", d: ICONS.bank, area: "bank" },
    ],
  },
  {
    label: "SYSTEM",
    pinned: true,
    items: [
      { href: "/logs", d: ICONS.logs, area: "logs" },
      { href: "/settings", d: ICONS.settings },
    ],
  },
];

// ── Folded sections, remembered in this browser ─────────────────────────────

const FOLD_KEY = "tc-side-folded";
const FOLD_EVENT = "tc-side-folded-change";
const NONE: readonly string[] = [];
let foldCache: { raw: string | null; value: readonly string[] } = { raw: null, value: NONE };

function readFolded(): readonly string[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(FOLD_KEY);
  } catch {
    return foldCache.value;
  }
  if (raw === foldCache.raw) return foldCache.value;
  let value: readonly string[] = NONE;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) value = parsed.filter((x): x is string => typeof x === "string");
  } catch {
    // A broken value: start with every section open.
  }
  foldCache = { raw, value };
  return value;
}

function writeFolded(next: readonly string[]) {
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify(next));
  } catch {
    foldCache = { raw: null, value: next };
  }
  window.dispatchEvent(new Event(FOLD_EVENT));
}

function subscribeFolded(cb: () => void) {
  window.addEventListener(FOLD_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(FOLD_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

type SidebarProps = { user?: SidebarUser; counts?: SidebarCounts };

/** The sidebar for the current page. Must render inside <Suspense> (it reads the URL). */
export function Sidebar(props: SidebarProps) {
  return <SidebarView {...props} pathname={usePathname()} />;
}

/**
 * The sidebar itself. With pathname null (the placeholder while the sidebar
 * loads) no link is marked active, so it can be prerendered for every route.
 */
export function SidebarView({ user, counts = {}, pathname }: SidebarProps & { pathname: string | null }) {
  // Also the prerendered placeholder while the sidebar loads, hence useShellT.
  const { t, tx } = useShellT("nav");
  const navRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const folded = useSyncExternalStore(subscribeFolded, readFolded, () => NONE);
  const drawer = useNavOpen();

  // While the sidebar loads (no user yet) every page but the log is listed.
  const visible = (it: Item) => !it.area || (user ? may(user, it.area) : it.area !== "logs");
  const isOn = (it: Item) => pathname !== null && (pathname === it.href || pathname.startsWith(it.href + "/"));
  const shown = GROUPS.map((g) => ({ ...g, items: g.items.filter(visible) })).filter((g) => g.items.length > 0);
  const groups = shown.filter((g) => !g.pinned);
  const pinned = shown.filter((g) => g.pinned).flatMap((g) => g.items);
  const activeGroup = groups.find((g) => g.items.some(isOn))?.label;

  // Going to a page in a folded section opens that section.
  useEffect(() => {
    if (activeGroup && readFolded().includes(activeGroup)) writeFolded(readFolded().filter((l) => l !== activeGroup));
  }, [activeGroup]);

  // Phone menu: a new page closes it, and so does Escape.
  useEffect(() => setNavOpen(false), [pathname]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setNavOpen(false);
    window.addEventListener("keydown", onKey);
    navRef.current?.querySelector<HTMLElement>('a[aria-current="page"], a')?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  const toggle = (label: string) => {
    const now = readFolded();
    writeFolded(now.includes(label) ? now.filter((l) => l !== label) : [...now, label]);
  };

  // One indicator bar that slides to the active link, and follows it while sections fold.
  useLayoutEffect(() => {
    const nav = navRef.current;
    const list = listRef.current;
    const bar = barRef.current;
    if (!nav || !list || !bar) return;
    const place = (animate: boolean) => {
      const active = nav.querySelector<HTMLElement>('a[aria-current="page"]');
      if (!active || active.closest('[data-open="false"]')) {
        bar.style.opacity = "0";
        return;
      }
      // The bar scrolls with the links, so measure from the top of the scrolled content.
      const top = active.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop + 11;
      bar.style.transition = animate && placed.current ? "transform .5s var(--ease-spring), opacity .2s" : "opacity .2s";
      bar.style.transform = `translateY(${top}px)`;
      bar.style.opacity = "1";
      placed.current = true;
    };
    place(true);
    const ro = new ResizeObserver(() => place(false));
    ro.observe(list);
    return () => ro.disconnect();
  }, [pathname, folded]);

  /** One link. `mark`: draws its own indicator, for links outside the scrolling list. */
  const navLink = (it: Item, mark = false) => {
    const on = isOn(it);
    return (
      <Link
        key={it.href}
        href={it.href}
        className="nv"
        aria-current={on ? "page" : undefined}
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          gap: 12,
          height: 40,
          flex: "none",
          padding: "0 12px",
          borderRadius: 13,
          textDecoration: "none",
          fontSize: 14,
          fontWeight: on ? 700 : 500,
          color: on ? "var(--green)" : "var(--text2)",
        }}
      >
        {mark && on && (
          <span
            aria-hidden="true"
            style={{ position: "absolute", left: -2, top: 11, width: 4, height: 18, borderRadius: 4, background: "var(--bar)" }}
          />
        )}
        <Icon d={it.d} style={{ color: on ? "var(--green)" : "var(--muted)" }} />
        <span style={{ flex: 1 }}>{tx((m) => m.links[it.href])}</span>
        {it.badgeKey && counts[it.badgeKey] ? (
          <span
            style={{
              font: `600 11px ${F.body}`,
              padding: "2px 7px",
              borderRadius: 99,
              background: it.badgeBg ?? "var(--chip)",
              color: it.badgeFg ?? "var(--text)",
            }}
          >
            {num(counts[it.badgeKey]!)}
          </span>
        ) : null}
      </Link>
    );
  };

  return (
    <>
      {/* Phones only (globals.css): the dimmed page behind the open menu. */}
      <button type="button" className="side-scrim" data-open={drawer} tabIndex={-1} aria-hidden="true" onClick={() => setNavOpen(false)} />
      <aside
        className="side"
        data-open={drawer}
        style={{
          width: 248,
          height: "calc(100vh - 32px)",
          flex: "none",
          borderRadius: 28,
          padding: "22px 14px",
          display: "flex",
          flexDirection: "column",
          gap: 20,
          overflow: "hidden",
          background: "var(--side-bg)",
          backdropFilter: "blur(28px) saturate(1.6)",
          WebkitBackdropFilter: "blur(28px) saturate(1.6)",
          border: "1px solid var(--glass-line)",
          boxShadow: "var(--glass-sh)",
          color: "var(--text)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Link
            href="/dashboard"
            aria-label={t.homeLink}
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "0 8px",
              textDecoration: "none",
              color: "var(--text)",
            }}
          >
            <Image src="/brand/mark.png" alt="" width={34} height={34} style={{ height: 34, width: "auto" }} priority />
            {/* Two-line lockup: the wordmark, and what this is in the section-heading style below it. */}
            <span style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
              <span style={{ font: `700 14px ${F.display}`, letterSpacing: ".14em", lineHeight: 1 }}>
                TEAM <span style={{ color: "var(--green)" }}>CARGO</span>
              </span>
              <span
                style={{ font: `500 10px ${F.mono}`, letterSpacing: ".23em", lineHeight: 1, color: "var(--muted)", whiteSpace: "nowrap" }}
              >
                {tx((m) => m.managementPortal)}
              </span>
            </span>
          </Link>
          <button
            type="button"
            className="side-close"
            aria-label={t.closeNav}
            onClick={() => setNavOpen(false)}
            style={{
              width: 40,
              height: 40,
              flex: "none",
              borderRadius: 12,
              border: "1px solid var(--glass-line)",
              background: "var(--field)",
              color: "var(--text)",
              cursor: "pointer",
              placeItems: "center",
            }}
          >
            <Icon d={ICONS.close} />
          </button>
        </div>

        {/* Only the sections scroll: the logo stays on top and the pinned links at the bottom.
          The padding (cancelled by the margin) keeps the indicator bar and focus rings unclipped. */}
        <nav
          ref={navRef}
          aria-label={t.mainNav}
          className="side-scroll"
          style={{
            position: "relative",
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding: "2px 2px 2px 4px",
            margin: "-2px -2px -2px -4px",
          }}
        >
          <span
            ref={barRef}
            aria-hidden="true"
            style={{
              position: "absolute",
              left: 2,
              top: 0,
              width: 4,
              height: 18,
              borderRadius: 4,
              background: "var(--bar)",
              opacity: 0,
              transition: "transform .5s var(--ease-spring), opacity .2s",
            }}
          />
          <div ref={listRef} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {groups.map((g) => {
              const open = !folded.includes(g.label);
              const id = `side-${g.label.toLowerCase()}`;
              // While folded, the badges that ask for attention (not plain totals) show on its heading.
              const hidden = open ? [] : g.items.filter((it) => it.badgeKey && it.badgeBg && counts[it.badgeKey]);
              return (
                <div key={g.label} style={{ display: "flex", flexDirection: "column" }}>
                  <button
                    type="button"
                    className="side-head"
                    onClick={() => toggle(g.label)}
                    aria-expanded={open}
                    aria-controls={id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      height: 26,
                      margin: "0 4px 4px",
                      padding: "0 8px",
                      border: 0,
                      borderRadius: 8,
                      background: "transparent",
                      font: `500 10px ${F.mono}`,
                      letterSpacing: ".16em",
                      color: "var(--muted)",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <span style={{ flex: 1 }}>{tx((m) => m.groups[g.label])}</span>
                    {hidden.map((it) => (
                      <span
                        key={it.href}
                        title={t.links[it.href]}
                        style={{
                          font: `600 10px ${F.body}`,
                          letterSpacing: 0,
                          padding: "1px 6px",
                          borderRadius: 99,
                          background: it.badgeBg,
                          color: it.badgeFg,
                        }}
                      >
                        {num(counts[it.badgeKey!]!)}
                      </span>
                    ))}
                    <Icon
                      d={ICONS.chevronDown}
                      size={13}
                      strokeWidth={2.2}
                      style={{ transition: "transform .25s", transform: open ? "none" : "rotate(-90deg)" }}
                    />
                  </button>
                  <div id={id} className="side-fold" data-open={open}>
                    <div inert={!open} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      {g.items.map((it) => navLink(it))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </nav>

        {pinned.length > 0 && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 2,
              marginTop: -8,
              paddingTop: 10,
              borderTop: "1px solid var(--row-line)",
            }}
          >
            {pinned.map((it) => navLink(it, true))}
          </div>
        )}
      </aside>
    </>
  );
}
