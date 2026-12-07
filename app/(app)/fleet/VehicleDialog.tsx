"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import { ICONS, Icon } from "@/components/Icon";
import { Chip, DriverLink, type Tone } from "@/components/ListKit";
import { daysBetween, eur, num, todayIso } from "@/lib/dates";
import { isElectric, plateLabel } from "@/lib/fleet/rdw";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { DateState, Vehicle } from "./view";

const DATE_TONE: Record<DateState, Tone> = { expired: "crit", soon: "warn", ok: "neutral", none: "neutral" };
const STATUS_TONE: Record<string, Tone> = { Active: "ok", "Off road": "warn", Returned: "neutral", Sold: "neutral" };

/** A Dutch number plate: black on yellow, with the blue NL band. */
export function PlateBadge({ plate, size = 18 }: { plate: string; size?: number }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "stretch",
        height: size * 1.9,
        borderRadius: 6,
        overflow: "hidden",
        border: "1.5px solid #1A1A1A",
        background: "#F5C400",
        color: "#111111",
        flex: "none",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: size * 1.05,
          background: "#1E40A8",
          color: "#FFFFFF",
          display: "grid",
          placeItems: "end center",
          paddingBottom: size * 0.18,
          font: `700 ${Math.round(size * 0.5)}px ${F.body}`,
        }}
      >
        NL
      </span>
      <span
        style={{
          padding: `0 ${size * 0.6}px`,
          display: "grid",
          placeItems: "center",
          font: `700 ${size}px ${F.mono}`,
          letterSpacing: ".06em",
        }}
      >
        {plateLabel(plate)}
      </span>
    </span>
  );
}

/** One line of a section: shown only when it has a value. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === "" || children === false) return null;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "9px 0", borderTop: "1px solid var(--line)" }}>
      <dt style={{ color: "var(--muted)", fontSize: 13 }}>{label}</dt>
      <dd style={{ margin: 0, textAlign: "right", fontSize: 13, fontWeight: 500, color: "var(--text)" }}>{children}</dd>
    </div>
  );
}

/** A titled list of rows; left out when none of its rows has a value. */
function Section({ title, children }: { title: string; children: ReactNode[] }) {
  const rows = children.filter((c) => c !== null && c !== false);
  if (rows.length === 0) return null;
  return (
    <section style={{ minWidth: 0 }}>
      <h3
        style={{
          margin: "0 0 4px",
          font: `600 11px ${F.body}`,
          letterSpacing: ".08em",
          textTransform: "uppercase",
          color: "var(--text2)",
        }}
      >
        {title}
      </h3>
      <dl style={{ margin: 0 }}>{rows}</dl>
    </section>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: ReactNode; tone?: Tone }) {
  const color = tone === "crit" ? "var(--crit)" : tone === "warn" ? "var(--warn)" : "var(--text)";
  return (
    <div
      style={{
        padding: "12px 14px",
        borderRadius: 16,
        border: "1px solid var(--line)",
        background: "var(--field)",
        display: "grid",
        gap: 4,
        alignContent: "start",
        minWidth: 0,
      }}
    >
      <span style={{ fontSize: 12, color: "var(--muted)" }}>{label}</span>
      <span style={{ font: `700 17px ${F.display}`, letterSpacing: "-.01em", color }}>{value}</span>
      {sub && <span style={{ fontSize: 12, color: "var(--text2)" }}>{sub}</span>}
    </div>
  );
}

/**
 * A vehicle on one card: who drives it and how it is held, and its RDW
 * register details (category, fuel, emissions, size, payload, registration).
 */
export function VehicleDialog({ vehicle, onClose }: { vehicle: Vehicle | null; onClose: () => void }) {
  const t = useT("fleet");
  const td = t.details;
  const f = useFormat();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (vehicle && !d.open) d.showModal();
    else if (!vehicle && d.open) d.close();
  }, [vehicle]);

  const v = vehicle;
  const r = v?.rdw ?? null;
  const today = todayIso();
  const fuel = r?.fuel ? (td.fuels[r.fuel] ?? r.fuel) : null;
  const body = r?.body ? (td.bodies[r.body] ?? r.body) : null;
  const since = r?.firstAdmission ?? v?.firstRegistered ?? null;
  const years = since ? Math.floor(daysBetween(since, today) / 365.25) : null;
  const m = (cm: number | null) => (cm ? `${num(cm / 100, 2, 2)} m` : null);
  const ev = isElectric(r);

  const btn: CSSProperties = {
    height: 40,
    padding: "0 16px",
    borderRadius: 12,
    font: `600 14px ${F.body}`,
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    textDecoration: "none",
    cursor: "pointer",
  };

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        width: "min(780px, calc(100vw - 32px))",
        maxHeight: "calc(100dvh - 48px)",
        margin: "auto",
        padding: 0,
        border: "1px solid var(--glass-line)",
        borderRadius: 24,
        background: "var(--menu)",
        color: "var(--text)",
        boxShadow: "0 40px 90px -30px rgba(6,40,20,.55)",
        font: `400 14px ${F.body}`,
      }}
    >
      {v && (
        <div style={{ display: "flex", flexDirection: "column", maxHeight: "calc(100dvh - 50px)" }}>
          <header style={{ display: "flex", gap: 16, alignItems: "center", padding: "22px 24px 18px", flexWrap: "wrap" }}>
            <PlateBadge plate={v.plate} />
            <div style={{ flex: 1, minWidth: 200 }}>
              <h2 id={titleId} style={{ margin: "0 0 4px", font: `700 20px ${F.display}`, letterSpacing: "-.015em" }}>
                {v.model ?? plateLabel(v.plate)}
              </h2>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13, color: "var(--muted)" }}>
                <span>{[body ?? v.vehicleClass, r?.category, ev ? null : fuel].filter(Boolean).join(" · ") || "—"}</span>
                {ev && <Chip tone="ok">{td.electric}</Chip>}
                <Chip tone={STATUS_TONE[v.status] ?? "neutral"}>{v.status}</Chip>
                {r?.recall && (
                  <span title={td.recallHint}>
                    <Chip tone="warn">{td.recall}</Chip>
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              aria-label={td.close}
              onClick={onClose}
              className="btn2"
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                border: "1px solid var(--line)",
                background: "var(--field)",
                color: "var(--text)",
                display: "grid",
                placeItems: "center",
                cursor: "pointer",
                alignSelf: "flex-start",
              }}
            >
              <Icon d={ICONS.close} size={16} />
            </button>
          </header>

          <div style={{ overflowY: "auto", padding: "0 24px 8px", display: "grid", gap: 22 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
              <Tile
                label={td.apk}
                value={v.apk ? f.date(v.apk) : "—"}
                tone={DATE_TONE[v.apkState]}
                sub={v.apkState === "expired" ? t.expired : v.apkState === "soon" ? t.due : undefined}
              />
              <Tile label={td.since} value={since ? f.monthYear(since) : "—"} sub={years !== null ? td.age(years) : undefined} />
              <Tile label={td.payload} value={r?.payloadKg ? `${num(r.payloadKg)} kg` : "—"} />
              <Tile label={td.listPrice} value={r?.listPrice ? eur(r.listPrice) : "—"} />
            </div>

            {!r && (
              <p
                style={{
                  margin: 0,
                  padding: "12px 14px",
                  borderRadius: 14,
                  background: "var(--tint)",
                  fontSize: 13,
                  lineHeight: 1.5,
                  color: "var(--text2)",
                }}
              >
                {v.rdwCheckedAt ? td.rdwEmpty(f.date(v.rdwCheckedAt.slice(0, 10))) : td.noRdw}
              </p>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "22px 32px" }}>
              <Section title={td.fleet}>
                {[
                  <Row key="d" label={td.driverNow}>
                    {v.drivers.length ? (
                      <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
                        {v.drivers.map((d) => (
                          <DriverLink key={d.id} id={d.id} name={d.name} />
                        ))}
                      </span>
                    ) : (
                      <span style={{ color: "var(--muted)" }}>{t.vehicles.noOne}</span>
                    )}
                  </Row>,
                  <Row key="w" label={td.depotRoute}>
                    {[v.depot, v.route].filter(Boolean).join(" · ") || null}
                  </Row>,
                  <Row key="o" label={td.ownership}>
                    {[v.ownership, v.provider].filter(Boolean).join(" · ") || null}
                  </Row>,
                  <Row key="r" label={td.rent}>
                    {v.rentPerMonth === null ? null : eur(v.rentPerMonth, 2)}
                  </Row>,
                  <Row key="i" label={td.insurer}>
                    {v.insurer}
                  </Row>,
                  <Row key="v" label={td.rvv}>
                    {v.rvv ? f.date(v.rvv) : null}
                  </Row>,
                  <Row key="n" label={td.notes}>
                    {v.notes}
                  </Row>,
                ]}
              </Section>

              {r && (
                <Section title={td.vehicle}>
                  {[
                    <Row key="c" label={td.category}>
                      {r.category ? (
                        <span>
                          <b style={{ fontWeight: 600 }}>{r.category}</b>
                          {td.categories[r.category] && <span style={{ color: "var(--muted)" }}> · {td.categories[r.category]}</span>}
                        </span>
                      ) : null}
                    </Row>,
                    <Row key="k" label={td.kind}>
                      {r.kind}
                    </Row>,
                    <Row key="b" label={td.body}>
                      {[body, r.fitting].filter(Boolean).join(" · ") || null}
                    </Row>,
                    <Row key="m" label={td.vehicle}>
                      {[r.make, r.model].filter(Boolean).join(" ") || null}
                    </Row>,
                    <Row key="a" label={td.axlesWheels}>
                      {r.axles || r.wheels
                        ? [r.axles && td.axles(r.axles), r.wheels && td.wheels(r.wheels)].filter(Boolean).join(" · ")
                        : null}
                    </Row>,
                    <Row key="s" label={td.seats}>
                      {r.seats ?? null}
                    </Row>,
                    <Row key="co" label={td.colour}>
                      {r.colour}
                    </Row>,
                  ]}
                </Section>
              )}

              {r && (
                <Section title={td.size}>
                  {[
                    <Row key="l" label={td.length}>
                      {m(r.lengthCm)}
                    </Row>,
                    <Row key="w" label={td.width}>
                      {m(r.widthCm)}
                    </Row>,
                    <Row key="b" label={td.wheelbase}>
                      {m(r.wheelbaseCm)}
                    </Row>,
                    <Row key="p" label={td.payload}>
                      {r.payloadKg ? `${num(r.payloadKg)} kg` : null}
                    </Row>,
                    <Row key="e" label={td.emptyMass}>
                      {r.emptyMassKg ? `${num(r.emptyMassKg)} kg` : null}
                    </Row>,
                    <Row key="mx" label={td.maxMass}>
                      {r.maxMassKg ? `${num(r.maxMassKg)} kg` : null}
                    </Row>,
                    <Row key="mt" label={td.maxTrainMass}>
                      {r.maxTrainMassKg ? `${num(r.maxTrainMassKg)} kg` : null}
                    </Row>,
                  ]}
                </Section>
              )}

              {r && (
                <Section title={td.engine}>
                  {[
                    <Row key="f" label={td.fuel}>
                      {fuel ?? td.unknownFuel}
                    </Row>,
                    <Row key="pw" label={td.power}>
                      {r.powerKw ? `${num(r.powerKw)} kW · ${num(r.powerKw * 1.35962)} pk` : null}
                    </Row>,
                    <Row key="cc" label={td.engineCc}>
                      {r.engineCc ? `${num(r.engineCc)} cc` : null}
                    </Row>,
                    <Row key="y" label={td.cylinders}>
                      {r.cylinders ?? null}
                    </Row>,
                    <Row key="e" label={td.euroClass}>
                      {r.emissionCode === "Z" ? <Chip tone="ok">{td.zero}</Chip> : r.euroClass}
                    </Row>,
                    <Row key="u" label={td.use}>
                      {r.fuelWltp ? `${num(r.fuelWltp, 1)} l/100 km` : r.evUseWltp ? `${num(r.evUseWltp, 1)} Wh/km` : null}
                    </Row>,
                    <Row key="un" label={td.useNedc}>
                      {!r.evUseWltp && r.evUseNedc ? `${num(r.evUseNedc, 1)} Wh/km` : null}
                    </Row>,
                    <Row key="co2" label={td.co2}>
                      {r.co2Wltp ? `${num(r.co2Wltp)} g/km` : null}
                    </Row>,
                    <Row key="r" label={td.range}>
                      {r.rangeWltp ? `${num(r.rangeWltp)} km` : null}
                    </Row>,
                    <Row key="rn" label={td.rangeNedc}>
                      {!r.rangeWltp && r.rangeNedc ? `${num(r.rangeNedc)} km` : null}
                    </Row>,
                    <Row key="p" label={td.particulates}>
                      {r.particulates ? `${num(r.particulates, 5)} g/km` : null}
                    </Row>,
                    <Row key="a" label={td.approval}>
                      {r.euDirective ? <span style={{ font: `500 12px ${F.mono}`, color: "var(--text2)" }}>{r.euDirective}</span> : null}
                    </Row>,
                  ]}
                </Section>
              )}

              {r && (
                <Section title={td.register}>
                  {[
                    <Row key="f" label={td.firstAdmission}>
                      {r.firstAdmission ? f.date(r.firstAdmission) : null}
                    </Row>,
                    <Row key="l" label={td.lastRegistration}>
                      {r.lastRegistration ? f.date(r.lastRegistration) : null}
                    </Row>,
                    <Row key="i" label={td.insured}>
                      {r.insured === null ? null : <Chip tone={r.insured ? "ok" : "crit"}>{r.insured ? td.yes : td.no}</Chip>}
                    </Row>,
                    <Row key="a" label={td.apk}>
                      {r.apkUntil ? f.date(r.apkUntil) : null}
                    </Row>,
                    <Row key="rc" label={td.recall}>
                      {r.recall === null || r.recall === undefined ? null : (
                        <Chip tone={r.recall ? "warn" : "ok"}>{r.recall ? td.yes : td.no}</Chip>
                      )}
                    </Row>,
                    <Row key="od" label={td.odometer}>
                      {r.odometer ? (td.odometers[r.odometer] ?? r.odometer) : null}
                    </Row>,
                    <Row key="b" label={td.bpm}>
                      {r.bpm ? eur(r.bpm) : null}
                    </Row>,
                    <Row key="p" label={td.listPrice}>
                      {r.listPrice ? eur(r.listPrice) : null}
                    </Row>,
                  ]}
                </Section>
              )}
            </div>
          </div>

          <footer
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
              padding: "16px 24px 20px",
              borderTop: "1px solid var(--line)",
              marginTop: 8,
            }}
          >
            <span style={{ flex: 1, minWidth: 180, fontSize: 12, color: "var(--muted)" }}>
              {r && v.rdwCheckedAt ? td.source(f.date(v.rdwCheckedAt.slice(0, 10))) : null}
            </span>
            <a
              href={`https://ovi.rdw.nl/default.aspx?kenteken=${encodeURIComponent(v.plate)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn2"
              style={{ ...btn, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)" }}
            >
              {td.openRdw}
              <Icon d={ICONS.arrowRight} size={14} />
            </a>
            <button
              type="button"
              className="btnl"
              onClick={onClose}
              style={{ ...btn, border: 0, background: "var(--btn)", color: "#FFFFFF" }}
            >
              {td.close}
            </button>
          </footer>
        </div>
      )}
    </dialog>
  );
}
