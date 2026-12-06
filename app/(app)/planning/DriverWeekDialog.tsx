"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { Segmented } from "@/components/Choice";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { renewLink, setAvailability } from "./actions";
import { btn2, PlanDialog, WarningList } from "./Dialog";
import { run } from "./plan";
import { TextDialog } from "./TextDialog";
import type { PlanDepot, PlanDriver, PlanShift, PlanVehicle, PlanWeek } from "./types";
import { depotName, describe, driverWarnings, isSerious } from "./warnings";

/** The driver's personal page for a week, as the step-3 route serves it. */
export const linkUrl = (token: string) => `${window.location.origin}/w/${token}`;

type Answer = "yes" | "no" | "unknown";
const toAnswer = (v: boolean | undefined): Answer => (v === true ? "yes" : v === false ? "no" : "unknown");

/**
 * One driver's week: their answer per day (the office can change it when they
 * call), their note, where they are planned, and their personal link.
 */
export function DriverWeekDialog({
  driver,
  week,
  shifts,
  depots,
  vehicles,
  canEdit,
  onClose,
}: {
  driver: PlanDriver;
  week: PlanWeek;
  shifts: PlanShift[];
  depots: Map<string, PlanDepot>;
  vehicles: Map<string, PlanVehicle>;
  canEdit: boolean;
  onClose: () => void;
}) {
  const t = useT("planning");
  const tc = useT("common");
  const f = useFormat();
  const [answers, setAnswers] = useState<Record<string, Answer>>(() =>
    Object.fromEntries(week.days.map((d) => [d.iso, toAnswer(driver.availability[d.iso])])),
  );
  const [token, setToken] = useState(driver.link?.token ?? null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [texting, setTexting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = shifts.filter((s) => s.driverId === driver.id).sort((a, b) => a.day.localeCompare(b.day));
  const docWarnings = driverWarnings(driver, week.days[6].iso)
    .filter((w) => w.code === "doc" || w.code === "onLeave")
    .map((w) => ({ text: describe(w, t, f, depots), serious: isSerious(w) }));

  const answer = async (day: string, a: Answer) => {
    const before = answers[day];
    setError(null);
    setAnswers((cur) => ({ ...cur, [day]: a }));
    const res = await run(() => setAvailability(driver.id, day, a === "unknown" ? null : a === "yes"), t.unreachable);
    if (!res.ok) {
      setAnswers((cur) => ({ ...cur, [day]: before }));
      setError(res.error);
    }
  };

  const makeLink = async () => {
    setBusy(true);
    setError(null);
    // Makes the link, or replaces it (the old one stops working).
    const res = await run(() => renewLink(driver.id, week.monday), t.unreachable);
    if (res.ok) setToken(res.token);
    else setError(res.error);
    setBusy(false);
    setCopied(false);
  };

  const copy = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(linkUrl(token));
      setCopied(true);
    } catch {
      setError(t.unreachable);
    }
  };

  const options = [
    { value: "yes", label: t.driverWeek.yes },
    { value: "no", label: t.driverWeek.no },
    { value: "unknown", label: t.driverWeek.unknown },
  ];
  const link = driver.link;

  return (
    <PlanDialog
      title={driver.name}
      subtitle={`${week.label} · ${week.range}`}
      width={620}
      busy={busy}
      error={error}
      onClose={onClose}
      footer={
        <button type="button" className="btn2" onClick={onClose} disabled={busy} style={btn2}>
          {tc.close}
        </button>
      }
    >
      <WarningList items={docWarnings} />
      <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>{t.driverWeek.intro}</p>
        {week.days.map((d) => {
          const source = driver.availabilitySource[d.iso];
          return (
            <div
              key={d.iso}
              className="dw-row"
              style={{ display: "grid", gridTemplateColumns: "110px minmax(0, 220px) 1fr", gap: 12, alignItems: "center" }}
            >
              <span style={{ fontSize: 14, fontWeight: 600 }}>{f.weekdayDay(d.iso)}</span>
              <Segmented
                label={f.weekdayDay(d.iso)}
                options={options}
                value={answers[d.iso]}
                onChange={(v) => void answer(d.iso, v as Answer)}
                disabled={!canEdit || d.iso < week.today}
                height={36}
              />
              <span style={{ fontSize: 12, color: "var(--faint)" }}>
                {answers[d.iso] !== "unknown" && source ? (source === "Driver" ? t.driverWeek.fromDriver : t.driverWeek.fromOffice) : ""}
              </span>
            </div>
          );
        })}
        {link?.note && (
          <div style={{ marginTop: 4, padding: "10px 12px", borderRadius: 12, background: "var(--chip)", fontSize: 13 }}>
            <strong>{t.driverWeek.note}:</strong> {link.note}
          </div>
        )}
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <h3 style={sectionTitle}>{t.driverWeek.shifts}</h3>
        {mine.length === 0 && <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>{t.driverWeek.noShifts}</p>}
        {mine.map((s) => {
          const van = s.vehicleId ? vehicles.get(s.vehicleId) : undefined;
          return (
            <div key={s.id} style={{ display: "flex", gap: 10, fontSize: 13, flexWrap: "wrap" }}>
              <span style={{ width: 100, fontWeight: 600 }}>{f.weekdayDay(s.day)}</span>
              <span>{depotName(depots.get(s.depotId))}</span>
              {s.route && <span style={{ font: `600 12px ${F.mono}` }}>{s.route}</span>}
              {van && <span style={{ font: `600 12px ${F.mono}`, color: "var(--text2)" }}>{van.plate}</span>}
              {s.startsAt && (
                <span style={{ color: "var(--muted)" }}>
                  {s.startsAt}
                  {s.endsAt ? `–${s.endsAt}` : ""}
                </span>
              )}
            </div>
          );
        })}
      </section>

      {canEdit && (
        <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h3 style={sectionTitle}>{t.driverWeek.link}</h3>
          {token ? (
            <>
              <div style={{ fontSize: 13, color: "var(--muted)" }}>
                {link?.answeredAt ? t.driverWeek.answeredAt(f.ago(link.answeredAt)) : t.driverWeek.notAnswered}
                {link?.sentAt && ` · ${t.sms.sentAt(f.ago(link.sentAt))}`}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <code
                  style={{
                    flex: "1 1 260px",
                    minWidth: 0,
                    padding: "9px 12px",
                    borderRadius: 10,
                    background: "var(--chip)",
                    font: `500 12px ${F.mono}`,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {linkUrl(token)}
                </code>
                <button type="button" className="btn2" onClick={() => void copy()} style={{ ...btn2, height: 38 }} aria-live="polite">
                  {copied ? t.driverWeek.copied : t.driverWeek.copy}
                </button>
                <button
                  type="button"
                  className="btn2"
                  onClick={() => void makeLink()}
                  disabled={busy}
                  title={t.driverWeek.renewHint}
                  style={{ ...btn2, height: 38 }}
                >
                  {t.driverWeek.renew}
                </button>
              </div>
            </>
          ) : (
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, color: "var(--muted)" }}>{t.driverWeek.noLink}</span>
              <button type="button" className="btn2" onClick={() => void makeLink()} disabled={busy} style={{ ...btn2, height: 38 }}>
                {t.driverWeek.makeLink}
              </button>
            </div>
          )}
          <div>
            <button type="button" className="btn2" onClick={() => setTexting(true)} disabled={busy} style={{ ...btn2, height: 38 }}>
              {t.sms.textOne}
            </button>
          </div>
        </section>
      )}
      {texting && (
        <TextDialog
          monday={week.monday}
          kind="ask"
          driverIds={[driver.id]}
          title={t.sms.oneTitle(driver.name)}
          onClose={() => setTexting(false)}
        />
      )}
    </PlanDialog>
  );
}

const sectionTitle = { margin: 0, fontSize: 14, fontWeight: 700 } as const;
