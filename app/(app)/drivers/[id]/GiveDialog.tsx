"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { Checkbox } from "@/components/Choice";
import { DateField } from "@/components/DateField";
import { ICONS, Icon } from "@/components/Icon";
import { Select } from "@/components/Select";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { giveFuelCard, giveVan } from "../../fleet/actions";

export type VanOption = { id: string; plate: string; model: string | null; inUse: boolean; holder: string | null };
export type CardOption = { id: string; name: string; returned: boolean; driverId: string | null; holder: string | null };
/** What the dialog is for: a van or a card, from now on ("give") or a period from old records ("earlier"). */
export type GiveTarget = { kind: "van" | "card"; mode: "give" | "earlier" } | null;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The driver profile's Give a van / Give a fuel card, and Add earlier van /
 * card. Giving ends whoever had it (and, for a van, the driver's other van) the
 * day before; an earlier period changes nothing else and may not overlap
 * another (the server checks).
 */
export function GiveDialog({
  target,
  driverId,
  vans,
  cards,
  today,
  onClose,
}: {
  target: GiveTarget;
  driverId: string;
  vans: VanOption[];
  cards: CardOption[];
  today: string;
  onClose: () => void;
}) {
  const tm = useT("driver").manage;
  const tv = tm.van;
  const tc = tm.card;
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [saving, startSave] = useTransition();
  const [pickedId, setPickedId] = useState("");
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState("");
  const [route, setRoute] = useState("");
  const [moveFillUps, setMoveFillUps] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Each opening starts afresh.
  const key = target ? `${target.kind}-${target.mode}` : null;
  const [openFor, setOpenFor] = useState(key);
  if (key !== openFor) {
    setOpenFor(key);
    if (target) {
      setPickedId("");
      setStartsOn(target.mode === "give" ? today : "");
      setEndsOn("");
      setRoute("");
      setMoveFillUps(true);
      setError(null);
    }
  }

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (target && !d.open) d.showModal();
    else if (!target && d.open) d.close();
  }, [target]);

  const isVan = target?.kind === "van";
  const earlier = target?.mode === "earlier";
  const t = isVan ? tv : tc;

  // Giving offers what is in use now; an earlier period may be with anything the fleet ever had.
  const options = isVan
    ? vans
        .filter((v) => earlier || v.inUse)
        .map((v) => ({
          value: v.id,
          label: [v.plate, v.model, v.holder && tv.withDriver(v.holder)].filter(Boolean).join(" · "),
          group: !v.inUse ? tv.groupOld : v.holder ? tv.groupInUse : tv.groupFree,
          name: v.plate,
          order: !v.inUse ? 2 : v.holder ? 1 : 0,
        }))
    : cards
        .filter((c) => earlier || (!c.returned && c.driverId !== driverId))
        .map((c) => ({
          value: c.id,
          label: [c.name, c.holder && tc.withDriver(c.holder)].filter(Boolean).join(" · "),
          group: c.returned ? tc.groupReturned : c.holder ? tc.groupInUse : tc.groupFree,
          name: c.name,
          order: c.returned ? 2 : c.holder ? 1 : 0,
        }));
  options.sort((a, b) => a.order - b.order);
  const picked = options.find((o) => o.value === pickedId) ?? null;
  const ready = !!picked && DAY.test(startsOn) && (!earlier || (DAY.test(endsOn) && endsOn >= startsOn));

  function save() {
    if (!target || !picked || !ready) return;
    setError(null);
    startSave(async () => {
      const until = earlier ? endsOn : null;
      const failed = { ok: false as const, error: t.couldNotSave };
      if (isVan) {
        const res = await giveVan({ driverId, vehicleId: picked.value, startsOn, endsOn: until, route: route.trim() || null }).catch(
          () => failed,
        );
        if (!res.ok) return setError(res.error);
        toast({ text: earlier ? tv.added(picked.name) : tv.given(picked.name, res.ended) });
      } else {
        const res = await giveFuelCard({ driverId, cardId: picked.value, startsOn, endsOn: until, moveFillUps }).catch(() => failed);
        if (!res.ok) return setError(res.error);
        toast({ text: earlier ? tc.added(picked.name, res.moved) : tc.given(picked.name, res.moved) });
      }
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
        width: "min(540px, calc(100vw - 32px))",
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
          <div style={{ padding: "24px 24px 18px", display: "grid", gap: 16 }}>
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
                <Icon d={isVan ? ICONS.fleet : ICONS.bank} size={20} />
              </span>
              <div style={{ minWidth: 0 }}>
                <h2 id={titleId} style={{ margin: "2px 0 6px", font: `700 18px ${F.display}`, letterSpacing: "-.015em" }}>
                  {earlier ? t.earlierTitle : t.title}
                </h2>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--muted)" }}>{earlier ? t.earlierIntro : t.intro}</p>
              </div>
            </div>

            <Field label={isVan ? tv.vehicle : tc.card}>
              {options.length === 0 ? (
                <p style={muted}>{isVan ? tv.noVans : tc.noCards}</p>
              ) : (
                <Select
                  ariaLabel={isVan ? tv.vehicle : tc.card}
                  height={42}
                  value={pickedId}
                  placeholder={t.choose}
                  onChange={setPickedId}
                  options={options.map(({ value, label, group }) => ({ value, label, group }))}
                />
              )}
            </Field>

            <div style={{ display: "grid", gridTemplateColumns: earlier || isVan ? "1fr 1fr" : "1fr", gap: 12 }}>
              <Field label={t.from}>
                <DateField ariaLabel={t.from} value={startsOn} onChange={setStartsOn} />
              </Field>
              {earlier ? (
                <Field label={t.until}>
                  <DateField ariaLabel={t.until} value={endsOn} min={startsOn || undefined} onChange={setEndsOn} />
                </Field>
              ) : (
                isVan && (
                  <Field label={tv.route}>
                    <input
                      className="fld"
                      aria-label={tv.route}
                      maxLength={40}
                      value={route}
                      onChange={(e) => setRoute(e.target.value)}
                      style={{ height: 42 }}
                    />
                  </Field>
                )
              )}
            </div>
            {earlier && isVan && (
              <Field label={tv.route}>
                <input
                  className="fld"
                  aria-label={tv.route}
                  maxLength={40}
                  value={route}
                  onChange={(e) => setRoute(e.target.value)}
                  style={{ height: 42 }}
                />
              </Field>
            )}
            {!isVan && <Checkbox label={tc.moveFillUps} checked={moveFillUps} onChange={setMoveFillUps} />}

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
              {tv.cancel}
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
              {earlier ? t.add : t.give}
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
