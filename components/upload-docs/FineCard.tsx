"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect } from "react";
import { DateField } from "@/components/DateField";
import { Icon, ICONS } from "@/components/Icon";
import { Field, Grid, Notice, TextInput, card as cardStyle, primaryBtn, secondaryBtn, spinner } from "@/components/new-driver/ui";
import { eur, parseNum } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { colTitle, Thumbs, type ScanFile } from "./DocCard";
import { DriverPicker } from "./DriverPicker";
import { fineLookupKey, fineMissing, type FineItem } from "./state";

/**
 * A traffic or parking fine read from the upload: what it says (editable),
 * the van its plate belongs to, and who had that van on the day. Correcting
 * the plate, date or time looks the driver up again.
 */
export function FineCard({
  fine,
  index,
  scans,
  drivers,
  canSave,
  adminFee,
  disabled,
  onChange,
  onLookup,
  onConfirm,
  onSkip,
  onUndo,
}: {
  fine: FineItem;
  index: number;
  scans: Record<string, ScanFile>;
  drivers: { id: string; name: string; employment: string }[];
  canSave: boolean;
  /** The administration fee the fine gets when saved; null when unknown. */
  adminFee: number | null;
  disabled: boolean;
  onChange: (patch: Partial<FineItem>) => void;
  onLookup: () => void;
  onConfirm: () => void;
  onSkip: () => void;
  onUndo: () => void;
}) {
  const tu = useT("upload");
  const t = tu.fine;
  const tc = useT("common");
  const f = useFormat();
  const amount = parseNum(fine.amount);
  const title = amount && amount > 0 ? `${t.title} · ${eur(amount, 2)}` : t.title;

  // A corrected plate, date or time: look the van and its driver up again once typing stops.
  const key = fineLookupKey(fine);
  const stale = fine.status === "open" && key !== fine.lookedUp;
  useEffect(() => {
    if (!stale) return;
    const id = setTimeout(onLookup, 600);
    return () => clearTimeout(id);
    // onLookup is a new function every render; the key is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, stale]);

  if (fine.status === "saved" || fine.status === "skipped") {
    const done = fine.status === "saved";
    return (
      <div style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: 6, padding: "10px 14px", opacity: done ? 1 : 0.7 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Thumbs paths={fine.scans} scans={scans} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontWeight: 600 }}>{title}</span>
            <span style={{ display: "block", fontSize: 12, color: done ? "var(--ok)" : "var(--muted)" }}>
              {done ? t.savedTo(fine.savedTo ?? "") : t.skipped}
            </span>
          </span>
          {done ? (
            <span
              style={{
                width: 28,
                height: 28,
                borderRadius: 99,
                display: "grid",
                placeItems: "center",
                background: "var(--ok-bg)",
                color: "var(--ok)",
              }}
            >
              <Icon d={ICONS.check} size={15} strokeWidth={2.6} />
            </span>
          ) : (
            <button type="button" onClick={onUndo} style={{ ...secondaryBtn, height: 32 }}>
              {tc.undo}
            </button>
          )}
        </div>
        {fine.warnings.map((w) => (
          <div key={w} role="alert" style={{ fontSize: 12, color: "var(--warn)" }}>
            {w}
          </div>
        ))}
      </div>
    );
  }

  const saving = fine.status === "saving";
  const lock = disabled || saving;
  const missing = fineMissing(fine, canSave);
  const ready = missing === null && !stale;
  const badTime = !!fine.occurredAt && !/^([01]\d|2[0-3]):[0-5]\d$/.test(fine.occurredAt);
  const badAmount = !!fine.amount.trim() && (amount === null || amount <= 0);
  const day = fine.occurredOn ? f.date(fine.occurredOn) : "";
  const v = fine.vehicle;

  return (
    <section
      aria-label={t.aria(index + 1)}
      style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: 14, borderColor: fine.error ? "var(--crit-line)" : undefined }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Thumbs paths={fine.scans} scans={scans} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", font: `700 15px ${F.display}` }}>{title}</span>
          <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>
            {[fine.issuer, fine.reference && t.number(fine.reference), tu.card.files(fine.scans.length)].filter(Boolean).join(" · ")}
          </span>
        </span>
      </div>

      {fine.notes && <Notice tone="info">{fine.notes}</Notice>}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 18 }}>
        {/* What the fine says */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={colTitle}>{t.fine}</span>
          <Grid>
            <Field label={t.plate} span={2}>
              <TextInput value={fine.plate} onChange={(x) => onChange({ plate: x.toUpperCase() })} disabled={lock} mono />
            </Field>
            <Field label={t.reference} span={4}>
              <TextInput value={fine.reference} onChange={(x) => onChange({ reference: x })} disabled={lock} mono />
            </Field>
            <Field label={t.date} span={3}>
              <DateField value={fine.occurredOn} onChange={(x) => onChange({ occurredOn: x })} disabled={lock} ariaLabel={t.date} />
            </Field>
            <Field label={t.time} span={3} error={badTime ? t.timeFormat : null}>
              <TextInput value={fine.occurredAt} onChange={(x) => onChange({ occurredAt: x })} disabled={lock} placeholder="14:05" mono />
            </Field>
            <Field label={t.amount} span={3} error={badAmount ? t.amountFormat : null}>
              <TextInput value={fine.amount} onChange={(x) => onChange({ amount: x })} disabled={lock} inputMode="decimal" mono />
            </Field>
            <Field label={t.dueOn} span={3}>
              <DateField value={fine.dueOn} onChange={(x) => onChange({ dueOn: x })} disabled={lock} ariaLabel={t.dueOn} />
            </Field>
            <Field label={t.description} span={6}>
              <TextInput value={fine.description} onChange={(x) => onChange({ description: x })} disabled={lock} />
            </Field>
            <Field label={t.location} span={6}>
              <TextInput value={fine.location} onChange={(x) => onChange({ location: x })} disabled={lock} />
            </Field>
          </Grid>
          {!!adminFee && amount !== null && amount > 0 && (
            <div style={{ fontSize: 12.5, color: "var(--text2)", padding: "8px 10px", borderRadius: 10, background: "var(--head)" }}>
              {t.withFee(eur(amount, 2), eur(adminFee, 2), eur(Math.round((amount + adminFee) * 100) / 100, 2))}
            </div>
          )}
        </div>

        {/* The van and who drove it */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={colTitle}>{t.vanAndDriver}</span>
          {v ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "8px 10px",
                borderRadius: 12,
                border: "1px solid var(--line)",
                background: "var(--field)",
              }}
            >
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 10,
                  flex: "none",
                  display: "grid",
                  placeItems: "center",
                  background: "var(--chip)",
                }}
              >
                <Icon d={ICONS.fleet} size={16} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", font: `600 13px ${F.mono}` }}>{v.plate}</span>
                <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{v.label ? t.inFleetAs(v.label) : t.inFleet}</span>
              </span>
            </div>
          ) : (
            !fine.looking && !stale && <Notice tone="warn">{fine.plate.trim() ? t.noVehicle(fine.plate.trim()) : t.noPlate}</Notice>
          )}
          {(fine.looking || stale) && (
            <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--muted)" }}>
              <span className="spin" aria-hidden="true" style={spinner} />
              {t.looking}
            </span>
          )}
          {v && !fine.looking && !stale && fine.candidates.length === 0 && (
            <Notice tone="warn">{fine.occurredOn ? t.nobodyOnDay(v.plate, day) : t.noDate}</Notice>
          )}
          {fine.confidence === "medium" && fine.candidates.length > 1 && !fine.byHand && (
            <Notice tone="warn">{t.several(fine.candidates.length)}</Notice>
          )}
          <DriverPicker
            drivers={drivers}
            candidates={fine.candidates}
            value={fine.driverId}
            confidence={fine.confidence}
            onChange={(id) => onChange({ driverId: id, byHand: true })}
            disabled={lock}
            noMatchText={t.pickByHand}
          />
          {!canSave && <Notice tone="warn">{t.notAllowed}</Notice>}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, borderTop: "1px solid var(--row-line)", paddingTop: 12 }}>
        <span role={fine.error ? "alert" : undefined} style={{ flex: 1, fontSize: 13, color: fine.error ? "var(--crit)" : "var(--muted)" }}>
          {fine.error ?? (missing ? tu.fineMissing[missing] : "")}
        </span>
        <button type="button" onClick={onSkip} disabled={lock} style={secondaryBtn}>
          {tu.card.skip}
        </button>
        <button
          type="button"
          onClick={(e) => e.detail <= 1 && onConfirm()}
          disabled={lock || !ready}
          style={{ ...primaryBtn, opacity: ready && !lock ? 1 : 0.5, cursor: ready && !lock ? "pointer" : "default" }}
        >
          {saving && <span className="spin" aria-hidden="true" style={{ ...spinner, borderTopColor: "#fff" }} />}
          {saving ? tc.saving : t.confirm}
        </button>
      </div>
    </section>
  );
}
