"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRef, useState, type DragEvent } from "react";
import { DateField } from "@/components/DateField";
import { Icon, ICONS } from "@/components/Icon";
import { Select } from "@/components/Select";
import { F } from "@/lib/fonts";
import { MAX_FILES, SAVED_DOC_KINDS, type SavedDocKind } from "@/lib/new-driver";
import type { StepApi } from "./state";
import { card, Field, ghostBtn, Grid, Notice, secondaryBtn, spinner, TextInput } from "./ui";

export type ScanFile = { name: string; preview: string | null; pdf: boolean };
export type UploadPhase =
  { kind: "idle" } | { kind: "busy"; msg: string } | { kind: "read"; docs: number; fields: number } | { kind: "error"; msg: string };

const NUMBER_HINT: Partial<Record<SavedDocKind, string>> = {
  "Driving licence": "Only the last 4 characters are kept.",
  "BSN letter": "The BSN itself goes under Private.",
  "VOG certificate": "Certificate number, if any.",
  "KIWA statement": "Statement number.",
  "NIWO certificate": "Certificate number.",
  "Dangerous goods training": "ADR certificate number.",
};

export function DocumentsStep({
  api,
  scans,
  uploaded,
  phase,
  notes,
  unused,
  privateWithheld,
  onFiles,
  addDoc,
  removeDoc,
}: {
  api: StepApi;
  scans: Record<string, ScanFile>;
  uploaded: string[];
  phase: UploadPhase;
  notes: string | null;
  unused: string[];
  privateWithheld: boolean;
  onFiles: (files: File[]) => void;
  addDoc: () => void;
  removeDoc: (key: string) => void;
}) {
  const { form, marks, errors, disabled, ctx, setDoc } = api;
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const busy = phase.kind === "busy";
  const left = MAX_FILES - uploaded.length;
  const canUpload = !disabled && !busy && left > 0;
  const compact = form.docs.length > 0 || uploaded.length > 0;

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (canUpload) onFiles([...e.dataTransfer.files]);
  };

  const idHint = ctx.canSavePrivate ? "Kept encrypted; screens show the last 4 characters." : "Only the last 4 characters are kept.";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (canUpload) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        style={{
          display: "flex",
          flexDirection: compact ? "row" : "column",
          alignItems: "center",
          textAlign: compact ? "left" : "center",
          gap: compact ? 14 : 12,
          padding: compact ? 14 : "34px 24px",
          borderRadius: 18,
          border: `1.5px dashed ${dragging ? "var(--green)" : "var(--line-strong)"}`,
          background: dragging ? "var(--tint)" : "var(--head)",
          opacity: disabled ? 0.5 : 1,
          transition: "background .15s, border-color .15s",
        }}
      >
        <span
          style={{
            width: compact ? 44 : 56,
            height: compact ? 44 : 56,
            borderRadius: compact ? 13 : 17,
            flex: "none",
            display: "grid",
            placeItems: "center",
            background: "#063A1F",
            color: "#D4F25A",
          }}
        >
          <Icon d={ICONS.upload} size={compact ? 20 : 24} />
        </span>
        <div style={{ flex: 1, minWidth: 0, maxWidth: compact ? undefined : 520 }} aria-live="polite">
          {busy ? (
            <div
              style={{ display: "flex", alignItems: "center", justifyContent: compact ? "flex-start" : "center", gap: 8, fontWeight: 600 }}
            >
              <span className="spin" aria-hidden="true" style={spinner} />
              {phase.msg}
            </div>
          ) : (
            <>
              <div style={{ fontWeight: 700, font: `700 ${compact ? 14 : 16}px ${F.display}` }}>
                {compact ? "Add more documents" : "Drop the driver's documents here"}
              </div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 3 }}>
                Driving licence, ID card or passport, residence permit, BSN letter, VOG, KIWA, NIWO or ADR certificate, bank card. Photos or
                PDFs; front and back as separate photos is fine.{" "}
                {left > 0 ? `Up to ${left} more file${left === 1 ? "" : "s"}, 10 MB each.` : "No more files can be added."}
              </div>
            </>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/heic,image/heif,image/webp,application/pdf"
          multiple
          hidden
          onChange={(e) => {
            onFiles([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={!canUpload}
          style={{ ...secondaryBtn, flex: "none", opacity: canUpload ? 1 : 0.55, cursor: canUpload ? "pointer" : "default" }}
        >
          <Icon d={ICONS.plus} size={15} strokeWidth={2.4} />
          Choose files
        </button>
      </div>

      {phase.kind === "error" && <Notice tone="crit">{phase.msg}</Notice>}
      {phase.kind === "read" && (
        <Notice tone="ok">
          Found {phase.docs} document{phase.docs === 1 ? "" : "s"} and filled in {phase.fields} field{phase.fields === 1 ? "" : "s"}. Fields
          read from a document are marked; check them in each step.
        </Notice>
      )}
      {notes && <Notice tone="info">{notes}</Notice>}
      {privateWithheld && (
        <Notice tone="info">
          The documents also show private details (such as date of birth or BSN). Only people allowed to edit private details can add those.
        </Notice>
      )}
      {unused.length > 0 && (
        <Notice tone="info">
          {unused.length === 1 ? "1 file is" : `${unused.length} files are`} not kept as a document (
          {unused.map((p) => scans[p]?.name ?? p).join(", ")}
          ). It is removed when the driver is saved.
        </Notice>
      )}

      {form.docs.map((d) => {
        const m = (k: string) => marks.has(`docs.${d.key}.${k}`);
        const identity = d.kind === "ID card" || d.kind === "Passport" || d.kind === "Residence permit";
        return (
          <div key={d.key} style={{ ...card, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ display: "flex", gap: 6 }}>
                {d.scans.length === 0 ? (
                  <span style={{ ...thumb, font: `500 10px ${F.mono}`, color: "var(--muted)" }}>NO SCAN</span>
                ) : (
                  d.scans.map((p) => {
                    const s = scans[p];
                    return s?.preview ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a local blob preview, not a page image
                      <img key={p} src={s.preview} alt={s.name} title={s.name} style={{ ...thumb, objectFit: "cover" }} />
                    ) : (
                      <span key={p} title={s?.name} style={{ ...thumb, font: `600 10px ${F.mono}` }}>
                        {s?.pdf ? "PDF" : "IMG"}
                      </span>
                    );
                  })
                )}
              </span>
              <span style={{ flex: 1, fontWeight: 600 }}>{d.kind}</span>
              <button
                type="button"
                aria-label={`Remove ${d.kind}`}
                onClick={() => removeDoc(d.key)}
                disabled={disabled}
                style={{ ...ghostBtn, color: "var(--muted)", height: 30 }}
              >
                <Icon d={ICONS.trash} size={15} />
                Remove
              </button>
            </div>
            <Grid>
              <Field label="Type" span={3} as="div" fromDoc={m("kind")} error={errors[`docs.${d.key}.kind`]}>
                <Select
                  ariaLabel="Document type"
                  options={SAVED_DOC_KINDS.map((k) => ({ value: k, label: k }))}
                  value={d.kind}
                  onChange={(v) => setDoc(d.key, { kind: v as SavedDocKind })}
                  disabled={disabled}
                  height={42}
                />
              </Field>
              <Field label="Number" span={3} fromDoc={m("number")} hint={identity ? idHint : NUMBER_HINT[d.kind]}>
                <TextInput value={d.number} onChange={(v) => setDoc(d.key, { number: v })} disabled={disabled} mono />
              </Field>
              <Field label="Issued on" span={3} fromDoc={m("issuedOn")}>
                <DateField
                  value={d.issuedOn}
                  onChange={(v) => setDoc(d.key, { issuedOn: v })}
                  disabled={disabled}
                  ariaLabel={`${d.kind} issued on`}
                />
              </Field>
              <Field label="Valid until" span={3} fromDoc={m("expiresOn")} error={errors[`docs.${d.key}.expiresOn`]}>
                <DateField
                  value={d.expiresOn}
                  onChange={(v) => setDoc(d.key, { expiresOn: v })}
                  disabled={disabled}
                  ariaLabel={`${d.kind} valid until`}
                />
              </Field>
            </Grid>
          </div>
        );
      })}

      <div>
        <button type="button" onClick={addDoc} disabled={disabled || form.docs.length >= SAVED_DOC_KINDS.length} style={ghostBtn}>
          <Icon d={ICONS.plus} size={15} strokeWidth={2.4} />
          Add a document without a scan
        </button>
      </div>
    </div>
  );
}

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
