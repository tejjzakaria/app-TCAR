"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { F } from "@/lib/fonts";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import type { DriverCheck } from "@/lib/supabase/driver";
import { nlClock, PHOTO_KINDS, type PhotoKind } from "@/lib/van-check";
import { D, Ic } from "../_ui/icons";
import { explain } from "./errors";
import { errorBox, h1, intro, type CheckT } from "./flow";
import { compressPhoto } from "./image";

const ICON: Record<PhotoKind, string> = {
  front: D.front,
  back: D.back,
  left: D.side,
  right: D.side,
  interior: D.interior,
  dashboard: D.dashboard,
};

type Local = { url: string; at: Date };

/** Step 2: six photos of the van and the damage report. */
export function PhotosStep({
  check,
  t,
  onChange,
  onDone,
}: {
  check: DriverCheck;
  t: CheckT;
  onChange: (photos: string[]) => void;
  onDone: (c: DriverCheck) => void;
}) {
  const [local, setLocal] = useState<Partial<Record<PhotoKind, Local>>>({});
  const [uploading, setUploading] = useState<Partial<Record<PhotoKind, boolean>>>({});
  const [failed, setFailed] = useState<Partial<Record<PhotoKind, boolean>>>({});
  const [damage, setDamage] = useState(Boolean(check.damage));
  const [note, setNote] = useState(check.damageNote ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<PhotoKind | null>(null);

  // Free the previews when leaving the step.
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const taken = (k: PhotoKind) => check.photos.includes(k);
  const count = PHOTO_KINDS.filter(taken).length;
  const next = PHOTO_KINDS.find((k) => !taken(k));

  const take = (k: PhotoKind) => {
    if (uploading[k]) return;
    target.current = k;
    setError(null);
    input.current?.click();
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const kind = target.current;
    e.target.value = "";
    if (!file || !kind) return;
    setUploading((u) => ({ ...u, [kind]: true }));
    setFailed((f) => ({ ...f, [kind]: false }));
    try {
      const blob = await compressPhoto(file).catch(() => file);
      const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
      const path = `${check.id}/${kind}-${Date.now()}.${ext}`;
      const supabase = createDriverBrowserClient();
      const up = await supabase.storage.from("van-checks").upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: false });
      if (up.error) throw new Error(up.error.message);
      const { data, error: err } = await supabase.rpc("driver_van_check_photo", { check_id: check.id, kind, path });
      if (err) {
        setError(explain(err, t.errors));
        throw new Error(err.message);
      }
      const url = URL.createObjectURL(blob);
      urls.current.push(url);
      setLocal((l) => ({ ...l, [kind]: { url, at: new Date() } }));
      onChange(data as string[]);
    } catch {
      setFailed((f) => ({ ...f, [kind]: true }));
    } finally {
      setUploading((u) => ({ ...u, [kind]: false }));
    }
  };

  const finish = async () => {
    if (busy) return;
    if (damage && !note.trim()) return setError(t.errors.describe);
    setBusy(true);
    setError(null);
    const { data, error: err } = await createDriverBrowserClient().rpc("driver_van_check_finish", {
      check_id: check.id,
      damage,
      note: damage ? note.trim() : null,
    });
    setBusy(false);
    if (err) return setError(explain(err, t.errors));
    onDone({ ...check, damage, damageNote: damage ? note.trim() : null, completedAt: data as string });
  };

  return (
    <>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        <div>
          <h1 style={h1}>{t.photosTitle}</h1>
          <p style={intro}>{t.photosBody}</p>
        </div>
        <div style={{ textAlign: "right", flex: "none" }} aria-live="polite">
          <div style={{ font: `700 24px ${F.display}` }}>
            {count}
            <span style={{ color: "var(--faint)" }}>/6</span>
          </div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.taken}</div>
        </div>
      </div>

      <input ref={input} type="file" accept="image/*" capture="environment" onChange={onFile} hidden />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        {PHOTO_KINDS.map((k) => {
          const done = taken(k);
          const busyK = uploading[k];
          const bad = failed[k];
          const mine = local[k];
          const label = t.kinds[k];
          const sub = busyK
            ? t.uploading
            : bad
              ? t.errors.upload
              : done
                ? mine
                  ? t.takenAt(nlClock(mine.at))
                  : t.takenBefore
                : k === "dashboard"
                  ? t.showMileage
                  : t.tapToTake;
          return (
            <button
              key={k}
              type="button"
              className="press"
              onClick={() => take(k)}
              aria-label={`${label}: ${sub}`}
              style={{
                position: "relative",
                height: 136,
                padding: 12,
                borderRadius: 20,
                cursor: "pointer",
                textAlign: "left",
                font: "inherit",
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                color: done ? "#FFFFFF" : "var(--text)",
                background: done ? "rgba(6,58,31,.88)" : "var(--glass)",
                border: bad ? "1.5px solid var(--crit)" : done ? "1.5px solid rgba(212,242,90,.5)" : "1.5px dashed var(--line-strong)",
                backdropFilter: "blur(20px)",
                WebkitBackdropFilter: "blur(20px)",
              }}
            >
              {mine && (
                // eslint-disable-next-line @next/next/no-img-element -- a local preview (blob: URL)
                <img
                  src={mine.url}
                  alt=""
                  style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.45 }}
                />
              )}
              <span style={{ position: "relative", display: "flex", justifyContent: "space-between", alignItems: "flex-start", width: "100%" }}>
                <Ic d={ICON[k]} size={26} style={k === "right" ? { transform: "scaleX(-1)" } : undefined} />
                <span
                  className={done ? "drv-pop" : undefined}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    display: "grid",
                    placeItems: "center",
                    background: done ? "#D4F25A" : "var(--chip)",
                    color: done ? "#1B2A06" : "var(--text2)",
                  }}
                >
                  {busyK ? <span className="drv-spin" /> : <Ic d={done ? D.check : D.camera} size={15} style={{ strokeWidth: done ? 2.6 : 1.9 }} />}
                </span>
              </span>
              <span style={{ position: "relative" }}>
                <span style={{ display: "block", fontSize: 15, fontWeight: 700 }}>{label}</span>
                <span style={{ display: "block", fontSize: 12, opacity: 0.85, marginTop: 2 }}>{sub}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="glass" style={{ borderRadius: 20, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer", fontSize: 15, fontWeight: 600, minHeight: 32 }}>
          <input
            type="checkbox"
            checked={damage}
            onChange={(e) => setDamage(e.target.checked)}
            style={{ width: 20, height: 20, margin: 0, accentColor: "var(--btn)" }}
          />
          {t.damage}
        </label>
        {damage && (
          <>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 1000))}
              placeholder={t.damagePlaceholder}
              aria-label={t.damage}
              style={{
                minHeight: 76,
                padding: 12,
                borderRadius: 14,
                border: "1px solid var(--line)",
                background: "var(--field)",
                font: `400 16px ${F.body}`,
                color: "var(--text)",
                resize: "none",
              }}
            />
            <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.damageHint}</div>
          </>
        )}
      </div>

      {error && (
        <p role="alert" style={errorBox}>
          {error}
        </p>
      )}

      <div style={{ marginTop: "auto" }}>
        {next ? (
          <button type="button" className="drv-cta press" onClick={() => take(next)} disabled={Boolean(uploading[next])}>
            <Ic d={D.camera} size={18} />
            {t.takeNext(t.kinds[next])}
          </button>
        ) : (
          <button type="button" className="drv-cta press" onClick={finish} disabled={busy || Object.values(uploading).some(Boolean)}>
            {busy ? "…" : t.continueClock}
            <Ic d={D.arrow} size={18} />
          </button>
        )}
      </div>
    </>
  );
}
