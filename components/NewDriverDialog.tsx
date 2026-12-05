"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import {
  createDriver,
  discardScans,
  findDriverMatches,
  quickAddContext,
  readDriverDocuments,
  type QuickAddContext,
  type ReadResult,
} from "@/app/(app)/drivers/quick-add";
import { Icon, ICONS } from "@/components/Icon";
import { DocumentsStep, type ScanFile, type UploadPhase } from "@/components/new-driver/DocumentsStep";
import { PersonStep } from "@/components/new-driver/PersonStep";
import { PrivateStep } from "@/components/new-driver/PrivateStep";
import { ReviewStep } from "@/components/new-driver/ReviewStep";
import { EMPTY_FORM, STEPS, stepOf, toInput, validate, type FormState, type StepApi, type StepKey } from "@/components/new-driver/state";
import { Notice, primaryBtn, secondaryBtn, spinner } from "@/components/new-driver/ui";
import { WorkStep } from "@/components/new-driver/WorkStep";
import { F } from "@/lib/fonts";
import { MAX_FILES, SAVED_DOC_KINDS, type DocInput, type PrivateInput } from "@/lib/new-driver";
import { createClient } from "@/lib/supabase/client";

const BUCKET = "driver-documents";
const MAX_BYTES = 10 * 1024 * 1024;
/** Photos are scaled down to this many pixels on the long side before upload. */
const MAX_SIDE = 2000;

/** A photo as a JPEG at most MAX_SIDE pixels on its long side (also turns iPhone HEIC into JPEG where the browser can). */
async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/jpeg", 0.88));
}

type Data = { form: FormState; marks: Set<string> };
const EMPTY_DATA: Data = { form: EMPTY_FORM, marks: new Set() };
const key = () => crypto.randomUUID();
const isEmpty = (v: unknown) => v === "" || v === null || v === undefined;

/** Puts what the documents said into the form; fills a field only when it is empty or came from a document before. */
function merge(data: Data, res: Extract<ReadResult, { ok: true }>): { data: Data; fields: number } {
  const marks = new Set(data.marks);
  let fields = 0;
  const take = (mark: string, cur: unknown, next: unknown) => {
    if (isEmpty(next) || !(isEmpty(cur) || marks.has(mark))) return false;
    marks.add(mark);
    fields++;
    return true;
  };

  const person = { ...data.form.person };
  const rp = res.person;
  if (take("person.firstName", person.firstName, rp.firstName)) person.firstName = rp.firstName!;
  if (take("person.prefix", person.prefix, rp.prefix)) person.prefix = rp.prefix!;
  if (take("person.lastName", person.lastName, rp.lastName)) person.lastName = rp.lastName!;
  const defaultLicence = person.licences.length === 1 && person.licences[0] === "B" ? "" : person.licences.join();
  if (rp.licences && take("person.licences", defaultLicence, rp.licences.join())) person.licences = rp.licences;
  if (rp.automaticOnly !== null && take("person.automaticOnly", person.automaticOnly ? "yes" : "", rp.automaticOnly ? "yes" : "")) {
    person.automaticOnly = rp.automaticOnly;
  }

  const priv = { ...data.form.priv };
  for (const [k, v] of Object.entries(res.private ?? {}) as [keyof PrivateInput, PrivateInput[keyof PrivateInput]][]) {
    if (take(`priv.${k}`, priv[k], v)) (priv as Record<string, unknown>)[k] = v;
  }

  const docs = data.form.docs.map((d) => ({ ...d }));
  for (const r of res.documents) {
    let d = docs.find((x) => x.kind === r.kind);
    if (!d) {
      d = { key: key(), kind: r.kind, number: "", issuedOn: "", expiresOn: "", scans: [] };
      docs.push(d);
      marks.add(`docs.${d.key}.kind`);
    }
    d.scans = [...new Set([...d.scans, ...r.scans])];
    if (take(`docs.${d.key}.number`, d.number, r.number)) d.number = r.number!;
    if (take(`docs.${d.key}.issuedOn`, d.issuedOn, r.issuedOn)) d.issuedOn = r.issuedOn!;
    if (take(`docs.${d.key}.expiresOn`, d.expiresOn, r.expiresOn)) d.expiresOn = r.expiresOn!;
  }

  return { data: { form: { ...data.form, person, priv, docs }, marks }, fields };
}

/**
 * Quick add → New driver, in steps: Documents, Person, Work, Private (for
 * those allowed) and Review. Documents dropped in the first step are read by OpenAI
 * and fill in the later steps, marked "from document", to check before saving.
 */
export function NewDriverDialog({
  open,
  onClose,
  initialFiles,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  /** Scans to read as soon as the dialog opens (from Upload documents → Add as new driver). */
  initialFiles?: File[];
  onSaved?: (driver: { id: string; name: string }) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const [ctx, setCtx] = useState<QuickAddContext | null>(null);
  const [data, setData] = useState<Data>(EMPTY_DATA);
  const [step, setStep] = useState<StepKey>("docs");
  const [checked, setChecked] = useState<Set<StepKey>>(new Set());
  const [visited, setVisited] = useState<Set<StepKey>>(new Set(["docs"]));
  const [draftId, setDraftId] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState<string[]>([]);
  const [scans, setScans] = useState<Record<string, ScanFile>>({});
  const [phase, setPhase] = useState<UploadPhase>({ kind: "idle" });
  const [notes, setNotes] = useState<string | null>(null);
  const [unused, setUnused] = useState<string[]>([]);
  const [privateWithheld, setPrivateWithheld] = useState(false);
  const [matches, setMatches] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; name: string; warnings: string[] } | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  // The form as last rendered, for merging a read that finishes while the person keeps typing.
  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  // The latest file handler and starting files, for the read that starts once the context is loaded.
  const startRef = useRef<{ files?: File[]; read?: (list: File[], c: QuickAddContext) => Promise<void> }>({});
  useEffect(() => {
    startRef.current.files = initialFiles;
  }, [initialFiles]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      quickAddContext()
        .then((c) => {
          setCtx(c);
          const { files, read } = startRef.current;
          if (files?.length && read) void read(files, c);
        })
        .catch(() => setCtx({ canAdd: false, canSavePrivate: false, depots: [] }));
    } else if (!open && d.open) d.close();
  }, [open]);

  // A new step starts at the top.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [step]);

  const { form, marks } = data;
  const steps = STEPS.filter((s) => !s.hrOnly || ctx?.canSavePrivate);
  const at = steps.findIndex((s) => s.key === step);
  const allErrors = validate(form, ctx);
  const errorsIn = (s: StepKey) => Object.keys(allErrors).some((k) => stepOf(k) === s);
  const shownErrors = Object.fromEntries(Object.entries(allErrors).filter(([k]) => checked.has(stepOf(k))));
  const busy = phase.kind === "busy";
  const dirty = data !== EMPTY_DATA || uploaded.length > 0;

  const reset = () => {
    Object.values(scans).forEach((s) => s.preview && URL.revokeObjectURL(s.preview));
    setData(EMPTY_DATA);
    setStep("docs");
    setChecked(new Set());
    setVisited(new Set(["docs"]));
    setDraftId(null);
    setUploaded([]);
    setScans({});
    setPhase({ kind: "idle" });
    setNotes(null);
    setUnused([]);
    setPrivateWithheld(false);
    setMatches([]);
    setSaveError(null);
    setSaved(null);
    setConfirmClose(false);
  };

  const close = (force = false) => {
    if (busy || saving) return;
    if (!force && !saved && dirty) return setConfirmClose(true);
    if (!saved && uploaded.length) void discardScans(uploaded);
    reset();
    onClose();
  };

  // ── Changing the form ─────────────────────────────────────────────────────
  const unmark = (marksIn: Set<string>, mark: string) => {
    if (!marksIn.has(mark)) return marksIn;
    const next = new Set(marksIn);
    next.delete(mark);
    return next;
  };
  const update = (fn: (f: FormState) => FormState, mark?: string) =>
    setData((d) => ({ form: fn(d.form), marks: mark ? unmark(d.marks, mark) : d.marks }));

  const api: StepApi | null = ctx && {
    form,
    marks,
    errors: shownErrors,
    ctx,
    disabled: !ctx.canAdd || saving,
    setPerson: (k, v) => update((f) => ({ ...f, person: { ...f.person, [k]: v } }), `person.${k}`),
    setWork: (k, v) => update((f) => ({ ...f, work: { ...f.work, [k]: v } })),
    setContract: (k, v) => update((f) => ({ ...f, work: { ...f.work, contract: { ...f.work.contract, [k]: v } } })),
    setExternalId: (s, v) => update((f) => ({ ...f, work: { ...f.work, externalIds: { ...f.work.externalIds, [s]: v } } })),
    setPriv: (k, v) => update((f) => ({ ...f, priv: { ...f.priv, [k]: v } }), `priv.${k}`),
    setDoc: (dk, patch) =>
      setData((d) => {
        let m = d.marks;
        for (const k of Object.keys(patch)) m = unmark(m, `docs.${dk}.${k}`);
        return { form: { ...d.form, docs: d.form.docs.map((x) => (x.key === dk ? { ...x, ...patch } : x)) }, marks: m };
      }),
    setPlacement: (pk, patch) =>
      update((f) => ({ ...f, work: { ...f.work, placements: f.work.placements.map((p) => (p.key === pk ? { ...p, ...patch } : p)) } })),
    addPlacement: () =>
      update((f) => ({
        ...f,
        work: {
          ...f.work,
          placements: [...f.work.placements, { key: key(), depotId: "", contractType: "Agency", startsOn: "", route: "", partnerRef: "" }],
        },
      })),
    removePlacement: (pk) => update((f) => ({ ...f, work: { ...f.work, placements: f.work.placements.filter((p) => p.key !== pk) } })),
    goTo: (s) => goTo(s),
  };

  const addDoc = () =>
    update((f) => {
      const used = new Set(f.docs.map((d) => d.kind));
      const kind = SAVED_DOC_KINDS.find((k) => !used.has(k)) ?? "Driving licence";
      return { ...f, docs: [...f.docs, { key: key(), kind, number: "", issuedOn: "", expiresOn: "", scans: [] } satisfies DocInput] };
    });
  const removeDoc = (dk: string) => {
    const doc = form.docs.find((d) => d.key === dk);
    if (doc?.scans.length) setUnused((u) => [...new Set([...u, ...doc.scans])]);
    update((f) => ({ ...f, docs: f.docs.filter((d) => d.key !== dk) }));
  };

  // ── Uploading and reading ─────────────────────────────────────────────────
  const onFiles = async (list: File[], c: QuickAddContext | null = ctx) => {
    if (!c?.canAdd || busy) return;
    const room = MAX_FILES - uploaded.length;
    const picked = list.slice(0, room);
    if (picked.length === 0) return;
    const bad = picked.find(
      (f) => !/^(image\/(jpeg|png|heic|heif|webp)|application\/pdf)$/.test(f.type) && !/\.(heic|heif)$/i.test(f.name),
    );
    if (bad) return setPhase({ kind: "error", msg: `${bad.name} is not a photo or PDF. Use JPG, PNG or PDF.` });
    const big = picked.find((f) => f.size > MAX_BYTES);
    if (big) return setPhase({ kind: "error", msg: `${big.name} is larger than 10 MB.` });

    const id = draftId ?? crypto.randomUUID();
    setDraftId(id);
    setPhase({ kind: "busy", msg: `Uploading ${picked.length} file${picked.length === 1 ? "" : "s"}…` });

    const paths: string[] = [];
    const added: Record<string, ScanFile> = {};
    const storage = createClient().storage.from(BUCKET);
    for (const [i, f] of picked.entries()) {
      const pdf = f.type === "application/pdf";
      let body: Blob = f;
      if (!pdf) {
        try {
          body = await toJpeg(f);
        } catch {
          setPhase({ kind: "error", msg: `${f.name} could not be opened in this browser. Save it as JPG or PDF and try again.` });
          break;
        }
      }
      const path = `${id}/scan-${uploaded.length + i + 1}.${pdf ? "pdf" : "jpg"}`;
      const { error } = await storage.upload(path, body, { contentType: pdf ? "application/pdf" : "image/jpeg", upsert: true });
      if (error) {
        const denied = /row-level security|unauthori[sz]ed|403/i.test(error.message);
        setPhase({
          kind: "error",
          msg: denied ? "You are not allowed to upload driver documents." : "The upload failed. Try again.",
        });
        break;
      }
      paths.push(path);
      added[path] = { name: f.name, pdf, preview: pdf ? null : URL.createObjectURL(body) };
    }
    if (paths.length === 0) return;
    setUploaded((u) => [...u, ...paths]);
    setScans((s) => ({ ...s, ...added }));
    if (paths.length < picked.length) return; // the error is shown

    setPhase({ kind: "busy", msg: "Reading the documents…" });
    const res = await readDriverDocuments(paths).catch((): ReadResult => ({ ok: false, error: "Could not reach the server. Try again." }));
    if (!res.ok) {
      setUnused((u) => [...u, ...paths]);
      return setPhase({ kind: "error", msg: res.error });
    }
    const merged = merge(dataRef.current, res);
    setData(merged.data);
    setUnused((u) => [...u, ...res.unused]);
    setNotes(res.notes);
    setPrivateWithheld((w) => w || res.privateWithheld);
    if (res.matches.length) setMatches(res.matches);
    setPhase({ kind: "read", docs: res.documents.length, fields: merged.fields });
  };

  // ── Steps ─────────────────────────────────────────────────────────────────
  const goTo = (s: StepKey) => {
    if (step === "person" && s !== "person") void checkDoubles();
    setVisited((v) => new Set(v).add(s));
    setStep(s);
  };
  const checkDoubles = async () => {
    const { firstName, lastName } = form.person;
    if (!lastName.trim()) return;
    const found = await findDriverMatches(firstName, lastName).catch(() => null);
    if (found) setMatches(found);
  };
  const next = () => {
    if (errorsIn(step)) {
      setChecked((c) => new Set(c).add(step));
      return;
    }
    goTo(steps[Math.min(at + 1, steps.length - 1)].key);
  };

  const save = async () => {
    if (!ctx || saving) return;
    if (Object.keys(allErrors).length) {
      setChecked(new Set(steps.map((s) => s.key)));
      return;
    }
    setSaving(true);
    setSaveError(null);
    const res = await createDriver(toInput(form, draftId ?? crypto.randomUUID(), uploaded, ctx)).catch(() => ({
      ok: false as const,
      error: "Could not reach the server. Try again.",
      field: undefined,
    }));
    setSaving(false);
    if (!res.ok) {
      setSaveError(res.error);
      if (res.field) setStep(stepOf(res.field));
      return;
    }
    setSaved({ id: res.id, name: res.name, warnings: res.warnings });
    onSaved?.({ id: res.id, name: res.name });
  };

  const name = [form.person.firstName, form.person.prefix, form.person.lastName].filter(Boolean).join(" ");
  useEffect(() => {
    startRef.current.read = onFiles;
  });

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        // Opened from another dialog: Escape here must not also close that one.
        e.stopPropagation();
        if (confirmClose) setConfirmClose(false);
        else close();
      }}
      style={{
        width: "min(860px, calc(100vw - 32px))",
        height: saved ? "auto" : "min(820px, calc(100vh - 48px))",
        maxHeight: "calc(100vh - 48px)",
        margin: "auto",
        padding: 0,
        border: "1px solid var(--glass-line)",
        borderRadius: 24,
        background: "var(--menu)",
        color: "var(--text)",
        boxShadow: "0 40px 90px -30px rgba(6,40,20,.55)",
        font: `400 14px ${F.body}`,
        overflow: "hidden",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", height: "100%", maxHeight: "calc(100vh - 50px)" }}>
        {/* Header with the steps */}
        <div
          style={{
            padding: "18px 24px 14px",
            borderBottom: "1px solid var(--row-line)",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 id={titleId} style={{ margin: 0, font: `700 19px ${F.display}`, letterSpacing: "-.015em" }}>
                New driver
              </h2>
              <div
                style={{
                  fontSize: 12,
                  color: "var(--muted)",
                  marginTop: 2,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {saved ? "Saved" : name || "Start with the documents, or fill in by hand"}
              </div>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={() => close()}
              disabled={busy || saving}
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                border: 0,
                background: "var(--chip)",
                color: "var(--text2)",
                cursor: "pointer",
                display: "grid",
                placeItems: "center",
              }}
            >
              <Icon d={ICONS.close} size={16} />
            </button>
          </div>
          {!saved && ctx && (
            <ol style={{ display: "flex", gap: 6, margin: 0, padding: 0, listStyle: "none" }}>
              {steps.map((s, i) => {
                const current = s.key === step;
                const bad = checked.has(s.key) && errorsIn(s.key);
                const done = !current && visited.has(s.key) && !errorsIn(s.key) && i < at;
                return (
                  <li key={s.key} style={{ flex: 1, minWidth: 0 }}>
                    <button
                      type="button"
                      onClick={() => goTo(s.key)}
                      aria-current={current ? "step" : undefined}
                      disabled={busy || saving}
                      className="step-btn"
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 8px",
                        borderRadius: 12,
                        border: 0,
                        background: current ? "var(--tint)" : "transparent",
                        color: current ? "var(--green)" : bad ? "var(--crit)" : "var(--text2)",
                        font: `${current ? 700 : 500} 13px ${F.body}`,
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 22,
                          height: 22,
                          flex: "none",
                          borderRadius: 99,
                          display: "grid",
                          placeItems: "center",
                          font: `700 11px ${F.body}`,
                          background: bad ? "var(--crit)" : current || done ? "var(--btn)" : "var(--chip)",
                          color: bad || current || done ? "#fff" : "var(--muted)",
                        }}
                      >
                        {bad ? "!" : done ? <Icon d={ICONS.check} size={12} strokeWidth={3} /> : i + 1}
                      </span>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.label}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {saved ? (
          <div
            style={{
              padding: "36px 24px 28px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 10,
              textAlign: "center",
            }}
          >
            <span
              style={{
                width: 52,
                height: 52,
                borderRadius: 16,
                display: "grid",
                placeItems: "center",
                background: "var(--ok-bg)",
                color: "var(--ok)",
              }}
            >
              <Icon d={ICONS.check} size={24} strokeWidth={2.4} />
            </span>
            <div style={{ font: `700 18px ${F.display}` }}>{saved.name} is added</div>
            <div style={{ fontSize: 13, color: "var(--muted)" }}>They are on the Drivers page as Onboarding.</div>
            {saved.warnings.map((w) => (
              <div key={w} role="alert" style={{ fontSize: 13, color: "var(--warn)", maxWidth: 560 }}>
                {w}
              </div>
            ))}
            <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
              <button type="button" onClick={reset} style={secondaryBtn}>
                Add another
              </button>
              <Link href={`/drivers/${saved.id}`} onClick={() => close(true)} style={{ ...primaryBtn, textDecoration: "none" }}>
                Open profile
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div ref={bodyRef} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "18px 24px 20px" }}>
              {!ctx || !api ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    color: "var(--muted)",
                    padding: "40px 0",
                    justifyContent: "center",
                  }}
                >
                  <span className="spin" aria-hidden="true" style={spinner} />
                  Loading…
                </div>
              ) : (
                <>
                  {!ctx.canAdd && (
                    <div style={{ marginBottom: 14 }}>
                      <Notice tone="warn">You are not allowed to add drivers.</Notice>
                    </div>
                  )}
                  {step === "docs" && (
                    <DocumentsStep
                      api={api}
                      scans={scans}
                      uploaded={uploaded}
                      phase={phase}
                      notes={notes}
                      unused={unused}
                      privateWithheld={privateWithheld}
                      onFiles={(f) => void onFiles(f)}
                      addDoc={addDoc}
                      removeDoc={removeDoc}
                    />
                  )}
                  {step === "person" && <PersonStep api={api} matches={matches} onOpenMatch={() => close(true)} />}
                  {step === "work" && <WorkStep api={api} />}
                  {step === "private" && ctx.canSavePrivate && <PrivateStep api={api} />}
                  {step === "review" && <ReviewStep api={api} allErrors={allErrors} matches={matches.length} />}
                </>
              )}
            </div>

            <div
              style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 24px 18px", borderTop: "1px solid var(--row-line)" }}
            >
              {confirmClose ? (
                <>
                  <div role="alert" style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>
                    Close without saving? What you filled in and the uploaded files are thrown away.
                  </div>
                  <button type="button" onClick={() => setConfirmClose(false)} style={secondaryBtn}>
                    Keep editing
                  </button>
                  <button type="button" onClick={() => close(true)} style={{ ...primaryBtn, background: "var(--crit)" }}>
                    Discard
                  </button>
                </>
              ) : (
                <>
                  <div role="alert" style={{ flex: 1, fontSize: 13, color: "var(--crit)" }}>
                    {saveError ?? (checked.has(step) && errorsIn(step) ? "Fix the marked fields to go on." : null)}
                  </div>
                  {at > 0 ? (
                    <button type="button" onClick={() => goTo(steps[at - 1].key)} disabled={busy || saving} style={secondaryBtn}>
                      Back
                    </button>
                  ) : (
                    <button type="button" onClick={() => close()} disabled={busy || saving} style={secondaryBtn}>
                      Cancel
                    </button>
                  )}
                  {step === "review" ? (
                    <button
                      // Its own key: a new button, so focus on Next (and Enter pressed twice) does not carry over to Save.
                      key="save"
                      type="button"
                      // The second click of a double-click on Next lands here: only a single click saves.
                      onClick={(e) => e.detail <= 1 && void save()}
                      disabled={!ctx?.canAdd || saving || busy}
                      style={{ ...primaryBtn, opacity: ctx?.canAdd && !saving ? 1 : 0.5 }}
                    >
                      {saving && <span className="spin" aria-hidden="true" style={{ ...spinner, borderTopColor: "#fff" }} />}
                      {saving ? "Saving…" : "Save driver"}
                    </button>
                  ) : (
                    <button
                      key="next"
                      type="button"
                      onClick={next}
                      disabled={!ctx || busy || saving}
                      style={{ ...primaryBtn, opacity: ctx && !busy ? 1 : 0.5 }}
                    >
                      {step === "docs" && form.docs.length === 0 && uploaded.length === 0 ? "Fill in by hand" : "Next"}
                      <Icon d={ICONS.arrowRight} size={15} strokeWidth={2.4} />
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
