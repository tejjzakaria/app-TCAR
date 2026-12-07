"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { DateField } from "@/components/DateField";
import { ICONS, Icon } from "@/components/Icon";
import { Select } from "@/components/Select";
import { addDays, todayIso } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { addPlacement, changePlacement, placementDepots, type DepotChoice } from "./actions";

/** The placement a change starts from. */
export type PlacementRef = {
  id: string;
  driverId: string;
  driverName: string;
  depotId: string;
  partnerId: string | null;
  /** "Partner · City" */
  place: string;
  startsOn: string;
  endsOn: string | null;
  contract: string;
  route: string | null;
  partnerRef: string | null;
};

/** What the dialog is open for; null keeps it closed. */
export type PlacementTarget =
  { mode: "change"; from: PlacementRef } | { mode: "add"; driverId: string; driverName: string; contract?: string } | null;

/** Select value for "no depot chosen yet": an empty value would show as nothing chosen. */
const NO_DEPOT = "none";
const CONTRACTS = ["Agency", "Fixed-term"] as const;
type Contract = (typeof CONTRACTS)[number];
const asContract = (v: string | undefined): Contract => (v === "Fixed-term" ? "Fixed-term" : "Agency");

const placeOf = (d: DepotChoice) => `${d.partner} · ${d.city}`;

/**
 * Changes a driver's placement (the current one ends the day before the new
 * one starts; both stay in the history) or adds another one next to it.
 */
export function PlacementDialog({ target, onClose }: { target: PlacementTarget; onClose: () => void }) {
  const t = useT("placements").dialog;
  const f = useFormat();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [saving, startSave] = useTransition();
  const [depots, setDepots] = useState<DepotChoice[] | null | "error">(null);
  const [depot, setDepot] = useState(NO_DEPOT);
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [contract, setContract] = useState<Contract>("Agency");
  const [route, setRoute] = useState("");
  const [partnerRef, setPartnerRef] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** Route or partner ID typed in by hand: picking a depot leaves them alone. */
  const [typed, setTyped] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (target && !d.open) d.showModal();
    else if (!target && d.open) d.close();
  }, [target]);

  const from = target?.mode === "change" ? target.from : null;
  const today = todayIso();
  // A move starts after the old placement's first day, and at the latest the day after its last.
  const minStart = from ? addDays(from.startsOn, 1) : undefined;
  const maxStart = from?.endsOn ? addDays(from.endsOn, 1) : undefined;

  // Each opening starts from the placement it was opened for.
  const [openFor, setOpenFor] = useState<PlacementTarget>(null);
  if (target !== openFor) {
    setOpenFor(target);
    setDepot(NO_DEPOT);
    setStartsOn(minStart && minStart > today ? minStart : maxStart && maxStart < today ? maxStart : today);
    setEndsOn("");
    setContract(asContract(from?.contract ?? (target?.mode === "add" ? target.contract : undefined)));
    setRoute(from?.route ?? "");
    setPartnerRef(from?.partnerRef ?? "");
    setNote("");
    setTyped(false);
    setError(null);
  }

  useEffect(() => {
    if (!target) return;
    let live = true;
    placementDepots()
      .then((res) => live && setDepots(res.ok ? res.depots : "error"))
      .catch(() => live && setDepots("error"));
    return () => {
      live = false;
    };
  }, [target]);

  const list = Array.isArray(depots) ? depots : [];
  const chosen = list.find((d) => d.id === depot) ?? null;

  // Route and partner ID belong to a partner: they go with a move within the same
  // partner and start empty at another one (until typed in).
  const pickDepot = (id: string) => {
    setDepot(id);
    if (!from || typed) return;
    const same = list.find((d) => d.id === id)?.partnerId === from.partnerId;
    setRoute(same ? (from.route ?? "") : "");
    setPartnerRef(same ? (from.partnerRef ?? "") : "");
  };

  const startOk = startsOn !== "" && (!minStart || startsOn >= minStart) && (!maxStart || startsOn <= maxStart);
  const endOk = !endsOn || endsOn >= startsOn;
  const sameAsNow = !!from && depot === from.depotId && contract === asContract(from.contract);
  const ready = !!target && !!chosen && startOk && endOk && !sameAsNow && note.length <= 300;

  function save() {
    if (!target || !chosen || !ready) return;
    setError(null);
    startSave(async () => {
      const common = { depotId: chosen.id, startsOn, contractType: contract, route, partnerRef, note };
      const res = await (
        target.mode === "change"
          ? changePlacement({ ...common, fromId: target.from.id })
          : addPlacement({ ...common, driverId: target.driverId, endsOn: endsOn || null })
      ).catch(() => ({ ok: false as const, error: t.errors.couldNotReach }));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const name = target.mode === "change" ? target.from.driverName : target.driverName;
      toast({ text: target.mode === "change" ? t.changed(name, placeOf(chosen)) : t.added(name, placeOf(chosen)) });
      onClose();
      router.refresh();
    });
  }

  const btn: CSSProperties = { height: 40, padding: "0 16px", borderRadius: 12, font: `600 14px ${F.body}`, cursor: "pointer" };
  const muted: CSSProperties = { margin: 0, fontSize: 12, lineHeight: 1.5, color: "var(--muted)" };

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
      style={{
        width: "min(560px, calc(100vw - 32px))",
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
      {target && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div style={{ padding: "24px 24px 18px", display: "grid", gap: 14 }}>
            <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
              <span
                aria-hidden="true"
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 14,
                  flex: "none",
                  display: "grid",
                  placeItems: "center",
                  background: "var(--tint)",
                  color: "var(--green)",
                }}
              >
                <Icon d={from ? ICONS.arrowRight : ICONS.placements} size={20} />
              </span>
              <div style={{ minWidth: 0 }}>
                <h2 id={titleId} style={{ margin: "2px 0 6px", font: `700 18px ${F.display}`, letterSpacing: "-.015em" }}>
                  {from ? t.changeTitle(from.driverName) : t.addTitle(target.mode === "add" ? target.driverName : "")}
                </h2>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--muted)" }}>{from ? t.changeIntro : t.addIntro}</p>
              </div>
            </div>

            {from && (
              <div style={{ padding: "10px 12px", borderRadius: 12, background: "var(--chip)", fontSize: 13 }}>
                <div style={{ color: "var(--muted)", fontSize: 12 }}>{t.current}</div>
                <div style={{ fontWeight: 600 }}>{from.place}</div>
                <div style={{ color: "var(--text2)" }}>
                  {from.contract} · {t.since(f.date(from.startsOn))}
                  {from.endsOn ? ` · ${t.until(f.date(from.endsOn))}` : ""}
                </div>
              </div>
            )}

            <Field label={from ? t.newDepot : t.depot}>
              {depots === null ? (
                <p style={muted}>{t.loading}</p>
              ) : depots === "error" ? (
                <p style={{ ...muted, color: "var(--crit)" }}>{t.couldNotLoad}</p>
              ) : (
                <Select
                  ariaLabel={from ? t.newDepot : t.depot}
                  height={42}
                  value={depot}
                  onChange={pickDepot}
                  options={[
                    { value: NO_DEPOT, label: t.chooseDepot },
                    ...list.map((d) => ({ value: d.id, label: placeOf(d), group: d.partner })),
                  ]}
                />
              )}
            </Field>

            <div style={{ display: "grid", gridTemplateColumns: from ? "1fr 1fr" : "1fr 1fr 1fr", gap: 12 }}>
              <Field label={t.startsOn}>
                <DateField ariaLabel={t.startsOn} value={startsOn} min={minStart} max={maxStart} onChange={setStartsOn} />
              </Field>
              {!from && (
                <Field label={t.endsOn}>
                  <DateField ariaLabel={t.endsOn} value={endsOn} min={startsOn || undefined} onChange={setEndsOn} />
                </Field>
              )}
              <Field label={t.contract}>
                <Select
                  ariaLabel={t.contract}
                  height={42}
                  value={contract}
                  onChange={(v) => setContract(asContract(v))}
                  options={CONTRACTS.map((c) => ({ value: c, label: c }))}
                />
              </Field>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Field label={t.route}>
                <input
                  className="fld"
                  aria-label={t.route}
                  maxLength={40}
                  value={route}
                  onChange={(e) => {
                    setTyped(true);
                    setRoute(e.target.value);
                  }}
                  style={{ height: 42 }}
                />
              </Field>
              <Field label={t.partnerRef}>
                <input
                  className="fld"
                  aria-label={t.partnerRef}
                  maxLength={60}
                  value={partnerRef}
                  onChange={(e) => {
                    setTyped(true);
                    setPartnerRef(e.target.value);
                  }}
                  style={{ height: 42 }}
                />
              </Field>
            </div>

            <Field label={t.note}>
              <textarea
                className="fld"
                aria-label={t.note}
                rows={2}
                maxLength={300}
                placeholder={from ? t.notePlaceholderChange : t.notePlaceholderAdd}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                style={{ height: "auto", padding: "10px 12px", resize: "vertical", lineHeight: 1.45 }}
              />
            </Field>

            {from && chosen && startOk && !sameAsNow && (
              <p style={{ ...muted, color: "var(--text2)" }}>
                {t.summary(from.place, f.date(addDays(startsOn, -1)), placeOf(chosen), f.date(startsOn))}
              </p>
            )}
            {sameAsNow && <p style={muted}>{t.sameAsNow}</p>}
            {error && (
              <p role="alert" style={{ ...muted, color: "var(--crit)" }}>
                {error}
              </p>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, padding: "0 24px 22px" }}>
            <button
              type="button"
              className="btn2"
              onClick={onClose}
              disabled={saving}
              style={{ ...btn, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)" }}
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="btnl"
              disabled={saving || !ready}
              style={{
                ...btn,
                border: 0,
                background: "var(--btn)",
                color: "#FFFFFF",
                opacity: saving || !ready ? 0.5 : 1,
                cursor: saving || !ready ? "default" : "pointer",
              }}
            >
              {saving ? t.saving : from ? t.saveChange : t.saveAdd}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
      <span style={{ fontSize: 12, color: "var(--text2)" }}>{label}</span>
      {children}
    </div>
  );
}
