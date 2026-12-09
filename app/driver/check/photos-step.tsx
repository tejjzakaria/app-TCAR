"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import type { DriverCheck } from "@/lib/supabase/driver";
import { nlClock, type PhotoKind } from "@/lib/van-check";
import { cameraProblem, openCamera, type CameraProblem } from "../_ui/camera-access";
import { CameraHelp } from "../_ui/camera-help";
import { D, Ic } from "../_ui/icons";
import { explain } from "./errors";
import { errorBox, h1, intro, type CheckT } from "./flow";
import { compressPhoto } from "./image";
import { GUIDE_ASPECT, markTipsSeen, PhotoTips, tipsSeen, VanGuideArt } from "./van-guide";

const ICON: Record<PhotoKind, string> = {
  front: D.front,
  back: D.back,
  left: D.side,
  right: D.side,
  interior: D.interior,
  dashboard: D.dashboard,
};

type Local = { url: string; at: Date };

const noSubscribe = () => () => {};
/** False on the server and while hydrating, true after: the camera and the tips need the browser. */
const useMounted = () =>
  useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );

/**
 * Step 2: the photos of the van today's rules ask (one to six). The app's own
 * camera opens on the first photo still missing; after "Use photo" it goes
 * straight on to the next one while the photo uploads behind it. When the
 * camera cannot start, the phone's camera takes them one by one. Once every
 * photo is in, `onAllTaken` moves the check on by itself. The first time on
 * a phone, a short "how to take good photos" screen comes before the camera;
 * the camera shows an outline of the van and a tip for each photo.
 */
export function PhotosStep({
  check,
  kinds,
  t,
  auto = true,
  onChange,
  onAllTaken,
}: {
  check: DriverCheck;
  /** The photos asked today, in order. */
  kinds: PhotoKind[];
  /** Move on by itself once every photo is in; false when the driver came back to this step. */
  auto?: boolean;
  t: CheckT;
  onChange: (photos: string[]) => void;
  onAllTaken: () => void;
}) {
  const [local, setLocal] = useState<Partial<Record<PhotoKind, Local>>>({});
  const [uploading, setUploading] = useState<Partial<Record<PhotoKind, boolean>>>({});
  const [failed, setFailed] = useState<Partial<Record<PhotoKind, boolean>>>({});
  const [error, setError] = useState<string | null>(null);
  // The kind the camera is on; null: closed.
  const [shooting, setShooting] = useState<PhotoKind | null>(() => kinds.find((k) => !check.photos.includes(k)) ?? null);
  // The app's camera did not start and the driver chose the phone's: the buttons open that one.
  const [phoneOnly, setPhoneOnly] = useState(false);
  // The tips screen: before the camera the first time on this phone, and from "Photo tips".
  const mounted = useMounted();
  const [tipsChoice, setTips] = useState<boolean | null>(null);
  const tips = tipsChoice ?? (mounted && !tipsSeen());
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<PhotoKind | null>(null);
  const photosRef = useRef(check.photos);
  useEffect(() => {
    photosRef.current = check.photos;
  }, [check.photos]);

  // Free the previews when leaving the step.
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const taken = (k: PhotoKind) => check.photos.includes(k);
  const count = kinds.filter(taken).length;
  const missing = kinds.filter((k) => !taken(k));
  const busyAny = Object.values(uploading).some(Boolean);

  const upload = useCallback(
    async (kind: PhotoKind, photo: Blob) => {
      setUploading((u) => ({ ...u, [kind]: true }));
      setFailed((f) => ({ ...f, [kind]: false }));
      const url = URL.createObjectURL(photo);
      urls.current.push(url);
      setLocal((l) => ({ ...l, [kind]: { url, at: new Date() } }));
      try {
        const blob = photo.type === "image/jpeg" && photo.size < 900_000 ? photo : await compressPhoto(photo).catch(() => photo);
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
        // Uploads finish in any order: keep every photo either list has.
        const next = [...new Set([...photosRef.current, ...((data as string[]) ?? [])])];
        photosRef.current = next;
        onChange(next);
      } catch {
        setFailed((f) => ({ ...f, [kind]: true }));
      } finally {
        setUploading((u) => ({ ...u, [kind]: false }));
      }
    },
    [check.id, onChange, t.errors],
  );

  // Every photo in, nothing uploading: on to the next step, once. Back on this
  // step with every photo in, it waits until a photo is retaken (or Continue).
  const moved = useRef(false);
  const [acted, setActed] = useState(false);
  const go = auto || acted;
  useEffect(() => {
    if (!go || moved.current || missing.length || busyAny || shooting) return;
    moved.current = true;
    onAllTaken();
  }, [go, missing.length, busyAny, shooting, onAllTaken]);

  // "Use photo" in the camera: upload it and go on to the next photo still missing.
  const use = (kind: PhotoKind, photo: Blob) => {
    setActed(true);
    void upload(kind, photo);
    const after = kinds.slice(kinds.indexOf(kind) + 1).concat(kinds.slice(0, kinds.indexOf(kind)));
    const next = after.find((k) => !taken(k) && !local[k]) ?? null;
    setShooting(next);
  };

  // The phone's camera (when the app's camera is off): one photo, then the button for the next.
  const pick = (k: PhotoKind) => {
    target.current = k;
    setError(null);
    input.current?.click();
  };
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const kind = target.current;
    e.target.value = "";
    if (!file || !kind) return;
    setActed(true);
    void upload(kind, file);
  };
  const shoot = (k: PhotoKind) => (phoneOnly ? pick(k) : setShooting(k));

  const next = missing.find((k) => !uploading[k] && !local[k]) ?? missing.find((k) => failed[k]);

  if (tips) {
    return (
      <PhotoTips
        kinds={kinds}
        t={t}
        onDone={() => {
          markTipsSeen();
          setTips(false);
          // Back to the camera it came from, or on to the next photo still missing.
          if (!shooting && next && !phoneOnly) setShooting(next);
        }}
      />
    );
  }

  return (
    <>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        <div>
          <h1 style={h1}>{t.photosTitle}</h1>
          <p style={intro}>{kinds.length === 6 ? t.photosBody : t.photosBodySome(kinds.map((k) => t.kinds[k]).join(", "))}</p>
          <button
            type="button"
            onClick={() => setTips(true)}
            style={{ marginTop: 6, padding: 0, border: 0, background: "transparent", color: "var(--green)", font: `600 14px ${F.body}`, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Ic d={D.sun} size={16} />
            {t.photoTips.open}
          </button>
        </div>
        <div style={{ textAlign: "right", flex: "none" }} aria-live="polite">
          <div style={{ font: `700 24px ${F.display}` }}>
            {count}
            <span style={{ color: "var(--faint)" }}>/{kinds.length}</span>
          </div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.taken}</div>
        </div>
      </div>

      <input ref={input} type="file" accept="image/*" capture="environment" onChange={onFile} hidden />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        {kinds.map((k) => {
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
              onClick={() => (busyK ? undefined : shoot(k))}
              aria-label={`${label}: ${sub}`}
              style={{
                position: "relative",
                height: kinds.length > 2 ? 120 : 150,
                padding: 12,
                borderRadius: 20,
                cursor: "pointer",
                textAlign: "left",
                font: "inherit",
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                color: done || mine ? "#FFFFFF" : "var(--text)",
                background: done || mine ? "rgba(6,58,31,.88)" : "var(--glass)",
                border: bad ? "1.5px solid var(--crit)" : done ? "1.5px solid rgba(212,242,90,.5)" : "1.5px dashed var(--line-strong)",
                backdropFilter: "blur(20px)",
                WebkitBackdropFilter: "blur(20px)",
              }}
            >
              {mine && (
                // eslint-disable-next-line @next/next/no-img-element -- a local preview (blob: URL)
                <img src={mine.url} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.45 }} />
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

      {error && (
        <p role="alert" style={errorBox}>
          {error}
        </p>
      )}

      <div style={{ marginTop: "auto" }}>
        {next ? (
          <button type="button" className="drv-cta press" onClick={() => shoot(next)}>
            <Ic d={D.camera} size={18} />
            {t.takeNext(t.kinds[next])}
          </button>
        ) : missing.length > 0 || busyAny ? (
          <p style={{ ...intro, textAlign: "center", display: "flex", gap: 8, justifyContent: "center", alignItems: "center" }}>
            <span className="drv-spin" /> {t.uploading}
          </p>
        ) : (
          !go && (
            <button type="button" className="drv-cta press" onClick={() => setActed(true)}>
              {t.continueOn}
              <Ic d={D.arrow} size={18} />
            </button>
          )
        )}
      </div>

      {mounted && shooting && !tips && (
        <VanCamera
          kind={shooting}
          n={kinds.indexOf(shooting) + 1}
          of={kinds.length}
          t={t}
          onUse={(photo) => use(shooting, photo)}
          onTips={() => setTips(true)}
          onPhoneCamera={() => {
            const k = shooting;
            setShooting(null);
            setPhoneOnly(true);
            pick(k);
          }}
          onClose={() => setShooting(null)}
        />
      )}
    </>
  );
}

/**
 * The app's own camera over the whole screen, for one van photo at a time:
 * the shutter, then the picture with "Retake" and "Use photo". The camera
 * keeps running from one photo to the next. When it cannot start it says
 * why and offers the phone's own camera.
 */
function VanCamera({
  kind,
  n,
  of,
  t,
  onUse,
  onTips,
  onPhoneCamera,
  onClose,
}: {
  kind: PhotoKind;
  n: number;
  of: number;
  t: CheckT;
  onUse: (photo: Blob) => void;
  onTips: () => void;
  onPhoneCamera: () => void;
  onClose: () => void;
}) {
  const tc = useT("driverApp").camera;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "on" | "off">("starting");
  const [problem, setProblem] = useState<CameraProblem | null>(null);
  const [stillBlocked, setStillBlocked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The picture just taken, waiting for "Use photo" or "Retake".
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);
  const [taking, setTaking] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    (async () => {
      try {
        stream = await openCamera({ facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } });
        if (stopped) return stream.getTracks().forEach((tr) => tr.stop());
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => {});
        setState("on");
        setProblem(null);
        setStillBlocked(false);
      } catch (err) {
        if (!stopped) {
          const why = cameraProblem(err);
          setProblem(why);
          setStillBlocked(attempt > 0 && why === "blocked");
          setState("off");
        }
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [attempt]);

  // Free the picture's preview when the camera closes with one waiting.
  const shotUrl = useRef<string | null>(null);
  useEffect(() => {
    shotUrl.current = shot?.url ?? null;
  }, [shot]);
  useEffect(
    () => () => {
      if (shotUrl.current) URL.revokeObjectURL(shotUrl.current);
    },
    [],
  );

  // No scrolling the page behind the camera.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  const take = () => {
    const video = videoRef.current;
    if (!video || state !== "on" || taking || video.readyState < 2 || !video.videoWidth) return;
    setTaking(true);
    // At upload size (1600 px on the long side, as compressPhoto keeps it).
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (b) => {
        canvas.width = 0;
        canvas.height = 0;
        setTaking(false);
        if (b) {
          navigator.vibrate?.(15);
          setShot({ blob: b, url: URL.createObjectURL(b) });
        }
      },
      "image/jpeg",
      0.8,
    );
  };

  const help = state !== "on" && problem !== null;
  const label = t.kinds[kind];

  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", flexDirection: "column" }}>
      <div className="drv-cam" role="group" aria-label={t.shotOf(label, n, of)}>
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          disablePictureInPicture
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: state === "on" && !shot ? 1 : 0 }}
        />
        {shot && (
          // eslint-disable-next-line @next/next/no-img-element -- the photo just taken (blob: URL)
          <img src={shot.url} alt={label} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
        )}

        <header className="drv-cam-top">
          <button type="button" className="press drv-cam-round" aria-label={t.closeCamera} onClick={onClose}>
            <Ic d={D.close} size={20} />
          </button>
          <h2 style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 16, fontWeight: 700, textAlign: "center", textShadow: "0 1px 6px rgba(0,0,0,.6)" }}>
            {t.shotOf(label, n, of)}
          </h2>
          {shot ? (
            <span style={{ width: 44 }} aria-hidden="true" />
          ) : (
            <button type="button" className="press drv-cam-round" aria-label={t.photoTips.open} onClick={onTips}>
              <Ic d={D.sun} size={20} />
            </button>
          )}
        </header>

        <div className="drv-cam-mid" style={help ? { justifyContent: "flex-start", overflowY: "auto", paddingTop: 8, paddingBottom: 8 } : undefined}>
          {help && problem ? (
            <CameraHelp
              tone="dark"
              problem={problem}
              retrying={state === "starting"}
              stillBlocked={stillBlocked}
              onRetry={() => {
                setState("starting");
                setAttempt((x) => x + 1);
              }}
              fallback={{ label: tc.phoneCamera, onClick: onPhoneCamera }}
            />
          ) : (
            <>
              {!shot && (
                // The outline of the van for this photo; the area around it darkened.
                <div
                  style={{
                    position: "relative",
                    width: `min(100%, ${Math.round(GUIDE_ASPECT[kind] * 52)}dvh)`,
                    maxWidth: 520,
                    aspectRatio: String(GUIDE_ASPECT[kind]),
                    marginTop: "auto",
                    borderRadius: 18,
                    boxShadow: state === "on" ? "0 0 0 100vmax rgba(0,0,0,.4)" : "none",
                  }}
                >
                  {(["tl", "tr", "bl", "br"] as const).map((c) => (
                    <span key={c} aria-hidden="true" className={`drv-cam-corner ${c}`} />
                  ))}
                  <VanGuideArt
                    kind={kind}
                    style={{ position: "absolute", inset: "6%", width: "88%", height: "88%", color: "#fff", opacity: state === "on" ? 0.75 : 0.9 }}
                  />
                </div>
              )}
              <div
                role="status"
                style={{
                  position: "relative",
                  margin: shot ? "auto 0 0" : "0",
                  maxWidth: 360,
                  padding: "8px 14px",
                  borderRadius: 14,
                  background: "rgba(0,0,0,.5)",
                  textAlign: "center",
                  lineHeight: 1.45,
                }}
              >
                <div style={{ fontSize: 14, fontWeight: 700 }}>{state === "starting" ? t.cameraStarting : shot ? t.checkShot : t.guides[kind]}</div>
                {state !== "starting" && (
                  <div style={{ fontSize: 13, fontWeight: 500, opacity: 0.85, marginTop: 2 }}>{shot ? t.checkShotHow[kind] : t.tips[kind]}</div>
                )}
              </div>
            </>
          )}
        </div>

        <footer className="drv-cam-bottom" style={{ gap: 12 }}>
          {shot ? (
            <>
              <button
                type="button"
                className="press"
                onClick={() => setShot((s) => (s && URL.revokeObjectURL(s.url), null))}
                style={{ ...camBtn, background: "rgba(255,255,255,.16)", color: "#fff" }}
              >
                {t.retake}
              </button>
              <button
                type="button"
                className="press"
                onClick={() => {
                  // The parent takes the blob and moves to the next photo; the preview URL stays with the grid's own.
                  const b = shot.blob;
                  URL.revokeObjectURL(shot.url);
                  setShot(null);
                  onUse(b);
                }}
                style={{ ...camBtn, background: "#D4F25A", color: "#1B2A06" }}
              >
                <Ic d={D.check} size={18} style={{ strokeWidth: 2.6 }} />
                {t.usePhoto}
              </button>
            </>
          ) : (
            !help && (
              <button type="button" className="press drv-cam-shutter" aria-label={t.shutter} disabled={state !== "on" || taking} onClick={take}>
                <span aria-hidden="true" />
              </button>
            )
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}

const camBtn = {
  flex: 1,
  maxWidth: 200,
  height: 56,
  border: 0,
  borderRadius: 16,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  font: `700 16px ${F.body}`,
  cursor: "pointer",
} as const;
