"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type CSSProperties } from "react";
import { ICONS, Icon } from "@/components/Icon";
import { Select } from "@/components/Select";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { assignFuelCard, fuelCardMonths, type CardMonth } from "./actions";

type Card = { id: string; name: string; driverId: string | null };
type Props = {
  /** The cards to give to someone (one from a row's menu, or the ticked rows); null keeps the dialog closed. */
  cards: Card[] | null;
  drivers: { id: string; name: string }[];
  onClose: () => void;
};

/** Select values for "no one" and "leave the fill-ups": an empty value would show as nothing chosen. */
const NO_ONE = "none";
const LEAVE = "leave";

/** Months of fill-ups on several cards as one list: counts and totals added up. */
function merge(lists: CardMonth[][]): CardMonth[] {
  const by = new Map<string, CardMonth>();
  for (const m of lists.flat()) {
    const x = by.get(m.month);
    by.set(
      m.month,
      x
        ? {
            month: m.month,
            count: x.count + m.count,
            total: x.total + m.total,
            drivers: [...new Set([...x.drivers, ...m.drivers])],
            unlinked: x.unlinked + m.unlinked,
          }
        : m,
    );
  }
  return [...by.values()].sort((a, b) => b.month.localeCompare(a.month));
}

/**
 * Gives one or more fuel cards to a driver, or to no one. The cards' fill-ups
 * from a month on can go with them, so they come off the new driver's pay.
 */
export function AssignCardDialog({ cards, drivers, onClose }: Props) {
  const t = useT("fleet").cards.assign;
  const f = useFormat();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [saving, startSave] = useTransition();
  const [choice, setChoice] = useState(NO_ONE);
  const [months, setMonths] = useState<CardMonth[] | null | "error">(null);
  const [movesFrom, setMovesFrom] = useState(LEAVE);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (cards && !d.open) d.showModal();
    else if (!cards && d.open) d.close();
  }, [cards]);

  // The cards' common driver, if they all have the same one.
  const holders = [...new Set((cards ?? []).map((c) => c.driverId))];
  const holder = holders.length === 1 ? holders[0] : null;
  const card = cards?.length === 1 ? cards[0] : null;

  // Each opening starts from the cards' driver and looks up their fill-ups.
  const key = cards?.map((c) => c.id).join(",") ?? null;
  const [openFor, setOpenFor] = useState<string | null>(null);
  if (key !== openFor) {
    setOpenFor(key);
    setChoice(holder ?? NO_ONE);
    setMonths(null);
    setMovesFrom(LEAVE);
  }
  useEffect(() => {
    if (!cards) return;
    let live = true;
    Promise.all(cards.map((c) => fuelCardMonths(c.id)))
      .then((all) => {
        if (!live) return;
        if (all.some((res) => !res.ok)) return setMonths("error");
        const months = merge(all.map((res) => (res.ok ? res.months : [])));
        setMonths(months);
        // Fill-ups on cards nobody had belong to no one yet: they go with them unless changed.
        if (cards.every((c) => !c.driverId) && months.length) setMovesFrom(months[0].month);
      })
      .catch(() => live && setMonths("error"));
    return () => {
      live = false;
    };
  }, [cards]);

  const list = Array.isArray(months) ? months : [];
  /** The months from a month on: what moves when that month is picked. */
  const since = (m: string) => list.filter((x) => x.month >= m);
  const moving = movesFrom === LEAVE ? [] : since(movesFrom);
  const who = [...new Set(moving.flatMap((m) => m.drivers))].sort();
  const unlinked = moving.reduce((n, m) => n + m.unlinked, 0);
  const driverId = choice === NO_ONE ? null : choice;
  const driverName = drivers.find((d) => d.id === driverId)?.name ?? null;
  // Moving fill-ups to whoever they are charged to already changes nothing.
  const alreadyThere = driverId ? unlinked === 0 && who.every((w) => w === driverName) : who.length === 0;
  const changed = (cards ?? []).some((c) => c.driverId !== driverId) || (movesFrom !== LEAVE && moving.length > 0 && !alreadyThere);

  function save() {
    if (!cards) return;
    startSave(async () => {
      let moved = 0;
      let done = 0;
      for (const c of cards) {
        const res = await assignFuelCard({ cardId: c.id, driverId, movesFrom: movesFrom === LEAVE ? null : movesFrom }).catch(() => ({
          ok: false as const,
          error: t.couldNotSave,
        }));
        if (!res.ok) {
          toast({ text: done ? t.partly(done, cards.length, res.error) : res.error, tone: "crit" });
          if (done) router.refresh();
          return;
        }
        moved += res.moved;
        done++;
      }
      toast({ text: card ? t.saved(card.name, driverName, moved) : t.savedMany(cards.length, driverName, moved) });
      onClose();
      router.refresh();
    });
  }

  const btn: CSSProperties = { height: 40, padding: "0 16px", borderRadius: 12, font: `600 14px ${F.body}`, cursor: "pointer" };
  const label: CSSProperties = { fontSize: 12, color: "var(--text2)" };
  const note: CSSProperties = { margin: 0, fontSize: 12, lineHeight: 1.5, color: "var(--muted)" };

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
        width: "min(520px, calc(100vw - 32px))",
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
      {cards && (
        <>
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
                <Icon d={ICONS.user} size={20} />
              </span>
              <div style={{ minWidth: 0 }}>
                <h2 id={titleId} style={{ margin: "2px 0 6px", font: `700 18px ${F.display}`, letterSpacing: "-.015em" }}>
                  {card ? t.title(card.name) : t.titleMany(cards.length)}
                </h2>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--muted)" }}>{t.intro}</p>
              </div>
            </div>

            <div style={{ display: "grid", gap: 4 }}>
              <span style={label}>{t.driver}</span>
              <Select
                ariaLabel={t.driver}
                height={40}
                value={choice}
                onChange={setChoice}
                options={[{ value: NO_ONE, label: t.noOne }, ...drivers.map((d) => ({ value: d.id, label: d.name }))]}
              />
            </div>

            <div style={{ display: "grid", gap: 4 }}>
              <span style={label}>{card ? t.fillUps : t.fillUpsMany}</span>
              {months === null ? (
                <p style={note}>{t.loading}</p>
              ) : months === "error" ? (
                <p style={{ ...note, color: "var(--crit)" }}>{t.couldNotLoad}</p>
              ) : list.length === 0 ? (
                <p style={note}>{card ? t.none : t.noneMany}</p>
              ) : (
                <>
                  <Select
                    ariaLabel={card ? t.fillUps : t.fillUpsMany}
                    height={40}
                    value={movesFrom}
                    onChange={setMovesFrom}
                    options={[
                      { value: LEAVE, label: t.leave },
                      ...list.map((m) => {
                        const from = since(m.month);
                        return {
                          value: m.month,
                          label: t.from(
                            f.month(m.month.slice(0, 7)),
                            from.reduce((n, x) => n + x.count, 0),
                            f.eur(
                              from.reduce((s, x) => s + x.total, 0),
                              2,
                            ),
                          ),
                        };
                      }),
                    ]}
                  />
                  {movesFrom !== LEAVE && (
                    <p style={note}>
                      {t.now(who, unlinked)} {t.fromNote}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, padding: "0 24px 22px" }}>
            <button
              type="button"
              className="btn2"
              onClick={onClose}
              style={{ ...btn, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)" }}
            >
              {t.cancel}
            </button>
            <button
              type="button"
              className="btnl"
              onClick={save}
              disabled={saving || !changed}
              style={{
                ...btn,
                border: 0,
                background: "var(--btn)",
                color: "#FFFFFF",
                opacity: saving || !changed ? 0.5 : 1,
                cursor: saving || !changed ? "default" : "pointer",
              }}
            >
              {t.save}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
