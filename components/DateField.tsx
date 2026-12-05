"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { floatingHost, liftAboveDialog, placeBelow, popoverReset, type FloatPos } from "@/components/floating";
import { Icon, ICONS } from "@/components/Icon";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";

/** Calendar columns, Monday first (as Date#getUTCDay numbers). */
const DOW = [1, 2, 3, 4, 5, 6, 0];

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const todayIso = () => {
  const t = new Date();
  return iso(t.getFullYear(), t.getMonth(), t.getDate());
};

/** "2026-03-14" → "14-03-2026". */
const toText = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)}` : "");

/** "14-03-2026", "14032026" or "14.3.2026" → "2026-03-14", or null when it is not a real date. */
function parseText(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})[-./ ]?(\d{1,2})[-./ ]?(\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [+m[1], +m[2] - 1, +m[3]];
  if (y < 1900 || y > 2100 || mo < 0 || mo > 11 || d < 1 || d > daysIn(y, mo)) return null;
  return iso(y, mo, d);
}

/** Puts in the dashes while typing digits: "1403" → "14-03". */
function mask(raw: string): string {
  if (/[^\d]/.test(raw.replace(/-/g, ""))) return raw.slice(0, 10);
  const d = raw.replace(/\D/g, "").slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("-");
}

type Props = {
  /** "YYYY-MM-DD", or "" for no date. */
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  /** Earliest and latest dates that can be picked, "YYYY-MM-DD". */
  min?: string;
  max?: string;
  disabled?: boolean;
  /** Opens the calendar on the year list: quicker for dates of birth. */
  pickYearFirst?: boolean;
  height?: number;
  /** Opens the calendar and focuses the field as soon as it appears (editing a table cell). */
  autoOpen?: boolean;
};

/**
 * A date field in the app's own style: type DD-MM-YYYY (DD-MM-JJJJ in Dutch), or pick from a
 * calendar. The title of the calendar switches to months and years, so a date
 * of birth is a few clicks away.
 */
export function DateField({ value, onChange, ariaLabel, min, max, disabled, pickYearFirst, height = 42, autoOpen }: Props) {
  const t = useT("ui").date;
  const [text, setText] = useState(toText(value));
  const [shownValue, setShownValue] = useState(value);
  const [bad, setBad] = useState(false);
  // Follow changes made outside the field (a document filled it in).
  if (value !== shownValue) {
    setShownValue(value);
    setText(toText(value));
    setBad(false);
  }

  const [open, setOpen] = useState(!!autoOpen);
  const [pos, setPos] = useState<FloatPos | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (autoOpen) wrapRef.current?.querySelector("input")?.select();
    // Only when it first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const popRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  const commit = (t: string) => {
    if (t.trim() === "") {
      setBad(false);
      if (value !== "") onChange("");
      return;
    }
    const v = parseText(t);
    const out = v && ((min && v < min) || (max && v > max));
    if (!v || out) {
      setBad(true);
      return;
    }
    setBad(false);
    setText(toText(v));
    if (v !== value) onChange(v);
  };

  const place = useCallback(() => {
    const w = wrapRef.current;
    if (!w) return;
    setHost(floatingHost(w));
    setPos(placeBelow(w, { minWidth: 300, maxH: 380, wanted: 340 }));
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!wrapRef.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  const pick = (v: string) => {
    setText(toText(v));
    setBad(false);
    if (v !== value) onChange(v);
    setOpen(false);
    btnRef.current?.focus();
  };

  return (
    <div ref={wrapRef} style={{ position: "relative", width: "100%" }}>
      <input
        className="fld"
        inputMode="numeric"
        autoComplete="off"
        placeholder={t.placeholder}
        aria-label={ariaLabel}
        aria-invalid={bad || undefined}
        aria-describedby={bad ? `${id}-bad` : undefined}
        disabled={disabled}
        value={text}
        onChange={(e) => {
          const t = mask(e.target.value);
          setText(t);
          if (bad) setBad(false);
          if (t.length === 10 || t === "") commit(t);
        }}
        onBlur={() => commit(text)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(text);
          if (e.key === "ArrowDown" && e.altKey) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        style={{
          height,
          paddingRight: 44,
          fontVariantNumeric: "tabular-nums",
          borderColor: bad ? "var(--crit)" : undefined,
        }}
      />
      <button
        ref={btnRef}
        type="button"
        aria-label={open ? t.closeCalendar : t.openCalendar}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="cal-btn"
        style={{
          position: "absolute",
          right: 5,
          top: (height - 32) / 2,
          width: 32,
          height: 32,
          borderRadius: 9,
          border: 0,
          display: "grid",
          placeItems: "center",
          background: open ? "var(--tint)" : "transparent",
          color: open ? "var(--green)" : "var(--muted)",
          cursor: disabled ? "default" : "pointer",
        }}
      >
        <Icon d={ICONS.calendar} size={16} />
      </button>
      {bad && (
        <span id={`${id}-bad`} role="alert" style={{ display: "block", marginTop: 4, fontSize: 12, color: "var(--crit)" }}>
          {parseText(text) ? t.outOfRange : t.badFormat}
        </span>
      )}

      {open &&
        pos &&
        host &&
        createPortal(
          <div
            ref={(el) => {
              popRef.current = el;
              liftAboveDialog(el);
            }}
            popover={host === document.body ? undefined : "manual"}
            role="dialog"
            aria-label={t.choose}
            className="menu"
            style={{
              ...popoverReset,
              position: "fixed",
              left: pos.left,
              top: pos.top ?? "auto",
              bottom: pos.bottom ?? "auto",
              transformOrigin: pos.up ? "bottom left" : "top left",
              width: 300,
              zIndex: 1000,
              padding: 12,
              borderRadius: 16,
              background: "var(--menu)",
              border: "1px solid var(--glass-line)",
              boxShadow: "0 24px 50px -20px rgba(6,40,20,.45)",
              backdropFilter: "blur(18px)",
              WebkitBackdropFilter: "blur(18px)",
              font: `400 14px ${F.body}`,
              color: "var(--text)",
              overflow: "visible",
            }}
          >
            <Calendar
              value={value}
              min={min}
              max={max}
              startView={pickYearFirst && !value ? "years" : "days"}
              // A date of birth: start around 30 years back instead of this year.
              initial={pickYearFirst && !value ? `${new Date().getFullYear() - 30}-01-01` : undefined}
              onPick={pick}
              onClose={() => {
                setOpen(false);
                btnRef.current?.focus();
              }}
            />
          </div>,
          host,
        )}
    </div>
  );
}

type View = "days" | "months" | "years";

function Calendar({
  value,
  min,
  max,
  startView,
  initial,
  onPick,
  onClose,
}: {
  value: string;
  initial?: string;
  min?: string;
  max?: string;
  startView: View;
  onPick: (v: string) => void;
  onClose: () => void;
}) {
  const t = useT("ui").date;
  const tc = useT("common");
  const f = useFormat();
  const start = value || initial || (max && max < todayIso() ? max : todayIso());
  const [view, setView] = useState<View>(startView);
  const [year, setYear] = useState(+start.slice(0, 4));
  const [month, setMonth] = useState(+start.slice(5, 7) - 1);
  const [focus, setFocus] = useState(start);
  const gridRef = useRef<HTMLDivElement>(null);
  const today = todayIso();

  const outside = (v: string) => (min && v < min) || (max && v > max);

  // Move keyboard focus to the focused day when it changes.
  useEffect(() => {
    if (view !== "days") return;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${focus}"]`)?.focus();
  }, [focus, view]);

  useEffect(() => {
    if (view === "days") return;
    gridRef.current?.querySelector<HTMLButtonElement>("[data-on]")?.focus();
  }, [view]);

  const goMonth = (delta: number) => {
    const m = month + delta;
    const y = year + Math.floor(m / 12);
    const mm = ((m % 12) + 12) % 12;
    setYear(y);
    setMonth(mm);
    setFocus(iso(y, mm, Math.min(+focus.slice(8, 10), daysIn(y, mm))));
  };

  const onDayKey = (e: KeyboardEvent) => {
    const d = new Date(`${focus}T00:00:00Z`);
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in step) {
      e.preventDefault();
      d.setUTCDate(d.getUTCDate() + step[e.key]);
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      d.setUTCMonth(d.getUTCMonth() + (e.key === "PageUp" ? -1 : 1) * (e.shiftKey ? 12 : 1));
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    } else return;
    const next = d.toISOString().slice(0, 10);
    setFocus(next);
    setYear(+next.slice(0, 4));
    setMonth(+next.slice(5, 7) - 1);
  };

  const navBtn = (label: string, icon: string, onClick: () => void) => (
    <button type="button" aria-label={label} onClick={onClick} className="cal-nav" style={navStyle}>
      <Icon d={icon} size={16} strokeWidth={2.2} />
    </button>
  );

  const decadeStart = Math.floor(year / 12) * 12;

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 8 }}>
        {navBtn(view === "days" ? t.prevMonth : view === "months" ? t.prevYear : t.earlierYears, ICONS.chevronLeft, () =>
          view === "days" ? goMonth(-1) : setYear((y) => y - (view === "months" ? 1 : 12)),
        )}
        <button
          type="button"
          onClick={() => setView(view === "days" ? "months" : view === "months" ? "years" : "days")}
          aria-live="polite"
          className="cal-title"
          style={{
            flex: 1,
            height: 32,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            border: 0,
            borderRadius: 9,
            background: "transparent",
            color: "var(--text)",
            font: `700 14px ${F.display}`,
            cursor: "pointer",
          }}
        >
          {view === "days" ? f.month(`${year}-${pad(month + 1)}`) : view === "months" ? year : `${decadeStart} – ${decadeStart + 11}`}
          <Icon d={ICONS.chevronDown} size={13} strokeWidth={2.4} style={{ color: "var(--muted)" }} />
        </button>
        {navBtn(view === "days" ? t.nextMonth : view === "months" ? t.nextYear : t.laterYears, ICONS.chevronRight, () =>
          view === "days" ? goMonth(1) : setYear((y) => y + (view === "months" ? 1 : 12)),
        )}
      </div>

      {/* Same height in every view, so the title stays put when the calendar opens upwards. */}
      <div ref={gridRef} style={{ minHeight: 240 }}>
        {view === "days" && (
          <div role="grid" aria-label={f.month(`${year}-${pad(month + 1)}`)} onKeyDown={onDayKey}>
            <div role="row" style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", marginBottom: 2 }}>
              {DOW.map((d) => (
                <span
                  key={d}
                  role="columnheader"
                  style={{ textAlign: "center", font: `500 10px ${F.mono}`, letterSpacing: ".08em", color: "var(--faint)", padding: 4 }}
                >
                  {f.dayShort(d)}
                </span>
              ))}
            </div>
            {weeks(year, month).map((week, wi) => (
              <div key={wi} role="row" style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }}>
                {week.map((day) => {
                  const inMonth = +day.slice(5, 7) - 1 === month;
                  const sel = day === value;
                  const off = !!outside(day);
                  return (
                    <span key={day} role="gridcell" aria-selected={sel}>
                      <button
                        type="button"
                        data-day={day}
                        data-on={sel || undefined}
                        tabIndex={day === focus ? 0 : -1}
                        disabled={off}
                        aria-label={f.longDate(day)}
                        aria-current={day === today ? "date" : undefined}
                        onClick={() => onPick(day)}
                        className="cal-day"
                        style={{
                          width: "100%",
                          height: 34,
                          borderRadius: 9,
                          border: day === today && !sel ? "1px solid var(--green)" : "1px solid transparent",
                          background: sel ? "var(--btn)" : "transparent",
                          color: sel ? "#fff" : off ? "var(--faint)" : inMonth ? "var(--text)" : "var(--faint)",
                          opacity: off ? 0.4 : 1,
                          font: `${sel ? 700 : 500} 13px ${F.body}`,
                          fontVariantNumeric: "tabular-nums",
                          cursor: off ? "default" : "pointer",
                        }}
                      >
                        {+day.slice(8, 10)}
                      </button>
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        {view === "months" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            {Array.from({ length: 12 }, (_, i) => {
              const on = i === month;
              return (
                <button
                  key={i}
                  type="button"
                  data-on={on || undefined}
                  onClick={() => {
                    setMonth(i);
                    setFocus(iso(year, i, Math.min(+focus.slice(8, 10), daysIn(year, i))));
                    setView("days");
                  }}
                  className="cal-day"
                  style={cellStyle(on)}
                >
                  {f.monthShort(i)}
                </button>
              );
            })}
          </div>
        )}

        {view === "years" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            {Array.from({ length: 12 }, (_, i) => decadeStart + i).map((y) => {
              const on = y === year;
              const off = (min && `${y}-12-31` < min) || (max && `${y}-01-01` > max);
              return (
                <button
                  key={y}
                  type="button"
                  data-on={on || undefined}
                  disabled={!!off}
                  onClick={() => {
                    setYear(y);
                    setView("months");
                  }}
                  className="cal-day"
                  style={{ ...cellStyle(on), opacity: off ? 0.4 : 1 }}
                >
                  {y}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div
        style={{ display: "flex", justifyContent: "space-between", marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--row-line)" }}
      >
        <button type="button" onClick={() => !outside(today) && onPick(today)} disabled={!!outside(today)} style={linkBtn}>
          {tc.today}
        </button>
        <button type="button" onClick={onClose} style={{ ...linkBtn, color: "var(--muted)" }}>
          {tc.close}
        </button>
      </div>
    </div>
  );
}

/** The calendar's six weeks for a month, Monday first, as "YYYY-MM-DD". */
function weeks(year: number, month: number): string[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const out: string[][] = [];
  for (let w = 0; w < 6; w++) {
    const row: string[] = [];
    for (let d = 0; d < 7; d++) row.push(new Date(Date.UTC(year, month, 1 - lead + w * 7 + d)).toISOString().slice(0, 10));
    out.push(row);
  }
  return out;
}

const navStyle = {
  width: 32,
  height: 32,
  borderRadius: 9,
  border: 0,
  display: "grid",
  placeItems: "center",
  background: "var(--chip)",
  color: "var(--text2)",
  cursor: "pointer",
} as const;

const cellStyle = (on: boolean) =>
  ({
    height: 40,
    borderRadius: 10,
    border: "1px solid transparent",
    background: on ? "var(--btn)" : "var(--chip)",
    color: on ? "#fff" : "var(--text)",
    font: `${on ? 700 : 500} 13px ${F.body}`,
    cursor: "pointer",
  }) as const;

const linkBtn = {
  height: 30,
  padding: "0 10px",
  borderRadius: 8,
  border: 0,
  background: "transparent",
  color: "var(--green)",
  font: `600 13px ${F.body}`,
  cursor: "pointer",
} as const;
