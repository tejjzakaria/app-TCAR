"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { capFirst } from "@/lib/dates";
import {
  checkPhotoUrl,
  editLock,
  noShowAction,
  parseVans,
  shiftErrorKey,
  vanLock,
  type ShiftState,
  type TeamDepot,
  type TeamShift,
  type TeamVan,
} from "@/lib/driver-team";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages";
import { e164 } from "@/lib/phone";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { nlClock, showPlate } from "@/lib/van-check";
import { D, Ic } from "../_ui/icons";
import { badge, field, muted, row } from "../_ui/styles";
import { DepotTag, DotLine } from "./depot-tag";
import { IncidentForm } from "./incident-form";
import { STATE_LOOK } from "./looks";
import { DoneLine, ErrorLine, Sheet, SheetHead } from "./sheet-parts";
import { ShiftForm } from "./shift-form";

type Step =
  | { kind: "details" }
  | { kind: "vans" }
  | { kind: "confirm"; van: TeamVan }
  | { kind: "edit" }
  | { kind: "cancel" }
  | { kind: "report" }
  | { kind: "done"; text: string };

/**
 * A shift on the Board, in a sheet from the bottom: where it stands (van
 * check with its photos, clock), call or WhatsApp the driver, change the van,
 * change or cancel the shift, mark a no-show and report an incident. Picking
 * a van planned for another shift at the team leader's depots swaps the two.
 */
export function ShiftSheet({
  shift: s,
  state,
  today,
  depot,
  depots,
  days,
  me,
  onClose,
}: {
  shift: TeamShift;
  state: ShiftState;
  today: string;
  depot: TeamDepot | null;
  depots: TeamDepot[];
  /** The days a shift can move to (today or later in the week shown). */
  days: string[];
  /** The team leader's driver id. */
  me: string;
  onClose: () => void;
}) {
  const tAll = useT("team");
  const t = tAll.sheet;
  const tb = tAll.board;
  const tv = tAll.vans;
  const f = useFormat();
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: "details" });
  const [vans, setVans] = useState<TeamVan[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lock = vanLock(s, today);
  const edit = editLock(s, today);
  const noShow = noShowAction(s, today);
  const phone = e164(s.phone);
  const look = STATE_LOOK[state];
  const when = <DotLine parts={[capFirst(f.weekdayDay(s.day)), s.startsAt ? (s.endsAt ? `${s.startsAt} – ${s.endsAt}` : s.startsAt) : null, depot ? <DepotTag depot={depot} size={12} /> : null, s.route ? tb.route(s.route) : null]} />;
  const photos = s.check?.id ? s.check.photos : [];
  const go = (next: Step) => {
    setError(null);
    setStep(next);
  };
  const details = () => go({ kind: "details" });

  async function openVans() {
    go({ kind: "vans" });
    if (vans) return;
    const { data, error: err } = await createDriverBrowserClient().rpc("voorman_vans", { day: s.day });
    if (err || !data) {
      setError(tv.errors.generic);
      setVans([]);
      return;
    }
    setVans(parseVans(data as Parameters<typeof parseVans>[0]));
  }

  async function save(van: TeamVan) {
    setBusy(true);
    setError(null);
    const { data, error: err } = await createDriverBrowserClient().rpc("voorman_set_van", { shift: s.id, vehicle: van.id });
    setBusy(false);
    if (err) {
      setError(errorText(err.message, tv.errors));
      return;
    }
    const swappedWith = (data as { swapped_with: string | null } | null)?.swapped_with ?? null;
    go({ kind: "done", text: swappedWith ? tv.swapped(swappedWith) : tv.changed(showPlate(van.plate)) });
    router.refresh();
  }

  /** Cancel the shift, or mark (undo) a no-show. */
  async function act(what: "cancel" | "mark" | "undo") {
    setBusy(true);
    setError(null);
    const supabase = createDriverBrowserClient();
    const { error: err } =
      what === "cancel" ? await supabase.rpc("voorman_shift_cancel", { shift: s.id }) : await supabase.rpc("voorman_shift_no_show", { shift: s.id, no_show: what === "mark" });
    setBusy(false);
    if (err) {
      setError(tAll.form.errors[shiftErrorKey(err.message, err.details)]);
      return;
    }
    go({ kind: "done", text: what === "cancel" ? t.cancelled : what === "mark" ? t.noShowDone : t.noShowUndone });
    router.refresh();
  }

  return (
    <Sheet labelledBy="team-sheet-title" busy={busy} onClose={onClose}>
      {(close) => {
        const head = (title: string, back?: () => void) => (
          <SheetHead id="team-sheet-title" title={title} busy={busy} backLabel={tv.back} closeLabel={t.close} onBack={back} onClose={close} />
        );
        return (
          <>
            {step.kind === "details" && (
              <>
                {head(s.driver)}
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ ...badge, background: look.bg, color: look.fg }}>{tb.states[state]}</span>
                  <span style={{ fontSize: 13, color: "var(--muted)" }}>{when}</span>
                </div>

                <div className="drv-scroll" style={{ overflowY: "auto", maxHeight: "62dvh", display: "flex", flexDirection: "column", gap: 12, margin: "0 -4px", padding: "0 4px" }}>
                  <div style={{ borderRadius: 18, background: "var(--field)", padding: "0 4px" }}>
                    <Row label={t.van} last={false}>
                      {s.vehicle ? <span style={{ font: `600 14px ${F.mono}` }}>{showPlate(s.vehicle)}</span> : <span style={{ color: "var(--warn)" }}>{tb.noVan}</span>}
                    </Row>
                    <Row label={t.check} last={false}>
                      {!s.check ? (
                        <span style={{ color: "var(--muted)" }}>{t.checkNone}</span>
                      ) : (
                        <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
                          <span>{s.check.doneAt ? t.checkDone(nlClock(s.check.doneAt)) : t.checkBusy}</span>
                          {!s.check.matched && <span style={{ fontSize: 12, color: "var(--warn)", fontWeight: 600 }}>{t.checkOtherVan(showPlate(s.check.plate))}</span>}
                          {s.check.damage && <span style={{ fontSize: 12, color: "var(--warn)", fontWeight: 600 }}>{t.checkDamage}</span>}
                          {/* Finished without the damage question: only the QR scan today (Settings → Van check). */}
                          {s.check.doneAt && s.check.damage == null && <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.checkQrOnly}</span>}
                        </span>
                      )}
                    </Row>
                    <Row label={t.clock} last={!s.note && !s.check?.damageNote}>
                      {!s.clock ? (
                        <span style={{ color: "var(--muted)" }}>{t.notClocked}</span>
                      ) : s.clock.out ? (
                        t.clockInOut(nlClock(s.clock.in), nlClock(s.clock.out))
                      ) : (
                        t.clockIn(nlClock(s.clock.in))
                      )}
                    </Row>
                    {s.check?.damageNote && (
                      <Row label={t.damageNote} last={!s.note}>
                        <span style={{ fontWeight: 500, whiteSpace: "pre-wrap" }}>{s.check.damageNote}</span>
                      </Row>
                    )}
                    {s.note && (
                      <Row label={t.note} last>
                        <span style={{ fontWeight: 500, whiteSpace: "pre-wrap" }}>{s.note}</span>
                      </Row>
                    )}
                  </div>

                  {photos.length > 0 && s.check?.id && (
                    <section aria-label={t.photos}>
                      <h3 style={{ margin: "0 4px 6px", font: `500 11px ${F.mono}`, letterSpacing: ".1em", color: "var(--muted)" }}>{t.photos.toUpperCase()}</h3>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
                        {photos.map((k) => {
                          const name = t.photoKinds[k] ?? k;
                          const url = checkPhotoUrl(s.check!.id!, k);
                          return (
                            <a key={k} href={url} target="_blank" rel="noopener noreferrer" aria-label={t.photo(name)} style={{ position: "relative", display: "block", aspectRatio: "4 / 3", borderRadius: 12, overflow: "hidden", background: "var(--field)" }}>
                              {/* eslint-disable-next-line @next/next/no-img-element -- a private photo through our own route */}
                              <img src={url} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                              <span style={{ position: "absolute", left: 4, bottom: 4, padding: "1px 6px", borderRadius: 6, background: "rgba(0,0,0,.55)", color: "#fff", fontSize: 10.5, fontWeight: 600 }}>{name}</span>
                            </a>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {phone && !s.mine && (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                      <a href={`https://wa.me/${phone.slice(1)}`} target="_blank" rel="noopener noreferrer" className="drv-btn2 press" style={{ height: 48 }}>
                        <Ic d={D.whatsapp} size={18} />
                        {t.whatsapp}
                      </a>
                      <a href={`tel:${phone}`} className="drv-btn2 press" style={{ height: 48 }}>
                        <Ic d={D.phone} size={18} />
                        {t.call}
                      </a>
                    </div>
                  )}
                </div>

                {error && <ErrorLine text={error} />}
                {lock ? (
                  <p style={{ ...muted, fontSize: 13, padding: "0 4px" }}>{t.locks[lock]}</p>
                ) : (
                  <>
                    <button type="button" className="drv-cta press" onClick={() => void openVans()}>
                      <Ic d={D.van} size={19} />
                      {t.changeVan}
                    </button>
                    {edit ? (
                      <p style={{ ...muted, fontSize: 13, padding: "0 4px" }}>{t.locks[edit]}</p>
                    ) : (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                        <button type="button" className="drv-btn2 press" onClick={() => go({ kind: "edit" })}>
                          <Ic d={D.edit} size={17} />
                          {t.edit}
                        </button>
                        <button type="button" className="drv-btn2 press" onClick={() => go({ kind: "cancel" })} style={{ color: "var(--crit)" }}>
                          <Ic d={D.close} size={17} />
                          {t.cancel}
                        </button>
                      </div>
                    )}
                  </>
                )}
                {noShow && (
                  <button type="button" className="drv-btn2 press" disabled={busy} onClick={() => void act(noShow)}>
                    {noShow === "mark" ? t.noShow : t.undoNoShow}
                  </button>
                )}
                <button type="button" className="drv-btn2 press" onClick={() => go({ kind: "report" })}>
                  <Ic d={D.warn} size={17} />
                  {t.report}
                </button>
              </>
            )}

            {step.kind === "vans" && (
              <>
                {head(tv.title, details)}
                <p style={{ ...muted, fontSize: 13, marginTop: -6 }}>{tv.for(s.driver, f.weekdayDay(s.day))}</p>
                <label style={{ position: "relative", display: "block" }}>
                  <span className="sr-only-tc">{tv.search}</span>
                  <Ic d={D.search} size={17} style={{ position: "absolute", left: 13, top: 15, color: "var(--muted)" }} />
                  <input
                    type="search"
                    inputMode="search"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    placeholder={tv.search}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    style={{ ...field, paddingLeft: 38 }}
                  />
                </label>
                {error && <ErrorLine text={error} />}
                <VanList vans={vans} query={query} current={s.vehicleId} onPick={(van) => go({ kind: "confirm", van })} />
              </>
            )}

            {step.kind === "confirm" && (
              <>
                {head(step.van.planned ? tv.askSwap(showPlate(step.van.plate), step.van.planned.driver) : tv.askChange(showPlate(step.van.plate)), () => go({ kind: "vans" }))}
                <p style={{ ...muted, fontSize: 14 }}>
                  {step.van.planned
                    ? s.vehicle
                      ? tv.swapBody(showPlate(s.vehicle), showPlate(step.van.plate), step.van.planned.driver)
                      : tv.swapBodyNoVan(showPlate(step.van.plate), step.van.planned.driver)
                    : tv.changeBody}
                </p>
                {s.check && s.check.plate !== step.van.plate && <p style={{ ...muted, fontSize: 13 }}>{tv.checkedNote(showPlate(s.check.plate))}</p>}
                {error && <ErrorLine text={error} />}
                <button type="button" className="drv-cta press" disabled={busy} onClick={() => void save(step.van)}>
                  {busy ? tv.saving : step.van.planned ? tv.confirmSwap : tv.confirm}
                </button>
                <button type="button" className="drv-btn2 press" disabled={busy} onClick={() => go({ kind: "vans" })}>
                  {tv.back}
                </button>
              </>
            )}

            {step.kind === "edit" && (
              <ShiftForm
                shift={s}
                startDay={s.day}
                startDepot={s.depotId}
                days={days}
                depots={depots}
                times={null}
                onBusy={setBusy}
                onSaved={(text) => go({ kind: "done", text })}
                onBack={details}
                onClose={close}
              />
            )}

            {step.kind === "cancel" && (
              <>
                {head(t.cancelAsk(s.driver, f.weekdayDay(s.day)), details)}
                <p style={{ ...muted, fontSize: 14 }}>{t.cancelBody(s.driver.split(" ")[0] || s.driver)}</p>
                {error && <ErrorLine text={error} />}
                <button type="button" className="drv-cta press" disabled={busy} onClick={() => void act("cancel")} style={{ background: "var(--crit)", color: "#fff" }}>
                  {busy ? tv.saving : t.cancelConfirm}
                </button>
                <button type="button" className="drv-btn2 press" disabled={busy} onClick={details}>
                  {t.keep}
                </button>
              </>
            )}

            {step.kind === "report" && (
              <IncidentForm
                me={me}
                today={today}
                depots={depots}
                startDepot={s.depotId}
                startKind={s.status === "no_show" || state === "missed" ? "no_show" : "damage"}
                vehicle={s.vehicleId && s.vehicle ? { id: s.vehicleId, plate: s.vehicle } : null}
                driver={{ id: s.driverId, name: s.driver }}
                vans={[]}
                onBusy={setBusy}
                onSaved={(text) => go({ kind: "done", text })}
                onBack={details}
                onClose={close}
              />
            )}

            {step.kind === "done" && (
              <>
                {head(s.driver)}
                <DoneLine text={step.text} />
                <button type="button" className="drv-btn2 press" onClick={close}>
                  {t.close}
                </button>
              </>
            )}
          </>
        );
      }}
    </Sheet>
  );
}

/** The vans to pick from: free ones, then those planned at the team leader's depots (a swap), then the ones in use elsewhere (not pickable). */
function VanList({ vans, query, current, onPick }: { vans: TeamVan[] | null; query: string; current: string | null; onPick: (van: TeamVan) => void }) {
  const tv = useT("team").vans;
  if (!vans) return <p style={{ ...muted, fontSize: 14, padding: "8px 4px" }}>{tv.loading}</p>;
  const q = query.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const words = query.trim().toLowerCase();
  const match = (v: TeamVan) => !q || v.plate.includes(q) || (!!words && !!v.label?.toLowerCase().includes(words));
  const list = vans.filter(match);
  const now = list.filter((v) => v.id === current);
  const free = list.filter((v) => v.id !== current && !v.planned);
  const swap = list.filter((v) => v.id !== current && v.planned?.mine);
  const elsewhere = list.filter((v) => v.id !== current && v.planned && !v.planned.mine);
  if (list.length === 0) return <p style={{ ...muted, fontSize: 14, padding: "8px 4px" }}>{tv.none}</p>;

  const group = (title: string | null, items: TeamVan[], pickable: boolean, sub: (v: TeamVan) => string | null, tag?: string) =>
    items.length > 0 && (
      <section key={title ?? "now"} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {title && <h3 style={{ margin: "6px 4px 2px", font: `500 11px ${F.mono}`, letterSpacing: ".1em", color: "var(--muted)" }}>{title.toUpperCase()}</h3>}
        <ul style={{ margin: 0, padding: 0, listStyle: "none", borderRadius: 16, background: "var(--field)", overflow: "hidden" }}>
          {items.map((v, i) => (
            <li key={v.id} style={{ borderTop: i ? "1px solid var(--row-line)" : 0 }}>
              <button
                type="button"
                disabled={!pickable}
                onClick={() => onPick(v)}
                className="press"
                style={{
                  width: "100%",
                  minHeight: 54,
                  padding: "8px 12px",
                  border: 0,
                  background: "transparent",
                  color: "var(--text)",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  textAlign: "left",
                  font: "inherit",
                  cursor: pickable ? "pointer" : "default",
                  opacity: pickable || tag ? 1 : 0.5,
                }}
              >
                <span style={{ font: `700 15px ${F.mono}`, letterSpacing: ".02em", flex: "none" }}>{showPlate(v.plate)}</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {sub(v) ?? v.label ?? ""}
                </span>
                {tag ? (
                  <span style={{ ...badge, fontSize: 11, padding: "3px 8px", background: "#063A1F", color: "#D4F25A" }}>{tag}</span>
                ) : pickable ? (
                  <Ic d={v.planned ? D.swap : D.right} size={17} style={{ color: "var(--muted)" }} />
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

  const plannedLine = (v: TeamVan) => (v.planned ? tv.planned(v.planned.driver, v.planned.route) : null);
  return (
    <div className="drv-scroll" style={{ display: "flex", flexDirection: "column", gap: 8, overflowY: "auto", maxHeight: "52dvh", margin: "0 -4px", padding: "0 4px" }}>
      {group(null, now, false, () => null, tv.current)}
      {group(tv.free, free, true, () => null)}
      {group(tv.swap, swap, true, plannedLine)}
      {group(tv.elsewhere, elsewhere, false, plannedLine)}
    </div>
  );
}

function Row({ label, last, children }: { label: string; last: boolean; children: ReactNode }) {
  return (
    <div style={{ ...row(last), alignItems: "center" }}>
      <span style={{ color: "var(--muted)", flex: "none" }}>{label}</span>
      <span style={{ fontWeight: 600, textAlign: "right", minWidth: 0 }}>{children}</span>
    </div>
  );
}

/** The database's refusal (voorman_set_van) in the team leader's words. */
function errorText(message: string, e: Messages<"team">["vans"]["errors"]): string {
  if (/own shift/i.test(message)) return e.mine;
  if (/Shift not found|no longer be changed/i.test(message)) return e.gone;
  if (/day has passed/i.test(message)) return e.past;
  if (/not published/i.test(message)) return e.notPublished;
  if (/clocked in/i.test(message)) return e.clocked;
  if (/another depot/i.test(message)) return e.elsewhere;
  if (/already in use/i.test(message)) return e.inUse;
  if (/Unknown van/i.test(message)) return e.unknownVan;
  return e.generic;
}
