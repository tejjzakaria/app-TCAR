"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { documentOnFile, readDocumentOnFile, saveDocumentOnFile, type OnFile } from "@/app/(app)/documents/onfile-actions";
import type { ReadResult } from "@/app/(app)/documents/reading";
import { DateField } from "@/components/DateField";
import { ChangeBoxes, ReadLine, ReadNotices, firstToggles, proposalFor, readingChecks, type ReadState } from "@/components/doc-reading";
import { Field, TextInput, primaryBtn, secondaryBtn } from "@/components/new-driver/ui";
import { chosenChanges } from "@/components/upload-docs/state";
import { IDENTITY_TYPES, type DocType } from "@/lib/documents";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";

/** A document on a driver's file, as the profile and the Documents page know it. */
export type DocOnFile = {
  id: string;
  driverId: string;
  driver: string;
  /** As shown: "FedEx badge". */
  label: string;
  /** As stored: "Partner badge". */
  type: string;
  partner: string | null;
};

/** Documents that can be read: those with a file, except a selfie. */
export const canRead = (type: string, hasFile: boolean) => hasFile && type !== "Selfie";

type Fields = "issuedOn" | "expiresOn" | "number";

/**
 * "Read with AI" for a document already on file: reads its files with AI and
 * fills in the dates, the number and the profile updates to tick, next to
 * what is on file now. Nothing changes until the person saves.
 */
export function ReadDocumentDialog({ doc, onClose }: { doc: DocOnFile; onClose: () => void }) {
  const t = useT("documents");
  const ts = t.sent;
  const to = t.onFile;
  const tu = useT("upload");
  const tc = useT("common");
  const f = useFormat();
  const texts = { t: tu.changes, yes: tc.yes, no: tc.no, f };
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const identity = IDENTITY_TYPES.includes(doc.type as DocType);

  const [onFile, setOnFile] = useState<OnFile | null>(null);
  const [filesFailed, setFilesFailed] = useState(false);
  const [form, setForm] = useState<Record<Fields, string>>({ issuedOn: "", expiresOn: "", number: "" });
  const [read, setRead] = useState<ReadState>({ state: "reading" });
  const [warnings, setWarnings] = useState<string[]>([]);
  const [toggled, setToggled] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Typed by the person, or filled by the read: what is on file never overwrites either.
  const touched = useRef(new Set<Fields>());
  const fromRead = useRef(new Set<Fields>());

  function set(k: Fields, v: string) {
    touched.current.add(k);
    setForm((x) => ({ ...x, [k]: v }));
  }

  useEffect(() => {
    ref.current?.showModal();
    let live = true;
    documentOnFile(doc.id)
      .then((r) => {
        if (!live) return;
        if (!r.ok) return setFilesFailed(true);
        setOnFile(r.doc);
        const start: Record<Fields, string> = { issuedOn: r.doc.issuedOn, expiresOn: r.doc.expiresOn, number: identity ? "" : (r.doc.reference ?? "") };
        setForm((x) => {
          const next = { ...x };
          for (const k of Object.keys(start) as Fields[]) if (!touched.current.has(k) && !fromRead.current.has(k)) next[k] = start[k];
          return next;
        });
      })
      .catch(() => live && setFilesFailed(true));
    return () => {
      live = false;
    };
  }, [doc.id, identity]);

  function listen() {
    let live = true;
    readDocumentOnFile(doc.id)
      .catch((): ReadResult => ({ ok: false, error: ts.failed }))
      .then((res) => {
        if (!live) return;
        if (!res.ok) return setRead({ state: "failed", error: res.error });
        const r = res.reading;
        const got: Record<Fields, string> = { issuedOn: r.issuedOn, expiresOn: r.expiresOn, number: r.number };
        setForm((x) => {
          const next = { ...x };
          for (const k of Object.keys(got) as Fields[]) {
            if (got[k] && !touched.current.has(k)) {
              next[k] = got[k];
              fromRead.current.add(k);
            }
          }
          return next;
        });
        setWarnings(readingChecks(r, { label: doc.label, driver: doc.driver, partner: doc.partner }, ts, f.date).warnings);
        setToggled(firstToggles(r, proposalFor(r, { key: doc.id, driverId: doc.driverId, ...got, toggled: [] }, texts)));
        setRead({ state: "done", r });
      });
    return () => {
      live = false;
    };
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per document
  useEffect(() => listen(), [doc.id]);

  function readAgain() {
    setRead({ state: "reading" });
    listen();
  }

  const proposal =
    read?.state === "done"
      ? proposalFor(read.r, { key: doc.id, driverId: doc.driverId, number: form.number.trim(), issuedOn: form.issuedOn, expiresOn: form.expiresOn, toggled }, texts)
      : null;

  /** "On file: 2 May 2029" under a field the read changed. */
  function was(k: Fields): string | undefined {
    if (!onFile) return undefined;
    const old = k === "number" ? (identity ? (onFile.last4 ? `•••• ${onFile.last4}` : "") : (onFile.reference ?? "")) : onFile[k];
    const now = form[k].trim();
    if (k === "number" && identity) {
      const same = !now || (onFile.last4 && now.replace(/[\s.]/g, "").toUpperCase().endsWith(onFile.last4.toUpperCase()));
      return same ? (old ? to.onFileWas(old) : undefined) : to.onFileWas(old || to.empty);
    }
    if (now === old) return undefined;
    return to.onFileWas(old ? (k === "number" ? old : f.date(old)) : to.empty);
  }

  async function save() {
    if (form.issuedOn && form.expiresOn && form.expiresOn < form.issuedOn) {
      setError(ts.beforeIssue);
      return;
    }
    setBusy(true);
    setError(null);
    const r = await saveDocumentOnFile({
      id: doc.id,
      issuedOn: form.issuedOn,
      expiresOn: form.expiresOn,
      number: form.number.trim(),
      changes: proposal ? chosenChanges(proposal.card, proposal.changes) : {},
    }).catch(() => ({ ok: false as const, error: ts.failed }));
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    toast({ text: to.saved(doc.label, doc.driver) });
    for (const w of r.warnings) toast({ text: ts.savedWarning(w), tone: "crit", ms: 10_000 });
    onClose();
    router.refresh();
  }

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      style={{
        width: "min(900px, calc(100vw - 32px))",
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
      <div style={{ padding: "20px 24px", borderBottom: "1px solid var(--row-line)" }}>
        <h2 id={titleId} style={{ margin: 0, font: `700 18px ${F.display}`, letterSpacing: "-.015em" }}>
          {to.title(doc.label, doc.driver)}
        </h2>
        <div style={{ marginTop: 4, fontSize: 13, color: "var(--muted)" }}>{to.intro}</div>
      </div>

      <div style={{ padding: "18px 24px", display: "flex", flexDirection: "column", gap: 16, maxHeight: "70vh", overflow: "auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
          {filesFailed ? (
            <p style={{ margin: 0, color: "var(--crit)" }}>{to.filesFailed}</p>
          ) : !onFile ? (
            <div style={{ aspectRatio: "4 / 3", borderRadius: 14, background: "var(--head)" }} />
          ) : (
            onFile.files.map((file, i) =>
              file.pdf ? (
                <a
                  key={file.url}
                  href={file.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: "grid", placeItems: "center", aspectRatio: "4 / 3", borderRadius: 14, background: "var(--head)", color: "var(--text)", fontWeight: 600 }}
                >
                  {to.openPdf(i + 1)}
                </a>
              ) : (
                <a key={file.url} href={file.url} target="_blank" rel="noopener noreferrer" style={{ display: "block", borderRadius: 14, overflow: "hidden", background: "var(--head)" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a signed link to a private file */}
                  <img src={file.url} alt={ts.photoAlt(i + 1, doc.label)} style={{ display: "block", width: "100%", aspectRatio: "4 / 3", objectFit: "contain" }} />
                </a>
              ),
            )
          )}
        </div>

        <ReadLine read={read} ts={ts} busy={busy} onAgain={readAgain} />
        <ReadNotices warnings={[...warnings, ...(proposal?.warnings ?? [])]} read={read} />

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <Field label={ts.issuedOn} hint={was("issuedOn")}>
            <DateField value={form.issuedOn} onChange={(v) => set("issuedOn", v)} ariaLabel={ts.issuedOn} disabled={busy} />
          </Field>
          <Field label={ts.expiresOnOptional} hint={was("expiresOn")}>
            <DateField value={form.expiresOn} onChange={(v) => set("expiresOn", v)} ariaLabel={ts.expiresOn} disabled={busy} />
          </Field>
          <Field label={ts.number} hint={was("number") ?? (identity ? ts.numberHintId : ts.numberHint)}>
            <TextInput value={form.number} onChange={(v) => set("number", v)} disabled={busy} />
          </Field>
        </div>

        <ChangeBoxes
          proposal={proposal}
          disabled={busy}
          texts={tu.card}
          onToggle={(key) => setToggled((k) => (k.includes(key) ? k.filter((x) => x !== key) : [...k, key]))}
        />

        {error && (
          <p role="alert" style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--crit)" }}>
            {error}
          </p>
        )}
      </div>

      <div style={{ padding: "14px 24px 20px", display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap", borderTop: "1px solid var(--row-line)" }}>
        <button type="button" style={secondaryBtn} disabled={busy} onClick={onClose}>
          {ts.cancel}
        </button>
        <button type="button" style={primaryBtn} disabled={busy || !onFile} onClick={save}>
          {to.save}
        </button>
      </div>
    </dialog>
  );
}
