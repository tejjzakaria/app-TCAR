/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { CSSProperties } from "react";
import { F } from "@/lib/fonts";

/** Shared looks of the driver app, from the design (frosted cards over the cubes). */
export const card: CSSProperties = { borderRadius: 26, padding: 18, display: "flex", flexDirection: "column", gap: 14 };
export const listCard: CSSProperties = { borderRadius: 24, padding: 6 };
export const kicker: CSSProperties = { font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--green)" };
export const smallKicker: CSSProperties = { font: `500 11px ${F.mono}`, letterSpacing: ".12em", color: "var(--muted)" };
export const pageTitle: CSSProperties = { margin: "4px 0 0", font: `700 28px ${F.display}`, letterSpacing: "-.03em" };
export const h2: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 700 };
export const muted: CSSProperties = { margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--muted)" };
export const tile: CSSProperties = { padding: "10px 12px", borderRadius: 14, background: "var(--field)", minWidth: 0 };
export const tileLabel: CSSProperties = { fontSize: 12, color: "var(--muted)" };
export const tileValue: CSSProperties = { font: `700 17px ${F.display}`, marginTop: 2, overflowWrap: "anywhere" };
export const badge: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  fontSize: 12,
  fontWeight: 700,
  padding: "4px 10px",
  borderRadius: 99,
  whiteSpace: "nowrap",
};
/** The rounded square with initials, deep green with lime letters. */
export const avatar = (size: number): CSSProperties => ({
  width: size,
  height: size,
  borderRadius: size * 0.32,
  flex: "none",
  display: "grid",
  placeItems: "center",
  background: "#063A1F",
  color: "#D4F25A",
  font: `700 ${Math.round(size * 0.31)}px ${F.display}`,
});
/** A row in a list card, with a hairline under it except the last. */
export const row = (last: boolean): CSSProperties => ({
  display: "flex",
  justifyContent: "space-between",
  gap: 12,
  padding: 12,
  fontSize: 14,
  borderBottom: last ? "none" : "1px solid var(--row-line)",
});

/** Form looks: a choice chip, a labelled field, and the round back button of the full-screen flows. */
export const chip = (on: boolean): CSSProperties => ({
  minHeight: 44,
  padding: "8px 16px",
  borderRadius: 14,
  border: `1px solid ${on ? "#063A1F" : "var(--line)"}`,
  background: on ? "#063A1F" : "var(--field)",
  color: on ? "#FFFFFF" : "var(--text)",
  fontSize: 15,
  fontWeight: 700,
});
export const fieldLabel: CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600, minWidth: 0 };
export const field: CSSProperties = {
  height: 48,
  padding: "0 12px",
  borderRadius: 14,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  fontSize: 16,
  width: "100%",
  minWidth: 0,
};
export const backBtn: CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 14,
  display: "grid",
  placeItems: "center",
  color: "var(--text)",
  border: "1px solid var(--glass-line)",
  padding: 0,
};
