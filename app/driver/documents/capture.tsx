"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { compressPhoto } from "../check/image";
import { D, Ic } from "../_ui/icons";
import { GuideArt, LiveCamera, guideFor, type Guide } from "./camera";

/** Documents with a front and a back: both sides are asked for. */
const TWO_SIDED = new Set(["ID card", "Driving licence", "Residence permit"]);
/** What a driver can send from "Upload another document" (badges need a partner). */
const SENDABLE = [
  "Selfie",
  "ID card",
  "Passport",
  "Driving licence",
  "Residence permit",
  "VOG certificate",
  "BSN registration",
  "KIWA statement",
  "NIWO certificate",
  "Dangerous goods training",
  "Partner badge",
] as const;

type Slot = "front" | "back" | "page" | "extra";

/** A number for this send's photo names, so they never overwrite an earlier photo. */
const uploadStamp = () => Date.now();

/** The document types the driver may send from files (set by the office per document); the rest only with the app's camera. */
const FilesAllowed = createContext<readonly string[]>([]);

/** Wraps a page whose photo buttons offer files only for these document types. */
export function PhotoSource({ files, children }: { files: readonly string[]; children: ReactNode }) {
  return <FilesAllowed.Provider value={files}>{children}</FilesAllowed.Provider>;
}
type Shot = { blob: Blob; url: string };
type Doc = { type: string; partnerId: string | null };

/**
 * A button that opens the photo sheet for one document (doc given), or for a
 * document the driver picks (doc left out).
 */
export function CaptureButton({
  driverId,
  doc,
  partners,
  label,
  look = "cta",
}: {
  driverId: string;
  doc?: Doc;
  partners: { id: string; name: string }[];
  label: string;
  look?: "cta" | "link" | "icon";
}) {
  const [open, setOpen] = useState(false);
  const style: CSSProperties =
    look === "cta"
      ? { height: 54 }
      : look === "icon"
        ? { width: 44, height: 44, borderRadius: 14, display: "grid", placeItems: "center", background: "var(--field)", color: "var(--green)", flex: "none" }
        : { height: 50, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontWeight: 600, fontSize: 15 };
  return (
    <>
      <button
        type="button"
        className={look === "cta" ? "drv-cta press" : look === "link" ? "glass press" : "press"}
        aria-label={look === "icon" ? label : undefined}
        onClick={() => setOpen(true)}
        style={look === "link" ? { ...style, borderRadius: 18, color: "var(--green)", border: "none" } : { ...style, border: look === "icon" ? "none" : undefined }}
      >
        <Ic d={look === "link" ? D.plus : D.camera} size={look === "icon" ? 19 : 20} />
        {look !== "icon" && label}
      </button>
      {open && <Sheet driverId={driverId} doc={doc} partners={partners} onClose={() => setOpen(false)} />}
    </>
  );
}

function Sheet({ driverId, doc, partners, onClose }: { driverId: string; doc?: Doc; partners: { id: string; name: string }[]; onClose: () => void }) {
  const tAll = useT("driverApp").docs;
  const t = tAll.capture;
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [type, setType] = useState<string | null>(doc?.type ?? null);
  const [partner, setPartner] = useState<string | null>(doc?.partnerId ?? (partners.length === 1 ? partners[0].id : null));
  const [shots, setShots] = useState<Partial<Record<Slot, Shot>>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const filesFor = useContext(FilesAllowed);
  // The slot whose photo the camera is taking: the sheet shows the camera, full screen.
  const [camera, setCamera] = useState<Slot | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  // Free the previews when the sheet goes.
  const shotsRef = useRef(shots);
  useEffect(() => {
    shotsRef.current = shots;
  }, [shots]);
  useEffect(() => () => Object.values(shotsRef.current).forEach((s) => s && URL.revokeObjectURL(s.url)), []);

  const two = type ? TWO_SIDED.has(type) : false;
  const selfie = type === "Selfie";
  const slots: Slot[] = two ? ["front", "back"] : selfie ? ["page"] : ["page", "extra"];
  const required: Slot[] = two ? ["front", "back"] : ["page"];
  const name = (ty: string, p: string | null) => {
    const pn = partners.find((x) => x.id === p)?.name;
    return ty === "Partner badge" && pn ? tAll.badge(pn) : (tAll.names[ty] ?? ty);
  };

  async function pick(slot: Slot, file: Blob | undefined) {
    if (!file) return;
    setError(null);
    try {
      const blob = await compressPhoto(file);
      setShots((s) => {
        if (s[slot]) URL.revokeObjectURL(s[slot]!.url);
        return { ...s, [slot]: { blob, url: URL.createObjectURL(blob) } };
      });
    } catch {
      setError(t.errors.upload);
    }
  }

  async function send() {
    if (!type) return;
    if (required.some((s) => !shots[s])) {
      setError(two ? t.needSides : t.needPhoto);
      return;
    }
    setBusy(true);
    setError(null);
    const supabase = createDriverBrowserClient();
    const paths: string[] = [];
    const stamp = uploadStamp();
    for (const [i, slot] of slots.entries()) {
      const shot = shots[slot];
      if (!shot) continue;
      const path = `app/${driverId}/${slot}-${stamp + i}.jpg`;
      const up = await supabase.storage.from("driver-documents").upload(path, shot.blob, { contentType: "image/jpeg", upsert: false });
      if (up.error) {
        if (paths.length) await supabase.storage.from("driver-documents").remove(paths);
        setBusy(false);
        setError(t.errors.upload);
        return;
      }
      paths.push(path);
    }
    const { error: err } = await supabase.rpc("driver_document_submit", {
      doc_type: type,
      partner: type === "Partner badge" ? partner : null,
      photos: paths,
      note: note.trim() || null,
    });
    if (err) {
      await supabase.storage.from("driver-documents").remove(paths);
      setBusy(false);
      setError(t.errors.send);
      return;
    }
    ref.current?.close();
    onClose();
    router.refresh();
  }

  const choosing = !doc && (!type || (type === "Partner badge" && !partner));

  return (
    <dialog
      ref={ref}
      className={camera && type ? "drv-sheet drv-sheet-cam" : "drv-sheet"}
      aria-labelledby={camera && type ? undefined : "drv-sheet-title"}
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        // Escape (or back) while the camera shows: back to the sheet, not closing it.
        if (camera) {
          e.preventDefault();
          setCamera(null);
        } else if (busy) e.preventDefault();
      }}
    >
      {camera && type ? (
        <LiveCamera
          guide={guideFor(type, camera)}
          title={selfie ? t.selfie : `${name(type, partner)} · ${t[camera]}`}
          onShot={(photo) => pick(camera, photo)}
          onClose={() => setCamera(null)}
        />
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <h2 id="drv-sheet-title" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
              {type && !choosing ? name(type, partner) : t.whichDoc}
            </h2>
            <button
              type="button"
              className="press"
              aria-label={t.close}
              disabled={busy}
              onClick={() => ref.current?.close()}
              style={{ width: 40, height: 40, borderRadius: 12, border: "none", background: "var(--field)", color: "var(--text)", display: "grid", placeItems: "center" }}
            >
              <Ic d={D.close} size={18} />
            </button>
          </div>

          {choosing ? (
            <>
              {!type || type !== "Partner badge" ? (
                <Chips label={t.whichDoc}>
                  {SENDABLE.filter((ty) => ty !== "Partner badge" || partners.length > 0).map((ty) => (
                    <Chip key={ty} on={type === ty} onClick={() => setType(ty)}>
                      {tAll.names[ty] ?? ty}
                    </Chip>
                  ))}
                </Chips>
              ) : (
                <Chips label={t.whichPartner}>
                  {partners.map((p) => (
                    <Chip key={p.id} on={partner === p.id} onClick={() => setPartner(p.id)}>
                      {p.name}
                    </Chip>
                  ))}
                </Chips>
              )}
        </>
      ) : (
        <>
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>{two ? tAll.tipSides : selfie ? tAll.tipSelfie : tAll.tipPage}</p>
          <div style={{ display: "grid", gridTemplateColumns: selfie ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))", gap: 10 }}>
            {slots.map((slot) => (
              <PhotoSlot
                key={slot}
                label={selfie ? t.selfie : t[slot]}
                guide={guideFor(type!, slot)}
                optional={!required.includes(slot)}
                optionalText={t.optional}
                hint={t.tapToTake}
                retake={t.retake}
                fromFiles={filesFor.includes(type!) ? t.fromFiles : null}
                shot={shots[slot]}
                disabled={busy}
                onCamera={() => setCamera(slot)}
                onPick={(f) => pick(slot, f)}
              />
            ))}
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600 }}>
            {t.note}
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
              placeholder={t.notePh}
              disabled={busy}
              style={{ height: 46, padding: "0 12px", borderRadius: 14, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)", fontSize: 16 }}
            />
          </label>
        </>
      )}

      {error && (
        <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--crit)" }}>
          {error}
        </p>
      )}

      {!choosing && (
        <button type="button" className="drv-cta press" style={{ height: 54 }} disabled={busy} onClick={send}>
          {busy && <span className="drv-spin" aria-hidden="true" />}
          {busy ? t.sending : t.send}
        </button>
      )}
      {!doc && type && !choosing && (
        <button
          type="button"
          className="drv-btn2 press"
          style={{ height: 48 }}
          disabled={busy}
          onClick={() => {
            setType(null);
            setPartner(partners.length === 1 ? partners[0].id : null);
          }}
        >
          {t.whichDoc}
        </button>
      )}
        </>
      )}
    </dialog>
  );
}

function Chips({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {children}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="press"
      aria-pressed={on}
      onClick={onClick}
      style={{
        minHeight: 44,
        padding: "8px 14px",
        borderRadius: 14,
        fontSize: 15,
        fontWeight: 600,
        border: `1px solid ${on ? "#063A1F" : "var(--line)"}`,
        background: on ? "#063A1F" : "var(--field)",
        color: on ? "#FFFFFF" : "var(--text)",
      }}
    >
      {children}
    </button>
  );
}

/**
 * One photo to take: shows how the document should look until there is a
 * photo. Tapping opens the app's camera; "Choose from files" shows only when
 * the office allows photos from files.
 */
function PhotoSlot({
  label,
  guide,
  optional,
  optionalText,
  hint,
  retake,
  fromFiles,
  shot,
  disabled,
  onCamera,
  onPick,
}: {
  label: string;
  guide: Guide;
  optional: boolean;
  optionalText: string;
  hint: string;
  retake: string;
  /** The "Choose from files" text, or null when only the camera is allowed. */
  fromFiles: string | null;
  shot: Shot | undefined;
  disabled: boolean;
  onCamera: () => void;
  onPick: (f: File | undefined) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <span style={{ fontSize: 13, fontWeight: 600 }}>
        {label}
        {optional && <span style={{ color: "var(--muted)", fontWeight: 500 }}> · {optionalText}</span>}
      </span>
      <button
        type="button"
        className="press"
        disabled={disabled}
        onClick={onCamera}
        aria-label={shot ? `${retake}: ${label}` : `${hint}: ${label}`}
        style={{
          position: "relative",
          aspectRatio: "4 / 3",
          borderRadius: 16,
          overflow: "hidden",
          border: shot ? "none" : "2px dashed var(--line)",
          background: "var(--field)",
          color: "var(--muted)",
          display: "grid",
          placeItems: "center",
          padding: 0,
        }}
      >
        {shot ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- a local preview (blob: URL) */}
            <img src={shot.url} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
            <span
              style={{
                position: "absolute",
                right: 6,
                bottom: 6,
                padding: "4px 8px",
                borderRadius: 99,
                background: "rgba(0,0,0,.6)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {retake}
            </span>
          </>
        ) : (
          <span
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 8,
              width: "100%",
              height: "100%",
              boxSizing: "border-box",
              padding: 10,
              fontSize: 12,
              fontWeight: 600,
              textAlign: "center",
            }}
          >
            <GuideArt guide={guide} style={{ flex: 1, minHeight: 0, width: "78%", color: "var(--green)", opacity: 0.7 }} />
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Ic d={D.camera} size={16} />
              {hint}
            </span>
          </span>
        )}
      </button>
      {fromFiles && (
        <>
          <button
            type="button"
            className="press"
            disabled={disabled}
            onClick={() => input.current?.click()}
            style={{
              minHeight: 36,
              padding: 0,
              border: 0,
              background: "none",
              color: "var(--green)",
              fontSize: 13,
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <Ic d={D.file} size={15} />
            {fromFiles}
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              onPick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </>
      )}
    </div>
  );
}

/** "Undo" on a document waiting for review: takes it back and removes its photos. */
export function UndoSubmission({ id, label }: { id: string; label: string }) {
  const t = useT("driverApp").docs.capture;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
      <button
        type="button"
        className="drv-btn2 press"
        disabled={busy}
        style={{ height: 40, padding: "0 14px", fontSize: 14 }}
        onClick={async () => {
          setBusy(true);
          setError(false);
          const supabase = createDriverBrowserClient();
          const { data, error: err } = await supabase.rpc("driver_document_withdraw", { submission: id });
          if (err) {
            setBusy(false);
            setError(true);
            router.refresh();
            return;
          }
          const paths = (data as string[] | null) ?? [];
          if (paths.length) await supabase.storage.from("driver-documents").remove(paths);
          router.refresh();
        }}
      >
        {label}
      </button>
      {error && (
        <span role="alert" style={{ fontSize: 12, color: "var(--crit)", fontWeight: 600, maxWidth: 200, textAlign: "right" }}>
          {t.errors.undo}
        </span>
      )}
    </span>
  );
}
