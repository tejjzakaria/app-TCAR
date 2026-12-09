"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import {
  discardUploads,
  driverDocContext,
  lookupFineDriver,
  readUploads,
  saveUploadedDocument,
  saveUploadedFine,
  uploadContext,
  type ReadUploadsResult,
  type UploadContext,
} from "@/app/(app)/documents/upload";
import { Icon, ICONS } from "@/components/Icon";
import { Notice, primaryBtn, secondaryBtn, spinner } from "@/components/new-driver/ui";
import { NewDriverDialog } from "@/components/NewDriverDialog";
import { DocCard, type ScanFile } from "@/components/upload-docs/DocCard";
import { FineCard } from "@/components/upload-docs/FineCard";
import {
  chosenChanges,
  fineLookupKey,
  fineReady,
  proposedChanges,
  readyToSave,
  type Card,
  type FineItem,
} from "@/components/upload-docs/state";
import { parseNum } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { fold } from "@/lib/search";
import { createClient } from "@/lib/supabase/client";
import { MAX_UPLOAD_FILES, type DriverDocContext } from "@/lib/upload-documents";

const BUCKET = "driver-documents";
const MAX_BYTES = 10 * 1024 * 1024;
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

type Phase = { kind: "pick" } | { kind: "busy"; msg: string } | { kind: "review" };

/**
 * Quick add → Upload document. Drop up to 50 scans (MAX_UPLOAD_FILES), of one or several
 * drivers. OpenAI sorts them into documents and reads whose each one is; the
 * portal finds the driver by name, date of birth and document numbers on file.
 * A traffic fine among them is matched by its plate to the van in Fleet and to
 * whoever had that van on the day, and recorded as a fine on that driver.
 * Nothing is saved until each document or fine is confirmed.
 */
export function UploadDocumentsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const t = useT("upload");
  const tf = t.files;
  const tc = useT("common");
  const fmt = useFormat();

  const [ctx, setCtx] = useState<UploadContext | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "pick" });
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploaded, setUploaded] = useState<string[]>([]);
  const [scans, setScans] = useState<Record<string, ScanFile>>({});
  /** The uploaded files themselves, to hand to the New driver dialog. */
  const [files, setFiles] = useState<Record<string, File>>({});
  const [cards, setCards] = useState<Card[]>([]);
  const [fines, setFines] = useState<FineItem[]>([]);
  const [unused, setUnused] = useState<string[]>([]);
  const [notes, setNotes] = useState<string | null>(null);
  const [driverCtx, setDriverCtx] = useState<Record<string, DriverDocContext>>({});
  const [confirmClose, setConfirmClose] = useState(false);
  const [bulk, setBulk] = useState(false);
  /** The card "Add as new driver" was clicked on. */
  const [addFor, setAddFor] = useState<{ keys: string[]; files: File[] } | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      uploadContext()
        .then(setCtx)
        .catch(() =>
          setCtx({ canUpload: false, canSavePrivate: false, canSaveFines: false, fineAdminFee: null, drivers: [], partners: [] }),
        );
    } else if (!open && d.open) d.close();
  }, [open]);

  // Load what each chosen driver has on file, once per driver.
  const wanted = [...new Set(cards.filter((c) => c.status === "open" && c.driverId).map((c) => c.driverId!))].filter(
    (id) => !driverCtx[id],
  );
  const wantedKey = wanted.join(",");
  useEffect(() => {
    if (!wantedKey) return;
    let live = true;
    for (const id of wantedKey.split(",")) {
      driverDocContext(id)
        .then((c) => live && c && setDriverCtx((m) => ({ ...m, [id]: c })))
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [wantedKey]);

  const busy = phase.kind === "busy" || bulk || cards.some((c) => c.status === "saving") || fines.some((f) => f.status === "saving");
  const openCards = cards.filter((c) => c.status === "open");
  const ready = openCards.filter((c) => readyToSave(c, c.driverId ? driverCtx[c.driverId] : undefined));
  const canSaveFines = !!ctx?.canSaveFines;
  const openFines = fines.filter((f) => f.status === "open");
  const readyFines = openFines.filter((f) => fineReady(f, canSaveFines) && fineLookupKey(f) === f.lookedUp);
  const openCount = openCards.length + openFines.length;
  const readyCount = ready.length + readyFines.length;

  const reset = () => {
    Object.values(scans).forEach((s) => s.preview && URL.revokeObjectURL(s.preview));
    setPhase({ kind: "pick" });
    setError(null);
    setUploaded([]);
    setScans({});
    setFiles({});
    setCards([]);
    setFines([]);
    setUnused([]);
    setNotes(null);
    setDriverCtx({});
    setConfirmClose(false);
  };

  /** Uploads that are not kept with a saved document. */
  const leftovers = () => {
    const kept = new Set(cards.filter((c) => c.status === "saved").flatMap((c) => c.scans));
    return uploaded.filter((p) => !kept.has(p));
  };

  const close = (force = false) => {
    if (busy) return;
    if (!force && openCount > 0) return setConfirmClose(true);
    const rest = leftovers();
    if (rest.length) void discardUploads(rest);
    reset();
    onClose();
  };

  const patch = (key: string, p: Partial<Card>) =>
    setCards((cs) => cs.map((c) => (c.key === key ? { ...c, ...p, error: "error" in p ? (p.error ?? null) : null } : c)));
  const patchFine = (key: string, p: Partial<FineItem>) =>
    setFines((fs) => fs.map((f) => (f.key === key ? { ...f, ...p, error: "error" in p ? (p.error ?? null) : null } : f)));

  // ── Upload and read ───────────────────────────────────────────────────────
  const onFiles = async (list: File[]) => {
    if (!ctx?.canUpload || busy) return;
    const picked = list.slice(0, MAX_UPLOAD_FILES);
    if (picked.length === 0) return;
    const bad = picked.find(
      (f) => !/^(image\/(jpeg|png|heic|heif|webp)|application\/pdf)$/.test(f.type) && !/\.(heic|heif)$/i.test(f.name),
    );
    if (bad) return setError(tf.notPhotoOrPdf(bad.name));
    const big = picked.find((f) => f.size > MAX_BYTES);
    if (big) return setError(tf.tooBig(big.name));
    if (list.length > MAX_UPLOAD_FILES) setError(t.firstOnly(MAX_UPLOAD_FILES));
    else setError(null);

    const batch = crypto.randomUUID();
    const storage = createClient().storage.from(BUCKET);
    const paths: string[] = [];
    const shown: Record<string, ScanFile> = {};
    const kept: Record<string, File> = {};
    for (const [i, f] of picked.entries()) {
      setPhase({ kind: "busy", msg: t.uploadingOf(i + 1, picked.length) });
      const pdf = f.type === "application/pdf";
      let body: Blob = f;
      if (!pdf) {
        try {
          body = await toJpeg(f);
        } catch {
          setError(tf.cannotOpen(f.name));
          break;
        }
      }
      const path = `uploads/${batch}/scan-${i + 1}.${pdf ? "pdf" : "jpg"}`;
      const { error: upError } = await storage.upload(path, body, { contentType: pdf ? "application/pdf" : "image/jpeg" });
      if (upError) {
        const denied = /row-level security|unauthori[sz]ed|403/i.test(upError.message);
        setError(denied ? tf.notAllowed : tf.failed);
        break;
      }
      paths.push(path);
      shown[path] = { name: f.name, pdf, preview: pdf ? null : URL.createObjectURL(body) };
      kept[path] = pdf ? f : new File([body], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
    }
    setUploaded(paths);
    setScans(shown);
    setFiles(kept);
    if (paths.length < picked.length) {
      if (paths.length) void discardUploads(paths);
      return setPhase({ kind: "pick" });
    }

    setPhase({ kind: "busy", msg: t.reading(paths.length) });
    const res = await readUploads(paths).catch((): ReadUploadsResult => ({ ok: false, error: tf.offline }));
    if (!res.ok) {
      void discardUploads(paths);
      setError(res.error);
      return setPhase({ kind: "pick" });
    }
    setCards(res.documents.map((d) => ({ ...d, status: "open", error: null, replace: null, toggled: [], savedTo: null, warnings: [] })));
    setFines(
      res.fines.map((f) => ({
        ...f,
        status: "open",
        error: null,
        savedTo: null,
        warnings: [],
        lookedUp: fineLookupKey(f),
        looking: false,
        byHand: false,
      })),
    );
    setUnused(res.unused);
    setNotes(res.notes);
    setPhase({ kind: "review" });
  };

  // ── Confirming ────────────────────────────────────────────────────────────
  const saveCard = async (card: Card): Promise<boolean> => {
    const dc = card.driverId ? driverCtx[card.driverId] : undefined;
    if (!ctx || !dc || !card.kind || !readyToSave(card, dc)) return false;
    if (card.replace === false) {
      patch(card.key, { status: "skipped" });
      return true;
    }
    patch(card.key, { status: "saving" });
    const { changes } = proposedChanges(card, dc, ctx.canSavePrivate, { t: t.changes, yes: tc.yes, no: tc.no, f: fmt });
    const res = await saveUploadedDocument({
      driverId: dc.id,
      kind: card.kind,
      partnerId: card.partnerId,
      number: card.number,
      issuedOn: card.issuedOn,
      expiresOn: card.expiresOn,
      scans: card.scans,
      replace: card.replace === true,
      changes: chosenChanges(card, changes),
    }).catch(() => ({ ok: false as const, error: tf.offline, exists: false }));
    if (!res.ok) {
      patch(card.key, { status: "open", error: res.error });
      return false;
    }
    patch(card.key, { status: "saved", savedTo: dc.name, warnings: res.warnings });
    // The driver's file changed: read it again before another document of theirs is compared.
    setDriverCtx((m) => {
      const next = { ...m };
      delete next[dc.id];
      return next;
    });
    return true;
  };

  // ── Fines ─────────────────────────────────────────────────────────────────
  const lookupFine = async (fine: FineItem) => {
    const key = fineLookupKey(fine);
    patchFine(fine.key, { looking: true });
    const m = await lookupFineDriver(fine.plate, fine.occurredOn, fine.occurredAt).catch(() => null);
    setFines((fs) =>
      fs.map((f) => {
        // Typed on since: the newer lookup decides.
        if (f.key !== fine.key || fineLookupKey(f) !== key) return f;
        if (!m) return { ...f, looking: false, lookedUp: key, error: tf.offline };
        const driverId = f.byHand ? f.driverId : m.confidence === "none" ? null : (m.candidates[0]?.id ?? null);
        return { ...f, ...m, driverId, looking: false, lookedUp: key, error: null };
      }),
    );
  };

  const saveFine = async (fine: FineItem): Promise<boolean> => {
    if (!fineReady(fine, canSaveFines) || !fine.driverId) return false;
    patchFine(fine.key, { status: "saving" });
    const res = await saveUploadedFine({
      driverId: fine.driverId,
      vehicleId: fine.vehicle?.id ?? null,
      plate: fine.plate,
      occurredOn: fine.occurredOn,
      occurredAt: fine.occurredAt.trim(),
      amount: parseNum(fine.amount) ?? 0,
      reference: fine.reference,
      description: fine.description,
      location: fine.location,
      dueOn: fine.dueOn,
      scans: fine.scans,
    }).catch(() => ({ ok: false as const, error: tf.offline }));
    if (!res.ok) {
      patchFine(fine.key, { status: "open", error: res.error });
      return false;
    }
    const who = ctx?.drivers.find((d) => d.id === fine.driverId)?.name ?? "";
    patchFine(fine.key, { status: "saved", savedTo: who, warnings: res.warnings });
    return true;
  };

  const confirmAll = async () => {
    setBulk(true);
    for (const c of ready) await saveCard(c);
    for (const f of readyFines) await saveFine(f);
    setBulk(false);
  };

  const addNew = (card: Card) => {
    // Other documents of the same person in this upload go along.
    const who = fold(card.holder.name);
    const same = openCards.filter((c) => c.key === card.key || (who && fold(c.holder.name) === who));
    setAddFor({ keys: same.map((c) => c.key), files: same.flatMap((c) => c.scans.map((p) => files[p]).filter(Boolean)) });
  };

  // The AI calls files "File 3": name them as the person knows them.
  const named = notes?.replace(/\bFile (\d+)\b/g, (m, n) => scans[uploaded[Number(n) - 1]]?.name ?? m) ?? null;
  const unusedNames = unused.map((p) => scans[p]?.name ?? p);
  const unusedSaid = !!named && unusedNames.every((n) => named.includes(n));

  const matched = cards.filter((c) => c.confidence === "high").length + fines.filter((f) => f.confidence === "high").length;
  const saved =
    cards.filter((c) => c.status === "saved" || c.status === "newDriver").length + fines.filter((f) => f.status === "saved").length;

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (confirmClose) setConfirmClose(false);
        else close();
      }}
      style={{
        width: "min(980px, calc(100vw - 32px))",
        height: phase.kind === "review" ? "min(860px, calc(100vh - 48px))" : "auto",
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
        <div
          style={{ display: "flex", alignItems: "center", gap: 12, padding: "18px 24px 14px", borderBottom: "1px solid var(--row-line)" }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id={titleId} style={{ margin: 0, font: `700 19px ${F.display}`, letterSpacing: "-.015em" }}>
              {t.title}
            </h2>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
              {phase.kind === "review" ? t.summary(cards.length + fines.length, matched, saved) : t.intro}
            </div>
          </div>
          <button
            type="button"
            aria-label={tc.close}
            onClick={() => close()}
            disabled={busy}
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

        <div
          style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "18px 24px 20px", display: "flex", flexDirection: "column", gap: 14 }}
        >
          {!ctx ? (
            <div
              style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, color: "var(--muted)", padding: "40px 0" }}
            >
              <span className="spin" aria-hidden="true" style={spinner} />
              {tc.loadingDots}
            </div>
          ) : phase.kind !== "review" ? (
            <>
              {!ctx.canUpload && <Notice tone="warn">{tf.notAllowed}</Notice>}
              {error && <Notice tone="crit">{error}</Notice>}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (ctx.canUpload && !busy) setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e: DragEvent) => {
                  e.preventDefault();
                  setDragging(false);
                  void onFiles([...e.dataTransfer.files]);
                }}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  gap: 12,
                  padding: "44px 24px",
                  borderRadius: 18,
                  border: `1.5px dashed ${dragging ? "var(--green)" : "var(--line-strong)"}`,
                  background: dragging ? "var(--tint)" : "var(--head)",
                  opacity: ctx.canUpload ? 1 : 0.5,
                }}
              >
                <span
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 17,
                    display: "grid",
                    placeItems: "center",
                    background: "#063A1F",
                    color: "#D4F25A",
                  }}
                >
                  {phase.kind === "busy" ? (
                    <span className="spin" aria-hidden="true" style={{ ...spinner, width: 22, height: 22, borderTopColor: "#D4F25A" }} />
                  ) : (
                    <Icon d={ICONS.upload} size={24} />
                  )}
                </span>
                <div aria-live="polite" style={{ maxWidth: 560 }}>
                  {phase.kind === "busy" ? (
                    <>
                      <div style={{ font: `700 16px ${F.display}` }}>{phase.msg}</div>
                      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>{t.takesAMinute}</div>
                    </>
                  ) : (
                    <>
                      <div style={{ font: `700 16px ${F.display}` }}>{t.drop}</div>
                      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>{t.accepted(MAX_UPLOAD_FILES)}</div>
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
                    void onFiles([...(e.target.files ?? [])]);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={!ctx.canUpload || busy}
                  style={{ ...secondaryBtn, opacity: ctx.canUpload && !busy ? 1 : 0.55 }}
                >
                  <Icon d={ICONS.plus} size={15} strokeWidth={2.4} />
                  {tf.chooseFiles}
                </button>
              </div>
            </>
          ) : (
            <>
              {named && <Notice tone="info">{unusedSaid ? `${named} ${t.notSavedSuffix}` : named}</Notice>}
              {unused.length > 0 && !unusedSaid && <Notice tone="info">{t.unused(unused.length, unusedNames.join(", "))}</Notice>}
              {cards.map((c, i) => (
                <DocCard
                  key={c.key}
                  card={c}
                  index={i}
                  scans={scans}
                  driverCtx={c.driverId ? driverCtx[c.driverId] : undefined}
                  drivers={ctx.drivers}
                  partners={ctx.partners}
                  canPrivate={ctx.canSavePrivate}
                  disabled={bulk}
                  onChange={(p) => patch(c.key, p)}
                  onConfirm={() => void saveCard(c)}
                  onSkip={() => patch(c.key, { status: "skipped" })}
                  onUndo={() => patch(c.key, { status: "open" })}
                  onAddNew={() => addNew(c)}
                />
              ))}
              {fines.map((f, i) => (
                <FineCard
                  key={f.key}
                  fine={f}
                  index={cards.length + i}
                  scans={scans}
                  drivers={ctx.drivers}
                  canSave={canSaveFines}
                  adminFee={ctx?.fineAdminFee ?? null}
                  disabled={bulk}
                  onChange={(p) => patchFine(f.key, p)}
                  onLookup={() => void lookupFine(f)}
                  onConfirm={() => void saveFine(f)}
                  onSkip={() => patchFine(f.key, { status: "skipped" })}
                  onUndo={() => patchFine(f.key, { status: "open" })}
                />
              ))}
            </>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 24px 18px", borderTop: "1px solid var(--row-line)" }}>
          {confirmClose ? (
            <>
              <div role="alert" style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>
                {t.confirmClose(openCount)}
              </div>
              <button type="button" onClick={() => setConfirmClose(false)} style={secondaryBtn}>
                {t.keepChecking}
              </button>
              <button type="button" onClick={() => close(true)} style={{ ...primaryBtn, background: "var(--crit)" }}>
                {tc.close}
              </button>
            </>
          ) : phase.kind === "review" ? (
            <>
              <div style={{ flex: 1, fontSize: 13, color: "var(--muted)" }}>
                {openCount === 0 ? t.allHandled : t.toCheck(openCount, readyCount)}
              </div>
              {openCount === 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const rest = leftovers();
                      if (rest.length) void discardUploads(rest);
                      reset();
                    }}
                    style={secondaryBtn}
                  >
                    {t.uploadMore}
                  </button>
                  <button type="button" onClick={() => close(true)} style={primaryBtn}>
                    {tc.done}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => close()} disabled={busy} style={secondaryBtn}>
                    {tc.close}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => e.detail <= 1 && void confirmAll()}
                    disabled={busy || readyCount === 0}
                    style={{ ...primaryBtn, opacity: !busy && readyCount ? 1 : 0.5 }}
                  >
                    {bulk && <span className="spin" aria-hidden="true" style={{ ...spinner, borderTopColor: "#fff" }} />}
                    {bulk ? tc.saving : t.confirmAll(readyCount)}
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <div style={{ flex: 1 }} />
              <button type="button" onClick={() => close()} disabled={busy} style={secondaryBtn}>
                {tc.cancel}
              </button>
            </>
          )}
        </div>
      </div>

      <NewDriverDialog
        open={addFor !== null}
        initialFiles={addFor?.files}
        onSaved={(d) => {
          const keys = addFor?.keys ?? [];
          setCards((cs) => cs.map((c) => (keys.includes(c.key) ? { ...c, status: "newDriver", savedTo: d.name, error: null } : c)));
          setCtx((x) => (x ? { ...x, drivers: [...x.drivers, { id: d.id, name: d.name, employment: "Onboarding" }] } : x));
        }}
        onClose={() => setAddFor(null)}
      />
    </dialog>
  );
}
