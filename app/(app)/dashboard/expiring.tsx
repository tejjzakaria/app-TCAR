"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useState, useTransition, type CSSProperties } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { EmptyState } from "@/components/EmptyState";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { remindDocuments } from "./actions";

// ── Types ─────────────────────────────────────────────────────────────────

export type DocKind = "permit" | "licence" | "vog" | "id";
export type ExpiringDoc = {
  id: string;
  name: string;
  ini: string;
  doc: string;
  kind: DocKind;
  days: number;
  /** "10 Dec" */
  expires: string;
  /** "Thu" */
  weekday: string;
  /** A renewal reminder was already sent. */
  requested: boolean;
};
/** Every uploaded document expiring within the window, soonest first. */
export type ExpiringData = { docs: ExpiringDoc[] };

const SHOWN = 5; // documents listed
const WINDOW = 30; // days shown on the timeline
const CRITICAL = 14; // at or under this many days is critical

const DOC_ICON: Record<DocKind, string> = {
  permit: "M6 3h12v18H6zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM9 17h6",
  licence: "M5 17h14M6.5 17l1.5-5h8l1.5 5M7 17v2M17 17v2M9 12l1-3h4l1 3",
  vog: "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM9 12l2 2 4-4",
  id: "M3 5h18v14H3zM15 9h3M15 13h3M9.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM7 15c.5-1.5 1.5-2 2.5-2s2 .5 2.5 2",
};

const TICKS = [0, 7, 14, 21, 30];

const tone = (days: number) =>
  days <= CRITICAL
    ? {
        fg: "var(--crit)",
        bg: "var(--crit-bg)",
        line: "var(--crit-line)",
        icon: "!",
        critical: true,
      }
    : {
        fg: "var(--warn)",
        bg: "var(--warn-bg)",
        line: "var(--warn-line)",
        icon: "◷",
        critical: false,
      };

const pct = (days: number) => `${(Math.min(days, WINDOW) / WINDOW) * 100}%`;

// ── Component ─────────────────────────────────────────────────────────────

export function ExpiringDocuments({ docs }: ExpiringData) {
  const tr = useT("dashboard").expiring;
  const toneLabel = (critical: boolean) => (critical ? tr.toneCritical : tr.toneDueSoon);
  const shown = docs.slice(0, SHOWN);
  const total = docs.length;
  const [sent, setSent] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(docs.filter((d) => d.requested).map((d) => [d.id, true])),
  );
  const [focus, setFocus] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const critical = docs.filter((d) => d.days <= CRITICAL);
  const soon = docs.length - critical.length;
  const allCriticalSent = critical.length > 0 && critical.every((d) => sent[d.id]);

  /** Marks the documents as reminded straight away, then saves; rolls back if saving fails. */
  const remind = (ids: string[]) => {
    const todo = ids.filter((id) => !sent[id]);
    if (todo.length === 0) return;
    setError(null);
    setSent((s) => ({
      ...s,
      ...Object.fromEntries(todo.map((id) => [id, true])),
    }));
    startTransition(async () => {
      const res = await remindDocuments(todo);
      if (!res.ok) {
        setSent((s) => ({
          ...s,
          ...Object.fromEntries(todo.map((id) => [id, false])),
        }));
        setError(res.error);
      }
    });
  };

  const remindCritical = () => remind(critical.map((d) => d.id));

  return (
    <section
      className="glass"
      aria-labelledby="exp-title"
      style={{
        gridColumn: "span 5",
        borderRadius: 28,
        padding: "18px 16px 10px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <h2 id="exp-title" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
            {tr.title}
          </h2>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginTop: 6,
              fontSize: 12,
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                fontWeight: 600,
                color: "var(--crit)",
              }}
            >
              <span aria-hidden="true">!</span>
              {tr.critical(critical.length)}
            </span>
            <span aria-hidden="true" style={{ color: "var(--faint)" }}>
              ·
            </span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                fontWeight: 600,
                color: "var(--warn)",
              }}
            >
              <span aria-hidden="true">◷</span>
              {tr.dueSoon(soon)}
            </span>
            <span aria-hidden="true" style={{ color: "var(--faint)" }}>
              ·
            </span>
            <Link href="/documents">{tr.all(total)}</Link>
          </div>
        </div>
        <button
          type="button"
          onClick={remindCritical}
          disabled={allCriticalSent || critical.length === 0}
          style={{
            flex: "none",
            height: 34,
            padding: "0 12px",
            borderRadius: 11,
            border: allCriticalSent ? "1px solid var(--ok-line)" : 0,
            background: allCriticalSent ? "var(--ok-bg)" : "#D4F25A",
            color: allCriticalSent ? "var(--ok)" : "#1B2A06",
            font: `600 12px ${F.body}`,
            cursor: allCriticalSent || critical.length === 0 ? "default" : "pointer",
            opacity: critical.length === 0 ? 0.5 : 1,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            boxShadow: allCriticalSent ? "none" : "0 8px 18px -10px rgba(110,140,10,.7)",
          }}
        >
          {allCriticalSent ? (
            <span className="confirm-in" style={{ gap: 6, alignItems: "center" }}>
              <Icon d="M5 12.5l4.5 4.5L19 7.5" size={14} strokeWidth={2.4} />
              {tr.criticalReminded}
            </span>
          ) : (
            <>
              <Icon d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" size={14} strokeWidth={2} />
              {tr.remindCritical}
            </>
          )}
        </button>
      </div>

      {/* 30-day timeline */}
      <div
        role="group"
        aria-label={tr.timeline}
        style={{
          padding: "10px 14px 6px",
          borderRadius: 18,
          background: "var(--field)",
          border: "1px solid var(--glass-line)",
        }}
      >
        <div style={{ position: "relative", height: 30 }}>
          {/* Track with critical / due-soon zones */}
          <div
            className="grow-x"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 11,
              height: 8,
              borderRadius: 99,
              background: `linear-gradient(90deg, var(--crit-bg) 0 ${pct(CRITICAL)}, var(--warn-bg) ${pct(CRITICAL)} 100%)`,
              boxShadow: "inset 0 0 0 1px var(--line)",
            }}
          />
          {/* Today pulse */}
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              left: 0,
              top: 15,
              width: 0,
              height: 0,
            }}
          >
            <span className="exp-now" />
          </span>
          {/* Markers */}
          {shown.map((d, i) => {
            const t = tone(d.days);
            const on = focus === i;
            return (
              <span
                key={d.id}
                role="img"
                className="dot"
                onMouseEnter={() => setFocus(i)}
                onMouseLeave={() => setFocus(null)}
                aria-label={tr.markerLabel(d.name, d.doc, d.days)}
                title={tr.markerTitle(d.name, d.doc, d.days)}
                style={
                  {
                    position: "absolute",
                    left: pct(d.days),
                    top: 15,
                    width: 24,
                    height: 24,
                    boxSizing: "border-box",
                    borderRadius: "50%",
                    border: `2px solid ${t.fg}`,
                    background: on ? t.fg : "var(--sel)",
                    color: on ? "var(--sel)" : t.fg,
                    font: `700 8px ${F.display}`,
                    display: "grid",
                    placeItems: "center",
                    cursor: "default",
                    zIndex: on ? 2 : 1,
                    transition: "transform .25s var(--ease-spring), background-color .2s, color .2s, box-shadow .2s",
                    transform: `translate(-50%, -50%) scale(${on ? 1.25 : 1})`,
                    boxShadow: on ? `0 0 0 5px ${t.bg}` : "0 2px 6px -2px rgba(0,0,0,.25)",
                    "--i": i,
                  } as CSSProperties
                }
              >
                {d.ini}
              </span>
            );
          })}
        </div>
        <div aria-hidden="true" style={{ position: "relative", height: 14, marginTop: 4 }}>
          {TICKS.map((tk) => (
            <span
              key={tk}
              style={{
                position: "absolute",
                left: pct(tk),
                transform: tk === 0 ? "none" : tk === WINDOW ? "translateX(-100%)" : "translateX(-50%)",
                font: `500 10px ${F.mono}`,
                letterSpacing: ".08em",
                color: tk === CRITICAL ? "var(--crit)" : "var(--muted)",
              }}
            >
              {tk === 0 ? tr.today : tr.daysShort(tk)}
            </span>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: "8px 12px",
            borderRadius: 12,
            background: "var(--crit-bg)",
            color: "var(--crit)",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          {error}
        </div>
      )}

      {/* List */}
      {shown.length === 0 && (
        <EmptyState compact icon={ICONS.check} title={tr.emptyTitle}>
          {tr.emptyBody(WINDOW)}
        </EmptyState>
      )}
      <ul
        style={{
          listStyle: "none",
          margin: 0,
          padding: 0,
          display: "flex",
          flexDirection: "column",
          gap: 2,
        }}
      >
        {shown.map((d, i) => {
          const t = tone(d.days);
          const on = focus === i;
          return (
            <li
              key={d.id}
              className="row"
              onMouseEnter={() => setFocus(i)}
              onMouseLeave={() => setFocus(null)}
              style={{
                display: "grid",
                gridTemplateColumns: "38px minmax(0, 1fr) auto 78px",
                alignItems: "center",
                gap: 12,
                padding: "6px 8px 6px 6px",
                borderRadius: 16,
                background: on ? "var(--hover)" : undefined,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  display: "grid",
                  placeItems: "center",
                  background: t.bg,
                  color: t.fg,
                  border: `1px solid ${t.line}`,
                }}
              >
                <Icon d={DOC_ICON[d.kind]} size={18} />
              </span>

              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {d.name}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--muted)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {d.doc} · <span title={tr.expiresOn(d.weekday, d.expires)}>{d.expires}</span>
                </div>
                <div
                  aria-hidden="true"
                  style={{
                    height: 3,
                    borderRadius: 99,
                    background: "var(--track)",
                    marginTop: 6,
                    overflow: "hidden",
                  }}
                >
                  <div
                    className="grow-x"
                    style={
                      {
                        height: "100%",
                        width: pct(d.days),
                        borderRadius: 99,
                        background: t.fg,
                        "--r": i,
                      } as CSSProperties
                    }
                  />
                </div>
              </div>

              <span
                title={tr.daysLeft(toneLabel(t.critical), d.days)}
                style={{
                  display: "inline-flex",
                  alignItems: "baseline",
                  gap: 4,
                  padding: "4px 9px",
                  borderRadius: 99,
                  background: t.bg,
                  color: t.fg,
                  whiteSpace: "nowrap",
                }}
              >
                <span aria-hidden="true" style={{ fontSize: 11, fontWeight: 700 }}>
                  {t.icon}
                </span>
                <span style={{ font: `700 13px ${F.display}` }}>{d.days}</span>
                <span style={{ fontSize: 11, fontWeight: 600 }}>{tr.daysWord(d.days)}</span>
                <span className="sr-only-tc">, {toneLabel(t.critical)}</span>
              </span>

              <div style={{ justifySelf: "end" }}>
                {sent[d.id] ? (
                  <span
                    role="status"
                    className="confirm-in"
                    style={{
                      alignItems: "center",
                      gap: 5,
                      fontSize: 12,
                      fontWeight: 600,
                      color: "var(--ok)",
                    }}
                  >
                    <Icon d="M5 12.5l4.5 4.5L19 7.5" size={14} strokeWidth={2.4} />
                    {tr.sent}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => remind([d.id])}
                    aria-label={tr.remindAria(d.name, d.doc)}
                    style={{
                      height: 32,
                      padding: "0 12px",
                      borderRadius: 10,
                      border: "1px solid var(--line)",
                      background: "var(--field)",
                      font: `600 12px ${F.body}`,
                      color: "var(--text)",
                      cursor: "pointer",
                    }}
                  >
                    {tr.remind}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
