"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Checkbox, Segmented } from "@/components/Choice";
import { DateField } from "@/components/DateField";
import { Icon, ICONS } from "@/components/Icon";
import { Field, Grid, Notice, TextInput, card as cardStyle, primaryBtn, secondaryBtn, spinner } from "@/components/new-driver/ui";
import { Select } from "@/components/Select";
import { fmtDate, todayIso } from "@/lib/dates";
import { docLabel } from "@/lib/documents";
import { F } from "@/lib/fonts";
import { UPLOAD_DOC_KINDS, type DriverDocContext, type UploadDocKind } from "@/lib/upload-documents";
import { DriverPicker } from "./DriverPicker";
import { existingDoc, isOn, proposedChanges, readyToSave, type Card } from "./state";

export type ScanFile = { name: string; preview: string | null; pdf: boolean };

const IDENTITY: readonly string[] = ["Driving licence", "ID card", "Passport", "Residence permit", "BSN letter"];

export function DocCard({
  card,
  index,
  scans,
  driverCtx,
  drivers,
  partners,
  canPrivate,
  disabled,
  onChange,
  onConfirm,
  onSkip,
  onUndo,
  onAddNew,
}: {
  card: Card;
  index: number;
  scans: Record<string, ScanFile>;
  /** What the chosen driver has on file; undefined while it loads. */
  driverCtx: DriverDocContext | undefined;
  drivers: { id: string; name: string; employment: string }[];
  partners: { id: string; name: string }[];
  canPrivate: boolean;
  disabled: boolean;
  onChange: (patch: Partial<Card>) => void;
  onConfirm: () => void;
  onSkip: () => void;
  onUndo: () => void;
  onAddNew: () => void;
}) {
  const title = card.kind
    ? docLabel(
        card.kind === "Partner badge" ? "Partner badge" : card.kind,
        partners.find((p) => p.id === card.partnerId),
      )
    : "Unknown document";
  const thumbs = (
    <span style={{ display: "flex", gap: 6, flex: "none" }}>
      {card.scans.map((p) => {
        const s = scans[p];
        return s?.preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local blob preview, not a page image
          <img key={p} src={s.preview} alt={s.name} title={s.name} style={{ ...thumb, objectFit: "cover" }} />
        ) : (
          <span key={p} title={s?.name} style={{ ...thumb, font: `600 10px ${F.mono}` }}>
            {s?.pdf ? "PDF" : "IMG"}
          </span>
        );
      })}
    </span>
  );

  // Done or skipped: one line.
  if (card.status === "saved" || card.status === "skipped" || card.status === "newDriver") {
    const done = card.status !== "skipped";
    return (
      <div style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: 6, padding: "10px 14px", opacity: done ? 1 : 0.7 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {thumbs}
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontWeight: 600 }}>{title}</span>
            <span style={{ display: "block", fontSize: 12, color: done ? "var(--ok)" : "var(--muted)" }}>
              {card.status === "saved"
                ? `Saved to ${card.savedTo}`
                : card.status === "newDriver"
                  ? `Added with the new driver ${card.savedTo}`
                  : "Skipped: not saved"}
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
              Undo
            </button>
          )}
        </div>
        {card.warnings.map((w) => (
          <div key={w} role="alert" style={{ fontSize: 12, color: "var(--warn)" }}>
            {w}
          </div>
        ))}
      </div>
    );
  }

  const ctx = driverCtx && driverCtx.id === card.driverId ? driverCtx : undefined;
  const old = existingDoc(card, ctx);
  const { changes, warnings } = ctx ? proposedChanges(card, ctx, canPrivate) : { changes: [], warnings: [] };
  const ready = readyToSave(card, ctx);
  const saving = card.status === "saving";
  const lock = disabled || saving;
  const today = todayIso();
  const oldState = old
    ? !old.uploaded
      ? "marked missing"
      : old.expiresOn
        ? `${old.expiresOn < today ? "expired" : "valid until"} ${fmtDate(old.expiresOn)}`
        : "on file"
    : "";
  const isIdentity = card.kind ? IDENTITY.includes(card.kind) : false;
  const nameMismatch = ctx && card.holder.name && !card.candidates.some((c) => c.id === ctx.id);

  return (
    <section
      aria-label={`Document ${index + 1}: ${title}`}
      style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: 14, borderColor: card.error ? "var(--crit-line)" : undefined }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {thumbs}
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", font: `700 15px ${F.display}` }}>{title}</span>
          <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>
            {card.holder.name ? `Name on it: ${card.holder.name}` : "No name read"}
            {card.holder.dateOfBirth && ` · born ${fmtDate(card.holder.dateOfBirth)}`}
            {` · ${card.scans.length} file${card.scans.length === 1 ? "" : "s"}`}
          </span>
        </span>
      </div>

      {card.notes && <Notice tone="info">{card.notes}</Notice>}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 18 }}>
        {/* What the document is */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={colTitle}>DOCUMENT</span>
          <Grid>
            <Field label="Type" span={card.kind === "Partner badge" ? 3 : 6} as="div">
              <Select
                ariaLabel="Document type"
                placeholder="Choose the type…"
                options={UPLOAD_DOC_KINDS.map((k) => ({ value: k, label: k }))}
                value={card.kind ?? ""}
                onChange={(v) => onChange({ kind: v as UploadDocKind, replace: null })}
                disabled={lock}
                height={42}
              />
            </Field>
            {card.kind === "Partner badge" && (
              <Field label="Partner" span={3} as="div">
                <Select
                  ariaLabel="Partner"
                  placeholder="Choose…"
                  options={partners.map((p) => ({ value: p.id, label: p.name }))}
                  value={card.partnerId}
                  onChange={(v) => onChange({ partnerId: v, replace: null })}
                  disabled={lock}
                  height={42}
                />
              </Field>
            )}
            <Field label="Number" span={6} hint={isIdentity ? "Only the last 4 characters are saved." : undefined}>
              <TextInput value={card.number} onChange={(v) => onChange({ number: v })} disabled={lock} mono />
            </Field>
            <Field label="Issued on" span={3}>
              <DateField value={card.issuedOn} onChange={(v) => onChange({ issuedOn: v })} disabled={lock} ariaLabel="Issued on" />
            </Field>
            <Field
              label="Valid until"
              span={3}
              error={card.issuedOn && card.expiresOn && card.expiresOn < card.issuedOn ? "Before the issue date." : null}
            >
              <DateField value={card.expiresOn} onChange={(v) => onChange({ expiresOn: v })} disabled={lock} ariaLabel="Valid until" />
            </Field>
          </Grid>
        </div>

        {/* Whose it is, and what changes */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={colTitle}>DRIVER</span>
          <DriverPicker
            drivers={drivers}
            candidates={card.candidates}
            value={card.driverId}
            confidence={card.confidence}
            onChange={(id) => onChange({ driverId: id, replace: null, toggled: [] })}
            onAddNew={onAddNew}
            disabled={lock}
          />
          {card.driverId && !ctx && (
            <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--muted)" }}>
              <span className="spin" aria-hidden="true" style={spinner} />
              Looking at what this driver has on file…
            </span>
          )}
          {nameMismatch && (
            <Notice tone="warn">
              The name on the document ({card.holder.name}) does not match {ctx.name}. Check it is the right driver.
            </Notice>
          )}
          {warnings.map((w) => (
            <Notice key={w} tone="warn">
              {w}
            </Notice>
          ))}

          {old && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12, background: "var(--warn-bg)" }}>
              <span style={{ fontSize: 13, color: "var(--warn)" }}>
                <b>
                  {ctx?.name} already has {card.kind === "Partner badge" ? "this badge" : `a ${storedName(card.kind!)}`}
                </b>
                {": "}
                {[old.last4 && `•••• ${old.last4}`, old.reference, oldState].filter(Boolean).join(", ")}.
              </span>
              <Segmented
                label="What to do with the document on file"
                value={card.replace === null ? "" : card.replace ? "replace" : "keep"}
                onChange={(v) => onChange({ replace: v === "replace" })}
                disabled={lock}
                height={38}
                options={[
                  { value: "replace", label: "Replace it" },
                  { value: "keep", label: "Keep the old one" },
                ]}
              />
            </div>
          )}

          {changes.length > 0 && card.replace !== false && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text2)" }}>Also update on the profile</span>
              {changes.map((c) => (
                <Checkbox
                  key={c.key}
                  checked={isOn(card, c)}
                  disabled={lock}
                  onChange={() =>
                    onChange({ toggled: card.toggled.includes(c.key) ? card.toggled.filter((k) => k !== c.key) : [...card.toggled, c.key] })
                  }
                  label={c.label}
                  hint={
                    <>
                      {c.from} <span aria-hidden="true">→</span>
                      <span className="sr-only"> becomes </span> <b style={{ color: "var(--text)" }}>{c.to}</b>
                    </>
                  }
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, borderTop: "1px solid var(--row-line)", paddingTop: 12 }}>
        <span role={card.error ? "alert" : undefined} style={{ flex: 1, fontSize: 13, color: card.error ? "var(--crit)" : "var(--muted)" }}>
          {card.error ?? (ready ? "" : missing(card, ctx, !!old))}
        </span>
        <button type="button" onClick={onSkip} disabled={lock} style={secondaryBtn}>
          Skip
        </button>
        <button
          type="button"
          onClick={(e) => e.detail <= 1 && (card.replace === false ? onSkip() : onConfirm())}
          disabled={lock || !ready}
          style={{ ...primaryBtn, opacity: ready && !lock ? 1 : 0.5, cursor: ready && !lock ? "pointer" : "default" }}
        >
          {saving && <span className="spin" aria-hidden="true" style={{ ...spinner, borderTopColor: "#fff" }} />}
          {saving ? "Saving…" : card.replace === false ? "Done, keep the old one" : "Confirm"}
        </button>
      </div>
    </section>
  );
}

const storedName = (kind: string) =>
  kind === "Passport" ? "ID document" : kind === "BSN letter" ? "BSN registration" : kind.toLowerCase();

/** Why Confirm is not available yet, for its tooltip. */
function missing(card: Card, ctx: DriverDocContext | undefined, hasOld: boolean): string {
  if (!card.kind) return "Choose the document type.";
  if (card.kind === "Partner badge" && !card.partnerId) return "Choose the partner.";
  if (!card.driverId) return "Choose the driver.";
  if (!ctx) return "Loading the driver…";
  if (hasOld && card.replace === null) return "Choose whether to replace the document on file.";
  return "Check the dates.";
}

const colTitle = { font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--faint)" } as const;
const thumb = {
  width: 60,
  height: 40,
  borderRadius: 8,
  border: "1px solid var(--line)",
  background: "var(--chip)",
  display: "grid",
  placeItems: "center",
  flex: "none",
} as const;
