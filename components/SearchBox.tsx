"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { CSSProperties } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { useT } from "@/lib/i18n/client";

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** What can be searched, e.g. "Name, phone, route…". */
  placeholder: string;
  /** Accessible name, e.g. "Search drivers". */
  label: string;
  height?: number;
  width?: number | string;
  style?: CSSProperties;
};

/**
 * The search field above a table. Filters as you type; Escape or the × clears it.
 */
export function SearchBox({ value, onChange, placeholder, label, height = 44, width = 240, style }: Props) {
  const t = useT("ui");
  const iconTop = (height - 16) / 2;
  return (
    <div role="search" className="search" style={{ position: "relative", width, flex: "none", ...style }}>
      <Icon
        d={ICONS.search}
        size={16}
        style={{ position: "absolute", left: 12, top: iconTop, color: "var(--muted)", pointerEvents: "none" }}
      />
      <input
        type="text"
        inputMode="search"
        className="fld"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.preventDefault();
            onChange("");
          }
        }}
        style={{ height, width: "100%", paddingLeft: 36, paddingRight: value ? 34 : 12 }}
      />
      {value && (
        <button
          type="button"
          aria-label={t.clearSearch}
          onClick={() => onChange("")}
          style={{
            position: "absolute",
            right: 6,
            top: (height - 24) / 2,
            width: 24,
            height: 24,
            border: 0,
            borderRadius: 6,
            background: "var(--chip)",
            color: "var(--text2)",
            cursor: "pointer",
            fontSize: 14,
            lineHeight: "24px",
            padding: 0,
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}
