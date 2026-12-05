/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { F } from "@/lib/fonts";

type Props = {
  /** Icon path data, usually from ICONS. */
  icon: string;
  title: string;
  /** One short line on why it is empty or what to do next. */
  children?: ReactNode;
  /** A button or link, e.g. to clear a filter. */
  action?: ReactNode;
  /** Less padding, for small panels. */
  compact?: boolean;
};

/** What a list, table or panel shows when it has nothing in it. */
export function EmptyState({ icon, title, children, action, compact }: Props) {
  return (
    <div
      className="empty-in"
      role="status"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: 6,
        padding: compact ? "22px 16px" : "44px 20px",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: compact ? 40 : 48,
          height: compact ? 40 : 48,
          borderRadius: compact ? 12 : 15,
          display: "grid",
          placeItems: "center",
          marginBottom: 6,
          background: "var(--tint)",
          color: "var(--green)",
          boxShadow: "inset 0 0 0 1px var(--route)",
        }}
      >
        <Icon d={icon} size={compact ? 18 : 22} />
      </span>
      <div style={{ font: `600 ${compact ? 14 : 16}px ${F.display}`, letterSpacing: "-.01em", color: "var(--text)" }}>{title}</div>
      {children && <div style={{ maxWidth: 380, fontSize: 13, lineHeight: 1.5, color: "var(--muted)" }}>{children}</div>}
      {action && <div style={{ marginTop: 10 }}>{action}</div>}
    </div>
  );
}

/** EmptyState as the only row of a table body. */
export function EmptyRow({ colSpan, ...props }: Props & { colSpan: number }) {
  return (
    <tr style={{ borderTop: "1px solid var(--row-line)" }}>
      <td colSpan={colSpan} style={{ padding: 0 }}>
        <EmptyState {...props} />
      </td>
    </tr>
  );
}

/** Small secondary button for an empty state's action, such as "Show all". */
export function EmptyAction({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="btn2"
      onClick={onClick}
      style={{
        height: 34,
        padding: "0 14px",
        borderRadius: 11,
        border: "1px solid var(--line)",
        background: "var(--field)",
        color: "var(--text)",
        font: `500 13px ${F.body}`,
        cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}
