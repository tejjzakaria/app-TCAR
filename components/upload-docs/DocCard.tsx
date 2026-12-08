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
import { todayIso } from "@/lib/dates";
import { docLabel, storedDocType } from "@/lib/documents";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages";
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
  const tu = useT("upload");
  const t = tu.card;
  const tc = useT("common");
  const f = useFormat();
  const title = card.kind
    ? docLabel(
        card.kind === "Partner badge" ? "Partner badge" : card.kind,
        partners.find((p) => p.id === card.partnerId),
        t.badge,
      )
    : t.unknownDoc;
  const thumbs = <Thumbs paths={card.scans} scans={scans} />;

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
                ? t.savedTo(card.savedTo ?? "")
                : card.status === "newDriver"
                  ? t.addedWithNew(card.savedTo ?? "")
                  : t.skipped}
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
  const { changes, warnings } = ctx
    ? proposedChanges(card, ctx, canPrivate, { t: tu.changes, yes: tc.yes, no: tc.no, f })
    : { changes: [], warnings: [] };
  const ready = readyToSave(card, ctx);
  const saving = card.status === "saving";
  const lock = disabled || saving;
  const today = todayIso();
  const oldState = old
    ? !old.uploaded
      ? t.markedMissing
      : old.expiresOn
        ? (old.expiresOn < today ? t.expiredOn : t.validUntil)(f.date(old.expiresOn))
        : t.onFile
    : "";
  const isIdentity = card.kind ? IDENTITY.includes(card.kind) : false;
  const nameMismatch = ctx && card.holder.name && !card.candidates.some((c) => c.id === ctx.id);

  return (
    <section
      aria-label={t.aria(index + 1, title)}
      style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: 14, borderColor: card.error ? "var(--crit-line)" : undefined }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {thumbs}
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", font: `700 15px ${F.display}` }}>{title}</span>
          <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>
            {[
              card.holder.name ? t.nameOn(card.holder.name) : t.noName,
              card.holder.dateOfBirth && t.born(f.date(card.holder.dateOfBirth)),
              t.files(card.scans.length),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      </div>

      {card.notes && <Notice tone="info">{card.notes}</Notice>}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 18 }}>
        {/* What the document is */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={colTitle}>{t.document}</span>
          <Grid>
            <Field label={t.type} span={card.kind === "Partner badge" ? 3 : 6} as="div">
              <Select
                ariaLabel={t.docType}
                placeholder={t.chooseType}
                options={UPLOAD_DOC_KINDS.map((k) => ({ value: k, label: k }))}
                value={card.kind ?? ""}
                onChange={(v) => onChange({ kind: v as UploadDocKind, replace: null })}
                disabled={lock}
                height={42}
              />
            </Field>
            {card.kind === "Partner badge" && (
              <Field label={t.partner} span={3} as="div">
                <Select
                  ariaLabel={t.partner}
                  placeholder={t.choose}
                  options={partners.map((p) => ({ value: p.id, label: p.name }))}
                  value={card.partnerId}
                  onChange={(v) => onChange({ partnerId: v, replace: null })}
                  disabled={lock}
                  height={42}
                />
              </Field>
            )}
            <Field label={t.number} span={6} hint={isIdentity ? t.numberHint : undefined}>
              <TextInput value={card.number} onChange={(v) => onChange({ number: v })} disabled={lock} mono />
            </Field>
            <Field label={t.issuedOn} span={3}>
              <DateField value={card.issuedOn} onChange={(v) => onChange({ issuedOn: v })} disabled={lock} ariaLabel={t.issuedOn} />
            </Field>
            <Field
              label={t.validUntilLabel}
              span={3}
              error={card.issuedOn && card.expiresOn && card.expiresOn < card.issuedOn ? t.beforeIssue : null}
            >
              <DateField
                value={card.expiresOn}
                onChange={(v) => onChange({ expiresOn: v })}
                disabled={lock}
                ariaLabel={t.validUntilLabel}
              />
            </Field>
          </Grid>
        </div>

        {/* Whose it is, and what changes */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={colTitle}>{t.driver}</span>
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
              {t.loadingFile}
            </span>
          )}
          {nameMismatch && <Notice tone="warn">{t.nameMismatch(card.holder.name, ctx.name)}</Notice>}
          {warnings.map((w) => (
            <Notice key={w} tone="warn">
              {w}
            </Notice>
          ))}

          {old && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12, background: "var(--warn-bg)" }}>
              <span style={{ fontSize: 13, color: "var(--warn)" }}>
                <b>{hasText(t, ctx?.name ?? "", card.kind!)}</b>
                {": "}
                {[old.last4 && `•••• ${old.last4}`, old.reference, oldState].filter(Boolean).join(", ")}.
              </span>
              <Segmented
                label={t.whatToDo}
                value={card.replace === null ? "" : card.replace ? "replace" : "keep"}
                onChange={(v) => onChange({ replace: v === "replace" })}
                disabled={lock}
                height={38}
                options={[
                  { value: "replace", label: t.replace },
                  { value: "keep", label: t.keepOld },
                ]}
              />
            </div>
          )}

          {changes.length > 0 && card.replace !== false && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text2)" }}>{t.alsoUpdate}</span>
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
                      <span className="sr-only">{t.becomes}</span> <b style={{ color: "var(--text)" }}>{c.to}</b>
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
          {card.error ?? (ready ? "" : missing(tu.missing, card, ctx, !!old))}
        </span>
        <button type="button" onClick={onSkip} disabled={lock} style={secondaryBtn}>
          {t.skip}
        </button>
        <button
          type="button"
          onClick={(e) => e.detail <= 1 && (card.replace === false ? onSkip() : onConfirm())}
          disabled={lock || !ready}
          style={{ ...primaryBtn, opacity: ready && !lock ? 1 : 0.5, cursor: ready && !lock ? "pointer" : "default" }}
        >
          {saving && <span className="spin" aria-hidden="true" style={{ ...spinner, borderTopColor: "#fff" }} />}
          {saving ? tc.saving : card.replace === false ? t.doneKeepOld : t.confirm}
        </button>
      </div>
    </section>
  );
}

/** Small previews of the files a card was read from. */
export function Thumbs({ paths, scans }: { paths: string[]; scans: Record<string, ScanFile> }) {
  return (
    <span style={{ display: "flex", gap: 6, flex: "none" }}>
      {paths.map((p) => {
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
}

/** "Daan already has a driving licence": an ID card or passport is the ID document, a BSN letter the BSN registration. */
function hasText(t: Messages<"upload">["card"], driver: string, kind: UploadDocKind): string {
  if (kind === "Partner badge") return t.hasBadge(driver);
  if (kind === "Passport" || kind === "ID card") return t.hasId(driver);
  return t.hasDoc(driver, storedDocType(kind));
}

/** Why Confirm is not available yet, for its tooltip. */
function missing(t: Messages<"upload">["missing"], card: Card, ctx: DriverDocContext | undefined, hasOld: boolean): string {
  if (!card.kind) return t.type;
  if (card.kind === "Partner badge" && !card.partnerId) return t.partner;
  if (!card.driverId) return t.driver;
  if (!ctx) return t.loading;
  if (hasOld && card.replace === null) return t.replace;
  return t.dates;
}

export const colTitle = { font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--faint)" } as const;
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
