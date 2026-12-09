"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties } from "react";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { nlClock } from "@/lib/van-check";
import { compressPhoto } from "../check/image";
import { explain } from "../check/errors";
import { D, Ic } from "./icons";

/** The bucket's own limit (migration 20261209150000). */
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * The FedEx timecard for one shift: take a photo with the phone's camera or
 * choose a photo or PDF, sent to the private "timecards" bucket. The phone's
 * own camera (a file input) needs no camera access for the app, so it works
 * where the app's camera is blocked; "Choose file" is the fallback when the
 * camera does not open at all.
 *
 * `replaceable`: still clocked in, so a sent timecard can be replaced.
 * `title`: a heading of its own instead of "FedEx timecard" (Today: the day).
 * `onSent`: told when it is sent; without it the page reloads its data.
 */
export function TimecardCard({
  shiftId,
  sentAt,
  replaceable,
  after,
  title,
  onSent,
}: {
  shiftId: string;
  sentAt: string | null;
  replaceable: boolean;
  /** Clocked out already (automatically): the text says so. */
  after?: boolean;
  title?: string;
  onSent?: (at: string) => void;
}) {
  const router = useRouter();
  const tAll = useT("driverApp");
  const t = tAll.timecard;
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  // Sent from this card, until the page's data has it too.
  const [sentHere, setSentHere] = useState<string | null>(null);
  const at = sentHere ?? sentAt;

  // Free the preview when it changes or the card goes.
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const sent = Boolean(at);
  const canSend = !sent || replaceable;

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busy) return;
    const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!pdf && !file.type.startsWith("image/")) return setError(t.errors.type);
    setBusy(true);
    setError(null);
    try {
      const blob: Blob = pdf ? file : await compressPhoto(file).catch(() => file);
      if (blob.size > MAX_BYTES) {
        setError(t.errors.tooBig);
        return;
      }
      const type = pdf ? "application/pdf" : blob.type || "image/jpeg";
      const ext = pdf ? "pdf" : type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
      const path = `${shiftId}/timecard-${Date.now()}.${ext}`;
      const supabase = createDriverBrowserClient();
      const up = await supabase.storage.from("timecards").upload(path, blob, { contentType: type, upsert: false });
      if (up.error) {
        setError(t.errors.upload);
        return;
      }
      const { data, error: err } = await supabase.rpc("driver_timecard", { shift: shiftId, path });
      if (err) {
        // Not recorded: take the file away again (the policy lets the driver remove it).
        void supabase.storage.from("timecards").remove([path]);
        setError(explain(err, tAll.check.errors));
        return;
      }
      const r = data as { at: string; replaced: string | null };
      // The timecard it replaced is no longer needed.
      if (r.replaced && r.replaced !== path) void supabase.storage.from("timecards").remove([r.replaced]);
      setPreview(pdf ? null : URL.createObjectURL(blob));
      setSentHere(r.at);
      if (onSent) onSent(r.at);
      else router.refresh();
    } catch {
      setError(t.errors.upload);
    } finally {
      setBusy(false);
    }
  };

  const tone = sent ? "ok" : "warn";
  return (
    <section
      className="glass"
      aria-live="polite"
      style={{ borderRadius: 24, padding: 16, display: "flex", flexDirection: "column", gap: 12, border: `1px solid var(--${tone}-line)` }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span
          aria-hidden="true"
          style={{
            position: "relative",
            width: 44,
            height: 44,
            borderRadius: 14,
            flex: "none",
            overflow: "hidden",
            display: "grid",
            placeItems: "center",
            background: `var(--${tone}-bg)`,
            color: `var(--${tone})`,
          }}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview (blob: URL)
            <img src={preview} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <Ic d={sent ? D.check : D.file} size={20} style={sent ? { strokeWidth: 2.6 } : undefined} />
          )}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ margin: 0, font: `700 16px ${F.display}` }}>{title ?? t.title}</h2>
          <p style={{ margin: "2px 0 0", fontSize: 13, color: sent ? "var(--muted)" : "var(--warn)", fontWeight: sent ? 500 : 600 }}>
            {sent ? `${t.sentAt(nlClock(new Date(at!)))} · ${replaceable ? t.sentBody : t.sentDone}` : after ? t.neededAfter : t.needed}
          </p>
        </div>
      </div>

      <input ref={camera} type="file" accept="image/*" capture="environment" onChange={onFile} hidden />
      <input ref={files} type="file" accept="image/*,application/pdf" onChange={onFile} hidden />

      {canSend && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
          <button type="button" className="press" disabled={busy} onClick={() => camera.current?.click()} style={sent ? secondary : primary}>
            {busy ? <span className="drv-spin" /> : <Ic d={D.camera} size={18} />}
            {busy ? t.uploading : sent ? t.replace : t.take}
          </button>
          <button type="button" className="press" disabled={busy} onClick={() => files.current?.click()} style={secondary}>
            <Ic d={D.doc} size={18} />
            {t.pick}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" style={{ margin: 0, padding: "10px 12px", borderRadius: 14, background: "var(--crit-bg)", color: "var(--crit)", fontSize: 14, fontWeight: 600 }}>
          {error}
        </p>
      )}
    </section>
  );
}

const button: CSSProperties = {
  height: 48,
  borderRadius: 14,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  font: `600 15px ${F.body}`,
  cursor: "pointer",
  padding: "0 10px",
};
const primary: CSSProperties = { ...button, border: "none", background: "#D4F25A", color: "#1B2A06" };
const secondary: CSSProperties = { ...button, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)" };
