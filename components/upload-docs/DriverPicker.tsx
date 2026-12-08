"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useId, useState, type KeyboardEvent } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { initials } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { matches } from "@/lib/search";
import type { Candidate } from "@/lib/upload-documents";

type DriverOption = { id: string; name: string; employment: string };

/**
 * Who a document belongs to: the matched driver with why, or a search over
 * all drivers (suggested matches first). Results show inline under the field.
 */
export function DriverPicker({
  drivers,
  candidates,
  value,
  confidence,
  onChange,
  onAddNew,
  disabled,
  noMatchText,
}: {
  drivers: DriverOption[];
  candidates: Candidate[];
  value: string | null;
  confidence: "high" | "medium" | "none";
  onChange: (id: string) => void;
  onAddNew?: () => void;
  disabled?: boolean;
  /** Shown when nothing matched; defaults to "no driver matches the name on the document". */
  noMatchText?: string;
}) {
  const [searching, setSearching] = useState(!value);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const id = useId();
  const t = useT("upload").picker;
  const tc = useT("common");

  const chosen = drivers.find((d) => d.id === value);
  const cand = candidates.find((c) => c.id === value);

  const results: { id: string; name: string; note: string }[] = q.trim()
    ? drivers
        .filter((d) => matches(q, d.name))
        .slice(0, 6)
        .map((d) => ({ id: d.id, name: d.name, note: d.employment }))
    : candidates.map((c) => ({ id: c.id, name: c.name, note: c.reasons.join(", ") }));

  const pick = (pid: string) => {
    onChange(pid);
    setSearching(false);
    setQ("");
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter" && results[active]) {
      e.preventDefault();
      pick(results[active].id);
    } else if (e.key === "Escape" && value) {
      e.preventDefault();
      e.stopPropagation();
      setSearching(false);
      setQ("");
    }
  };

  if (chosen && !searching) {
    const tone = confidence === "high" && cand ? "ok" : confidence === "medium" && cand ? "warn" : null;
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "8px 10px",
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "var(--field)",
        }}
      >
        <span
          style={{
            width: 32,
            height: 32,
            borderRadius: 10,
            flex: "none",
            display: "grid",
            placeItems: "center",
            background: "var(--chip)",
            font: `700 12px ${F.body}`,
          }}
        >
          {initials(chosen.name)}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{chosen.name}</span>
            {tone && (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: "1px 7px",
                  borderRadius: 99,
                  background: `var(--${tone}-bg)`,
                  color: `var(--${tone})`,
                  flex: "none",
                }}
              >
                {tone === "ok" ? t.matched : t.check}
              </span>
            )}
          </span>
          <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{cand ? cand.reasons.join(", ") : t.byHand}</span>
        </span>
        <button type="button" onClick={() => setSearching(true)} disabled={disabled} style={linkBtn}>
          {t.change}
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ position: "relative" }}>
        <Icon d={ICONS.search} size={15} style={{ position: "absolute", left: 12, top: 13, color: "var(--muted)" }} />
        <input
          className="fld"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={results[active] ? `${id}-${active}` : undefined}
          aria-label={t.search}
          placeholder={t.searchPlaceholder}
          autoFocus={!!value}
          value={q}
          disabled={disabled}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKey}
          style={{ height: 42, paddingLeft: 34 }}
        />
      </div>
      {!q.trim() && candidates.length > 0 && (
        <span style={{ font: `500 10px ${F.mono}`, letterSpacing: ".12em", color: "var(--faint)", marginTop: 2 }}>{t.possible}</span>
      )}
      <div id={`${id}-list`} role="listbox" aria-label={t.drivers} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {results.map((r, i) => (
          <div
            key={r.id}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === active}
            onPointerMove={() => setActive(i)}
            onClick={() => pick(r.id)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "7px 10px",
              borderRadius: 10,
              cursor: "pointer",
              background: i === active ? "var(--chip)" : "transparent",
            }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontWeight: 600, fontSize: 13 }}>{r.name}</span>
              <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{r.note}</span>
            </span>
          </div>
        ))}
        {q.trim() && results.length === 0 && (
          <span style={{ fontSize: 13, color: "var(--muted)", padding: "6px 10px" }}>{t.noneByName}</span>
        )}
        {!q.trim() && candidates.length === 0 && (
          <span style={{ fontSize: 13, color: "var(--muted)", padding: "2px 2px" }}>{noMatchText ?? t.noMatch}</span>
        )}
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        {onAddNew && (
          <button type="button" onClick={onAddNew} disabled={disabled} style={linkBtn}>
            <Icon d={ICONS.plus} size={14} strokeWidth={2.4} />
            {t.addNew}
          </button>
        )}
        {value && (
          <button type="button" onClick={() => setSearching(false)} style={{ ...linkBtn, color: "var(--muted)" }}>
            {tc.cancel}
          </button>
        )}
      </div>
    </div>
  );
}

const linkBtn = {
  height: 30,
  padding: "0 8px",
  borderRadius: 8,
  border: 0,
  background: "transparent",
  color: "var(--green)",
  font: `600 13px ${F.body}`,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  flex: "none",
} as const;
