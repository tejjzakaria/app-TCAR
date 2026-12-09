"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState } from "react";
import { capFirst } from "@/lib/dates";
import { checkPhotoUrl, type DepotVan, type TeamDepot, type TeamIncident } from "@/lib/driver-team";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { showPlate } from "@/lib/van-check";
import { D, Ic } from "../../_ui/icons";
import { badge, card, muted } from "../../_ui/styles";
import { DepotTag, DotLine } from "../depot-tag";
import { IncidentForm } from "../incident-form";
import { DoneLine, Sheet, SheetHead } from "../sheet-parts";

type Open = { kind: "van"; van: DepotVan } | { kind: "report"; van: DepotVan | null };

/**
 * The vans of the team leader's depots on a day: who drives it, whether it
 * was checked, open damage and the last check (with its photos). Below, the
 * incidents reported at the depots in the last 60 days. Report one from the
 * top, or from a van.
 */
export function VanBoard({ vans, incidents, depots, me, today }: { vans: DepotVan[]; incidents: TeamIncident[]; depots: TeamDepot[]; me: string; today: string }) {
  const tAll = useT("team");
  const t = tAll.fleet;
  const f = useFormat();
  const [open, setOpen] = useState<Open | null>(null);
  const byId = new Map(depots.map((d) => [d.id, d]));

  return (
    <>
      <button type="button" className="drv-btn2 press" onClick={() => setOpen({ kind: "report", van: null })}>
        <Ic d={D.warn} size={18} />
        {t.report}
      </button>

      {vans.length === 0 ? (
        <section className="glass" style={card}>
          <p style={muted}>{t.nothing}</p>
        </section>
      ) : (
        <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
          {vans.map((v) => (
            <li key={v.id}>
              <VanRow v={v} onOpen={() => setOpen({ kind: "van", van: v })} />
            </li>
          ))}
        </ol>
      )}

      <section aria-label={t.reported} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h2 style={{ margin: "8px 6px 0", font: `500 11px ${F.mono}`, letterSpacing: ".12em", color: "var(--muted)" }}>{t.reported.toUpperCase()}</h2>
        {incidents.length === 0 ? (
          <section className="glass" style={card}>
            <p style={muted}>{t.nothingReported}</p>
          </section>
        ) : (
          <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
            {incidents.map((i) => {
              const d = byId.get(i.depotId);
              return (
                <li key={i.id} className="glass" style={{ ...card, display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 700, fontSize: 15 }}>{tAll.incident.kinds[i.kind]}</span>
                    {i.vehicle && <span style={{ font: `600 13px ${F.mono}` }}>{showPlate(i.vehicle)}</span>}
                    {i.driver && <span style={{ fontSize: 13, color: "var(--text2)" }}>{i.driver}</span>}
                    <span
                      style={{
                        ...badge,
                        marginLeft: "auto",
                        fontSize: 11,
                        padding: "3px 9px",
                        background: i.status === "open" ? "var(--warn-bg)" : "var(--ok-bg)",
                        color: i.status === "open" ? "var(--warn)" : "var(--ok)",
                      }}
                    >
                      {i.status === "open" ? t.open : t.handled}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 14, whiteSpace: "pre-wrap", color: "var(--text2)" }}>{i.note}</p>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    <DotLine parts={[d && depots.length > 1 ? <DepotTag depot={d} size={11} /> : null, t.by(i.reportedBy ?? "—", f.ago(i.reportedAt)), i.photos ? t.photos(i.photos) : null]} />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {open && (
        <VanSheet
          key={open.kind === "van" ? open.van.id : "report"}
          open={open}
          depots={depots}
          vans={vans}
          me={me}
          today={today}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function VanRow({ v, onOpen }: { v: DepotVan; onOpen: () => void }) {
  const t = useT("team").fleet;
  const s = v.shift;
  const offRoad = v.status !== "Active";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="glass press"
      style={{ width: "100%", borderRadius: 20, padding: "12px 14px", border: "1px solid var(--glass-line)", display: "flex", alignItems: "center", gap: 12, color: "var(--text)", textAlign: "left", font: "inherit", cursor: "pointer" }}
    >
      <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, background: "var(--field)", display: "grid", placeItems: "center", flex: "none" }}>
        <Ic d={D.van} size={20} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", font: `700 15px ${F.mono}`, letterSpacing: ".02em" }}>{showPlate(v.plate)}</span>
        <span style={{ display: "block", marginTop: 2, fontSize: 13, color: "var(--text2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {s ? [s.driver, s.startsAt, s.route].filter(Boolean).join(" · ") : (v.label ?? t.notPlanned)}
        </span>
      </span>
      <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 5, flex: "none", maxWidth: "45%" }}>
        {offRoad ? (
          <Tag tone="warn">{t.offRoad}</Tag>
        ) : !s ? (
          <Tag tone="muted">{t.notPlanned}</Tag>
        ) : !s.mine ? (
          <Tag tone="muted">{t.otherDepot}</Tag>
        ) : s.clocked ? (
          <Tag tone="ok">{t.onRoad}</Tag>
        ) : s.checked ? (
          <Tag tone="ok">{t.checked}</Tag>
        ) : (
          <Tag tone="muted">{t.notChecked}</Tag>
        )}
        {v.openDamage > 0 && <Tag tone="warn">{t.openDamage(v.openDamage)}</Tag>}
      </span>
    </button>
  );
}

function Tag({ tone, children }: { tone: "ok" | "warn" | "muted"; children: string }) {
  const look = tone === "ok" ? { background: "var(--ok-bg)", color: "var(--ok)" } : tone === "warn" ? { background: "var(--warn-bg)", color: "var(--warn)" } : { background: "var(--field)", color: "var(--text2)" };
  return <span style={{ ...badge, fontSize: 11, padding: "3px 9px", whiteSpace: "nowrap", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", ...look }}>{children}</span>;
}

/** A van's last check with its photos, and reporting an incident (for that van, or any). */
function VanSheet({ open, depots, vans, me, today, onClose }: { open: Open; depots: TeamDepot[]; vans: DepotVan[]; me: string; today: string; onClose: () => void }) {
  const tAll = useT("team");
  const t = tAll.fleet;
  const ts = tAll.sheet;
  const f = useFormat();
  const [step, setStep] = useState<Open | { kind: "done"; text: string }>(open);
  const [busy, setBusy] = useState(false);
  const vanOptions = vans.map((v) => ({ id: v.id, plate: v.plate }));

  return (
    <Sheet labelledBy="team-sheet-title" busy={busy} onClose={onClose}>
      {(close) => {
        if (step.kind === "done")
          return (
            <>
              <SheetHead id="team-sheet-title" title={tAll.incident.title} busy={false} backLabel={tAll.vans.back} closeLabel={ts.close} onClose={close} />
              <DoneLine text={step.text} />
              <button type="button" className="drv-btn2 press" onClick={close}>
                {ts.close}
              </button>
            </>
          );
        if (step.kind === "report") {
          const v = step.van;
          return (
            <IncidentForm
              me={me}
              today={today}
              depots={depots}
              startDepot={v?.shift?.mine ? v.shift.depotId : null}
              startKind="damage"
              vehicle={v ? { id: v.id, plate: v.plate } : null}
              driver={null}
              vans={vanOptions}
              onBusy={setBusy}
              onSaved={(text) => setStep({ kind: "done", text })}
              onBack={open.kind === "van" ? () => setStep(open) : undefined}
              onClose={close}
            />
          );
        }
        const v = step.van;
        const c = v.lastCheck;
        return (
          <>
            <SheetHead id="team-sheet-title" title={showPlate(v.plate)} busy={false} backLabel={tAll.vans.back} closeLabel={ts.close} onClose={close} />
            {v.label && <p style={{ ...muted, fontSize: 13, marginTop: -6 }}>{v.label}</p>}
            {v.shift && <p style={{ margin: 0, fontSize: 14 }}>{[v.shift.driver, v.shift.startsAt, v.shift.route ? tAll.board.route(v.shift.route) : null].filter(Boolean).join(" · ")}</p>}
            {v.openDamage > 0 && <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--warn)" }}>{t.openDamage(v.openDamage)}</p>}
            {c ? (
              <section aria-label={ts.photos} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <p style={{ margin: "0 2px", fontSize: 13, color: "var(--muted)" }}>
                  {t.lastCheck(capFirst(f.weekdayDay(c.day)), c.driver)}
                  {c.damage ? ` · ${ts.checkDamage}` : ""}
                </p>
                {c.photos.length > 0 && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6, overflowY: "auto", maxHeight: "44dvh" }}>
                    {c.photos.map((k) => {
                      const name = ts.photoKinds[k] ?? k;
                      const url = checkPhotoUrl(c.id, k);
                      return (
                        <a key={k} href={url} target="_blank" rel="noopener noreferrer" aria-label={ts.photo(name)} style={{ position: "relative", display: "block", aspectRatio: "4 / 3", borderRadius: 12, overflow: "hidden", background: "var(--field)" }}>
                          {/* eslint-disable-next-line @next/next/no-img-element -- a private photo through our own route */}
                          <img src={url} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                          <span style={{ position: "absolute", left: 4, bottom: 4, padding: "1px 6px", borderRadius: 6, background: "rgba(0,0,0,.55)", color: "#fff", fontSize: 10.5, fontWeight: 600 }}>{name}</span>
                        </a>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <p style={{ ...muted, fontSize: 13 }}>{t.neverChecked}</p>
            )}
            <button type="button" className="drv-btn2 press" onClick={() => setStep({ kind: "report", van: v })}>
              <Ic d={D.warn} size={17} />
              {t.report}
            </button>
          </>
        );
      }}
    </Sheet>
  );
}
