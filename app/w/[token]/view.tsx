"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, type CSSProperties, type KeyboardEvent } from "react";
import { addDays, capFirst, todayIso } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useLocale, useSetLocale, useT } from "@/lib/i18n/client";
import { LOCALES } from "@/lib/i18n/locale";
import { saveAvailability } from "./actions";
import type { LinkData, LinkShift } from "./data";

const CUBE = (
  <svg viewBox="0 0 28 28" aria-hidden="true" style={{ width: 30, height: 30, flex: "none" }}>
    <path d="M14 2L26 9L14 16L2 9Z" fill="#37B34A" />
    <path d="M2 9L14 16V27L2 20Z" fill="#006838" />
    <path d="M26 9L14 16V27L26 20Z" fill="#009345" />
  </svg>
);

/** Time in the Netherlands, "14:02". */
const nlTime = (ts: string) =>
  new Date(ts).toLocaleTimeString("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" });

/**
 * The driver's week on their phone: their schedule once it is published, and
 * yes/no per day for the days still to come, with an optional note.
 */
export function LinkView({ token, data, weekLabel }: { token: string; data: LinkData | null; weekLabel: string }) {
  const t = useT("availability");
  return (
    <main style={{ minHeight: "100dvh", display: "flex", justifyContent: "center", padding: "20px 14px 48px" }}>
      <div style={{ width: "100%", maxWidth: 480, display: "flex", flexDirection: "column", gap: 16 }}>
        <header style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {CUBE}
          <span style={{ font: `700 15px ${F.display}`, letterSpacing: ".04em", flex: 1 }}>
            TEAM <span style={{ color: "var(--ok)" }}>CARGO</span>
          </span>
          <LanguageSwitch />
        </header>
        {data ? (
          <Week token={token} data={data} weekLabel={weekLabel} />
        ) : (
          <section style={card} aria-labelledby="gone">
            <h1 id="gone" style={{ margin: 0, font: `700 20px ${F.display}` }}>
              {t.goneTitle}
            </h1>
            <p style={{ margin: 0, color: "var(--text2)", lineHeight: 1.5 }}>{t.goneBody}</p>
          </section>
        )}
      </div>
    </main>
  );
}

function Week({ token, data, weekLabel }: { token: string; data: LinkData; weekLabel: string }) {
  const t = useT("availability");
  const f = useFormat();
  const days = Array.from({ length: 7 }, (_, i) => addDays(data.weekStart, i));
  const weekOver = data.today > days[6];
  const [answers, setAnswers] = useState<Record<string, boolean>>(data.days);
  const [note, setNote] = useState(data.note ?? "");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "dirty">("idle");
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [answeredAt, setAnsweredAt] = useState(data.answeredAt);
  const locked = weekOver || gone;

  const pick = (day: string, v: boolean) => {
    setAnswers((cur) => ({ ...cur, [day]: v }));
    setState("dirty");
    setError(null);
  };

  const send = async () => {
    const open = Object.fromEntries(Object.entries(answers).filter(([day]) => day >= data.today));
    if (Object.keys(open).length === 0) return setError(t.pickOne);
    setState("sending");
    setError(null);
    try {
      const res = await saveAvailability(token, open, note);
      if (res.ok) {
        setAnsweredAt(res.answeredAt);
        setState("sent");
      } else {
        setError(res.error);
        if (res.gone) setGone(true);
        setState("dirty");
      }
    } catch {
      setError(t.error);
      setState("dirty");
    }
  };

  const when = (ts: string) => `${capFirst(f.weekdayDay(todayIso(new Date(ts))))} ${nlTime(ts)}`;

  return (
    <>
      <div>
        <h1 style={{ margin: 0, font: `700 26px ${F.display}`, letterSpacing: "-.02em" }}>{t.hello(data.firstName)}</h1>
        <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: 14 }}>{weekLabel}</p>
      </div>

      <section style={card} aria-labelledby="schedule">
        <h2 id="schedule" style={h2}>
          {t.scheduleTitle}
        </h2>
        {!data.published ? (
          <p style={muted}>{t.notPublished}</p>
        ) : data.shifts.length === 0 ? (
          <p style={muted}>{t.notPlanned}</p>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
            {data.shifts.map((s, i) => (
              // A driver may have more than one shift at a depot on a day.
              <ShiftRow key={`${s.day}-${s.partner}-${s.depot}-${i}`} shift={s} />
            ))}
          </ul>
        )}
      </section>

      <section style={card} aria-labelledby="ask">
        <h2 id="ask" style={h2}>
          {t.askTitle}
        </h2>
        <p style={muted}>{weekOver ? t.weekOver : gone ? t.goneBody : t.askIntro}</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {days.map((day) => {
            const past = day < data.today;
            const label = capFirst(f.weekdayDay(day));
            return (
              <div key={day} style={{ display: "flex", alignItems: "center", gap: 10, opacity: past ? 0.55 : 1 }}>
                <span style={{ flex: 1, fontWeight: 600, fontSize: 15 }}>
                  {label}
                  {past && <span style={{ display: "block", fontSize: 12, fontWeight: 500, color: "var(--muted)" }}>{t.past}</span>}
                </span>
                <YesNo label={label} value={answers[day]} disabled={past || locked || state === "sending"} onChange={(v) => pick(day, v)} />
              </div>
            );
          })}
        </div>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600, marginTop: 4 }}>
          {t.noteLabel}
          <textarea
            className="fld"
            rows={3}
            maxLength={500}
            value={note}
            disabled={locked || state === "sending"}
            placeholder={t.notePlaceholder}
            onChange={(e) => {
              setNote(e.target.value);
              setState("dirty");
            }}
            style={{ height: "auto", padding: "10px 12px", resize: "vertical", font: `400 15px ${F.body}` }}
          />
        </label>
        {!locked && (
          <button
            type="button"
            onClick={() => void send()}
            disabled={state === "sending"}
            style={{
              height: 52,
              borderRadius: 14,
              border: 0,
              background: "var(--btn)",
              color: "#FFFFFF",
              font: `700 16px ${F.body}`,
              cursor: "pointer",
              opacity: state === "sending" ? 0.6 : 1,
            }}
          >
            {state === "sending" ? t.sending : t.send}
          </button>
        )}
        <div aria-live="polite" style={{ fontSize: 14, lineHeight: 1.45 }}>
          {error ? (
            <p role="alert" style={{ margin: 0, fontWeight: 600, color: "var(--crit)" }}>
              {error}
            </p>
          ) : state === "sent" ? (
            <p style={{ margin: 0, fontWeight: 600, color: "var(--ok)" }}>✓ {t.sent}</p>
          ) : state === "dirty" ? (
            <p style={{ margin: 0, color: "var(--warn)" }}>{t.unsaved}</p>
          ) : null}
          {answeredAt && <p style={{ ...muted, marginTop: 4, fontSize: 13 }}>{t.answeredAt(when(answeredAt))}</p>}
        </div>
      </section>
    </>
  );
}

function ShiftRow({ shift: s }: { shift: LinkShift }) {
  const t = useT("availability");
  const f = useFormat();
  const place = s.depot.toLowerCase().startsWith(s.partner.toLowerCase()) ? s.depot : `${s.partner} ${s.depot}`;
  return (
    <li
      style={{
        padding: "10px 12px",
        borderRadius: 14,
        background: s.cancelled ? "var(--crit-bg)" : "var(--sel-row)",
        border: `1px solid ${s.cancelled ? "var(--crit-line)" : s.changed ? "var(--info)" : "var(--row-line)"}`,
        display: "flex",
        flexDirection: "column",
        gap: 3,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <strong style={{ fontSize: 15, flex: 1, textDecoration: s.cancelled ? "line-through" : undefined }}>
          {capFirst(f.weekdayDay(s.day))}
        </strong>
        {s.cancelled ? (
          <span style={{ ...badge, background: "var(--crit)", color: "#FFFFFF" }}>{t.cancelled}</span>
        ) : (
          s.changed && <span style={{ ...badge, background: "var(--info-bg)", color: "var(--info)" }}>{t.changed}</span>
        )}
      </div>
      <div style={{ fontSize: 14, color: "var(--text2)", textDecoration: s.cancelled ? "line-through" : undefined }}>
        {place}
        {s.startsAt && ` · ${s.startsAt}${s.endsAt ? `–${s.endsAt}` : ""}`}
      </div>
      {!s.cancelled && (s.route || s.vehicle) && (
        <div style={{ display: "flex", gap: 14, font: `500 13px ${F.mono}`, color: "var(--text2)" }}>
          {s.route && (
            <span>
              {t.route} {s.route}
            </span>
          )}
          {s.vehicle && (
            <span>
              {t.van} {s.vehicle}
            </span>
          )}
        </div>
      )}
    </li>
  );
}

/** Yes or no for one day, as a radio group with big touch targets. */
function YesNo({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: boolean | undefined;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  const t = useT("availability");
  const options: { v: boolean; text: string; on: CSSProperties }[] = [
    { v: true, text: t.yes, on: { background: "var(--ok)", color: "var(--bg)", borderColor: "var(--ok)" } },
    { v: false, text: t.no, on: { background: "var(--crit)", color: "#FFFFFF", borderColor: "var(--crit)" } },
  ];
  const onKey = (e: KeyboardEvent) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      onChange(!(value ?? false));
    }
  };
  return (
    <div role="radiogroup" aria-label={label} style={{ display: "flex", gap: 6 }}>
      {options.map((o, i) => {
        const on = value === o.v;
        return (
          <button
            key={o.text}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on || (value === undefined && i === 0) ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(o.v)}
            onKeyDown={onKey}
            style={{
              width: 72,
              height: 46,
              borderRadius: 12,
              border: "1px solid var(--line)",
              background: "var(--field)",
              color: "var(--text)",
              font: `700 15px ${F.body}`,
              cursor: disabled ? "default" : "pointer",
              ...(on ? o.on : null),
            }}
          >
            {o.text}
          </button>
        );
      })}
    </div>
  );
}

function LanguageSwitch() {
  const t = useT("availability");
  const locale = useLocale();
  const setLocale = useSetLocale();
  return (
    <div role="group" aria-label={t.language} style={{ display: "flex", gap: 2, padding: 3, borderRadius: 10, background: "var(--chip)" }}>
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={locale === l}
          onClick={() => setLocale(l)}
          style={{
            height: 30,
            padding: "0 10px",
            borderRadius: 8,
            border: 0,
            background: locale === l ? "var(--sel)" : "transparent",
            color: locale === l ? "var(--text)" : "var(--muted)",
            font: `700 12px ${F.body}`,
            cursor: "pointer",
          }}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

const card: CSSProperties = {
  padding: 18,
  borderRadius: 20,
  background: "var(--menu)",
  border: "1px solid var(--glass-line)",
  boxShadow: "0 20px 50px -30px rgba(6,40,20,.35)",
  display: "flex",
  flexDirection: "column",
  gap: 12,
};

const h2: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 700 };
const muted: CSSProperties = { margin: 0, color: "var(--muted)", fontSize: 14, lineHeight: 1.45 };
const badge: CSSProperties = { fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 99 };
