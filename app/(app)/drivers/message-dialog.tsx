"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { DateField } from "@/components/DateField";
import { Select } from "@/components/Select";
import { addDays, todayIso } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { sendDriverMessage, type MessageAudience } from "./message-actions";

type To = "all" | "depot" | "day";

/** Sends one message to a group of drivers: everyone with the app, one depot, or everyone planned on a day. */
export function MessageDriversDialog({ depots, onClose }: { depots: { id: string; label: string }[]; onClose: () => void }) {
  const t = useT("drivers").message;
  const tc = useT("common");
  const f = useFormat();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [to, setTo] = useState<To>("all");
  const [depot, setDepot] = useState("");
  const [day, setDay] = useState(addDays(todayIso(), 1));
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const send = () => {
    const text = body.trim();
    if (!text) return;
    const depotLabel = depots.find((d) => d.id === depot)?.label ?? null;
    let audience: MessageAudience;
    if (to === "depot") {
      if (!depot) return setError(t.needDepot);
      audience = { kind: "depot", depotId: depot, label: depotLabel ?? depot };
    } else if (to === "day") {
      if (!day) return setError(t.needDay);
      audience = { kind: "day", day, depotId: depot || null, label: t.dayLabel(f.weekdayDay(day), depotLabel) };
    } else {
      audience = { kind: "all" };
    }
    setError(null);
    startTransition(async () => {
      const r = await sendDriverMessage(text, audience).catch(() => ({ ok: false as const, error: "failed" as const }));
      if (!r.ok) return setError(r.error === "denied" ? t.denied : t.failed);
      if (r.sent === 0) return setError(t.noneSent);
      toast({ text: t.sent(r.sent) });
      onClose();
    });
  };

  const button = { height: 40, padding: "0 16px", borderRadius: 12, font: `600 14px ${F.body}`, cursor: "pointer" } as const;
  const label = { fontSize: 12.5, fontWeight: 600, color: "var(--text2)" } as const;

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onClose();
      }}
      style={{
        width: "min(520px, calc(100vw - 32px))",
        margin: "auto",
        padding: 0,
        border: "1px solid var(--glass-line)",
        borderRadius: 24,
        background: "var(--menu)",
        color: "var(--text)",
        boxShadow: "0 40px 90px -30px rgba(6,40,20,.55)",
        font: `400 14px ${F.body}`,
        overflow: "visible",
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 14 }}
      >
        <div>
          <h2 id={titleId} style={{ margin: 0, font: `700 19px ${F.display}`, letterSpacing: "-.015em" }}>
            {t.title}
          </h2>
          <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--muted)" }}>{t.intro}</p>
        </div>
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 6 }}>
          <legend style={{ ...label, marginBottom: 6 }}>{t.to}</legend>
          {(
            [
              ["all", t.toAll],
              ["depot", t.toDepot],
              ["day", t.toDay],
            ] as [To, string][]
          ).map(([v, text]) => (
            <label key={v} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, cursor: "pointer", minHeight: 30 }}>
              <input
                type="radio"
                name="message-to"
                checked={to === v}
                disabled={pending}
                onChange={() => {
                  setTo(v);
                  setError(null);
                }}
                style={{ width: 16, height: 16, accentColor: "var(--btn)" }}
              />
              {text}
            </label>
          ))}
        </fieldset>
        {to !== "all" && (
          <div style={{ display: "grid", gridTemplateColumns: to === "day" ? "repeat(2, minmax(0, 1fr))" : "1fr", gap: 12 }}>
            {to === "day" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={label}>{t.day}</span>
                <DateField value={day} onChange={setDay} ariaLabel={t.day} disabled={pending} />
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={label}>{t.depot}</span>
              <Select
                ariaLabel={t.depot}
                value={depot}
                disabled={pending}
                onChange={(v) => {
                  setDepot(v);
                  setError(null);
                }}
                placeholder={to === "day" ? t.anyDepot : t.depot}
                options={[...(to === "day" ? [{ value: "", label: t.anyDepot }] : []), ...depots.map((d) => ({ value: d.id, label: d.label }))]}
              />
            </div>
          </div>
        )}
        <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={label}>{t.body}</span>
          <textarea
            className="fld"
            rows={4}
            maxLength={1000}
            value={body}
            disabled={pending}
            placeholder={t.placeholder}
            onChange={(e) => {
              setBody(e.target.value);
              setError(null);
            }}
            style={{ resize: "vertical", minHeight: 96, padding: "10px 12px", font: `400 14px ${F.body}`, lineHeight: 1.45 }}
          />
          <span style={{ fontSize: 12, color: "var(--muted)", alignSelf: "flex-end" }}>{t.count(body.length)}</span>
        </label>
        {error && (
          <p role="alert" style={{ margin: 0, fontSize: 13, color: "var(--crit)" }}>
            {error}
          </p>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button type="button" onClick={onClose} disabled={pending} style={{ ...button, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)" }}>
            {tc.cancel}
          </button>
          <button
            type="submit"
            disabled={pending || !body.trim()}
            style={{ ...button, border: 0, background: "var(--btn)", color: "#fff", opacity: pending || !body.trim() ? 0.6 : 1 }}
          >
            {pending ? t.sending : t.send}
          </button>
        </div>
      </form>
    </dialog>
  );
}
