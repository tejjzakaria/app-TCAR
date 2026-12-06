"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { ALL_DEPOTS } from "./plan";
import type { PlanningData } from "./types";
import { depotName } from "./warnings";

/**
 * Tabs above the board: one per depot, plus "All depots". Each shows how many
 * spots are still open this week, so a planner sees where work is left
 * without opening every depot. Arrow keys move between tabs.
 */
export function DepotSwitch({ data, value, onChange }: { data: PlanningData; value: string; onChange: (depot: string) => void }) {
  const t = useT("planning").depotSwitch;
  const listRef = useRef<HTMLDivElement>(null);

  // Keep the picked tab in view when the strip scrolls sideways (phones, many depots).
  useEffect(() => {
    const list = listRef.current;
    const tab = list?.querySelector<HTMLElement>("[aria-selected=true]");
    if (!list || !tab) return;
    const l = list.getBoundingClientRect();
    const r = tab.getBoundingClientRect();
    if (r.left < l.left) list.scrollLeft -= l.left - r.left + 8;
    else if (r.right > l.right) list.scrollLeft += r.right - l.right + 8;
  }, [value]);

  const planned = new Map<string, number>();
  for (const s of data.shifts) planned.set(`${s.depotId}|${s.day}`, (planned.get(`${s.depotId}|${s.day}`) ?? 0) + 1);
  const open = new Map<string, number>();
  for (const d of data.days)
    open.set(d.depotId, (open.get(d.depotId) ?? 0) + Math.max(0, d.needed - (planned.get(`${d.depotId}|${d.day}`) ?? 0)));
  const needs = new Map<string, number>();
  for (const d of data.days) needs.set(d.depotId, (needs.get(d.depotId) ?? 0) + d.needed);

  const tabs = [
    { id: ALL_DEPOTS, label: t.all, open: [...open.values()].reduce((a, b) => a + b, 0), needed: data.days.some((d) => d.needed > 0) },
    ...data.depots.map((d) => ({ id: d.id, label: depotName(d), open: open.get(d.id) ?? 0, needed: (needs.get(d.id) ?? 0) > 0 })),
  ];

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    const at = tabs.findIndex((x) => x.id === value);
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (at + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    onChange(tabs[next].id);
    listRef.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  };

  return (
    <div className="glass" style={{ borderRadius: 18, padding: 6, display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
      <span
        className="depot-tabs-label"
        style={{ padding: "0 8px 0 10px", fontSize: 12, fontWeight: 700, letterSpacing: ".06em", color: "var(--faint)", flex: "none" }}
      >
        {t.label.toUpperCase()}
      </span>
      <div
        ref={listRef}
        role="tablist"
        aria-label={t.label}
        onKeyDown={onKey}
        className="depot-tabs"
        style={{ display: "flex", gap: 4, overflowX: "auto", minWidth: 0, flex: 1, scrollbarWidth: "none" }}
      >
        {tabs.map((tab) => {
          const on = tab.id === value;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(tab.id)}
              style={{ ...tabStyle, ...(on ? tabOn : null) }}
            >
              <span style={{ whiteSpace: "nowrap" }}>{tab.label}</span>
              {tab.needed && (
                <span
                  style={{
                    ...badge,
                    background: on ? "rgba(255,255,255,.22)" : tab.open > 0 ? "var(--warn-bg)" : "var(--ok-bg)",
                    color: on ? "#FFFFFF" : tab.open > 0 ? "var(--warn)" : "var(--ok)",
                  }}
                >
                  {tab.open > 0 ? t.open(tab.open) : t.full}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const tabStyle: CSSProperties = {
  height: 40,
  padding: "0 12px 0 14px",
  borderRadius: 12,
  border: 0,
  background: "transparent",
  color: "var(--text2)",
  font: `600 14px ${F.body}`,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  flex: "none",
};

const tabOn: CSSProperties = {
  background: "var(--btn)",
  color: "#FFFFFF",
  boxShadow: "0 6px 16px -8px rgba(6,40,20,.45)",
};

const badge: CSSProperties = {
  height: 22,
  padding: "0 8px",
  borderRadius: 11,
  font: `700 11.5px ${F.body}`,
  display: "inline-grid",
  placeItems: "center",
  whiteSpace: "nowrap",
};
