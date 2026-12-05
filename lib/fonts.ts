/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Font stacks backed by the next/font CSS variables set in app/layout.tsx.
// Use inside inline styles, e.g. `font: \`700 26px ${F.display}\``.
export const F = {
  display: "var(--font-display), sans-serif",
  body: "var(--font-body), system-ui, sans-serif",
  mono: "var(--font-mono), monospace",
} as const;
