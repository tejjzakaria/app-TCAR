"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useT } from "@/lib/i18n/client";
import { cameraProblem, openCamera, type CameraProblem } from "../_ui/camera-access";
import { CameraHelp } from "../_ui/camera-help";
import { D, Ic } from "../_ui/icons";
import { DOC_MARGIN, boxInVideo, docFits, faceFits } from "./fit";

/** How a document photo should look: the frame and the drawing shown over the camera. */
export type Guide = "cardFront" | "cardBack" | "passport" | "page" | "face";

/** Documents with a front and a back, the size of a bank card. */
const CARDS = new Set(["ID card", "Driving licence", "Residence permit"]);

/** The guide for one photo of a document ("front", "back", "page" or "extra"). */
export function guideFor(type: string, slot: string): Guide {
  if (type === "Selfie") return "face";
  if (CARDS.has(type)) return slot === "back" ? "cardBack" : "cardFront";
  if (type === "Passport") return "passport";
  if (type === "Partner badge") return "cardFront";
  return "page";
}

/** The guide's colour while the picture lines up with it. */
const FITS = "#4ade80";

/** Width ÷ height of each guide: a bank card (85.6 × 54 mm), a passport page (125 × 88 mm), A4, a face. */
const RATIO: Record<Guide, number> = { cardFront: 85.6 / 54, cardBack: 85.6 / 54, passport: 125 / 88, page: 210 / 297, face: 3 / 4 };

/**
 * A line drawing of the document (or a head and shoulders for a selfie):
 * in the empty photo slot, and over the live camera inside the frame.
 */
export function GuideArt({ guide, style }: { guide: Guide; style?: CSSProperties }) {
  const line = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    vectorEffect: "non-scaling-stroke",
  } as const;
  const soft = { ...line, strokeOpacity: 0.6 };
  const code = { ...line, strokeDasharray: "6 5", strokeOpacity: 0.7 };
  const person = (x: number, y: number, w: number, h: number) => (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={w * 0.06} {...line} />
      <circle cx={x + w / 2} cy={y + h * 0.4} r={w * 0.2} {...soft} />
      <path
        d={`M${x + w * 0.16} ${y + h * 0.92} C${x + w * 0.2} ${y + h * 0.66} ${x + w * 0.8} ${y + h * 0.66} ${x + w * 0.84} ${y + h * 0.92}`}
        {...soft}
      />
    </g>
  );
  const bars = (x: number, ys: number[], ws: number[]) =>
    ys.map((y, i) => <path key={y} d={`M${x} ${y}h${ws[i % ws.length]}`} {...soft} />);

  if (guide === "face") {
    return (
      <svg viewBox="0 0 300 400" aria-hidden="true" style={style}>
        <ellipse cx="150" cy="168" rx="88" ry="116" {...line} strokeDasharray="10 8" />
        <path d="M118 290 v26 M182 290 v26" {...soft} />
        <path d="M24 400 C30 336 92 318 150 318 C208 318 270 336 276 400" {...line} strokeDasharray="10 8" />
        <path d="M112 150 h18 M170 150 h18 M136 214 q14 10 28 0" {...soft} />
      </svg>
    );
  }
  if (guide === "page") {
    return (
      <svg viewBox="0 0 210 297" aria-hidden="true" style={style}>
        <rect x="1" y="1" width="208" height="295" rx="6" {...line} />
        <path d="M24 30h90" {...line} strokeWidth={3} />
        {bars(24, [56, 68, 92, 104, 116, 128, 152, 164, 176, 188, 200], [162, 140, 150, 120])}
        <circle cx="62" cy="248" r="18" {...soft} />
        <path d="M120 256 c8 -14 14 -14 18 0 s10 12 18 -2 s8 -6 20 0" {...soft} />
      </svg>
    );
  }
  if (guide === "passport") {
    return (
      <svg viewBox="0 0 1250 880" aria-hidden="true" style={style}>
        <rect x="2" y="2" width="1246" height="876" rx="36" {...line} />
        <path d="M70 90h520" {...line} strokeWidth={3} />
        {person(70, 160, 300, 390)}
        {bars(430, [190, 250, 310, 370, 430, 490], [520, 380, 460, 300])}
        <path d="M70 690h1110 M70 780h1110" {...code} />
      </svg>
    );
  }
  if (guide === "cardBack") {
    return (
      <svg viewBox="0 0 856 540" aria-hidden="true" style={style}>
        <rect x="2" y="2" width="852" height="536" rx="34" {...line} />
        {bars(60, [80, 130, 180, 230], [520, 420, 600, 360])}
        <path d="M60 360h736 M60 420h736 M60 480h736" {...code} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 856 540" aria-hidden="true" style={style}>
      <rect x="2" y="2" width="852" height="536" rx="34" {...line} />
      <path d="M60 70h460" {...line} strokeWidth={3} />
      {person(60, 130, 220, 290)}
      {bars(330, [160, 220, 280, 340, 400], [420, 320, 380, 260])}
      <path d="M60 480h300" {...soft} />
    </svg>
  );
}

/**
 * The app's own camera, filling the screen, with the frame and a drawing of
 * how the document (or face) should sit, shown over the live picture. It is
 * a view inside the photo sheet's dialog, not a dialog of its own: Safari
 * handles one dialog inside another badly.
 *
 * The photo is taken at upload size (1600 px on the long side, as
 * compressPhoto keeps it) and the camera stops before it is encoded, so a
 * phone never holds a full-size frame, the running camera and the encoding at
 * once. Only what is inside the frame is kept (a document with a little room
 * around it). While the picture lines up with the guide, the guide turns
 * green. When the camera cannot start (no permission, an old phone) it says
 * why, how to turn it back on, and offers the phone's own camera instead.
 */
export function LiveCamera({
  guide,
  title,
  onShot,
  onClose,
}: {
  guide: Guide;
  title: string;
  onShot: (photo: Blob) => void;
  onClose: () => void;
}) {
  const t = useT("driverApp").docs.capture;
  const videoRef = useRef<HTMLVideoElement>(null);
  const fallback = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"starting" | "on" | "off">("starting");
  // Why the camera did not start, kept while "Try again" asks once more.
  const [problem, setProblem] = useState<CameraProblem | null>(null);
  const [stillBlocked, setStillBlocked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [taking, setTaking] = useState(false);
  const face = guide === "face";
  const [fits, setFits] = useState(false);

  // A few times a second, a small copy of the frame decides whether it lines
  // up. Two checks in a row either way, so the colour does not flicker.
  useEffect(() => {
    if (state !== "on") return;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    let streak = 0;
    let shown = false;
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const el = frameRef.current;
      if (!video || !el || video.readyState < 2) return;
      const box = boxInVideo(video, el, face, face ? 0 : DOC_MARGIN);
      if (!box) return;
      const w = face ? 72 : 120;
      const h = Math.max(8, Math.round((w * box.h) / box.w));
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(video, box.x, box.y, box.w, box.h, 0, 0, w, h);
      const px = ctx.getImageData(0, 0, w, h).data;
      let ok: boolean;
      if (face) ok = faceFits(px, w, h);
      else {
        const gray = new Uint8ClampedArray(w * h);
        for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
        ok = docFits(gray, w, h);
      }
      streak = ok === shown ? 0 : streak + 1;
      if (streak >= 2) {
        shown = ok;
        streak = 0;
        setFits(ok);
      }
    }, 250);
    return () => {
      window.clearInterval(timer);
      canvas.width = 0;
      canvas.height = 0;
      setFits(false);
    };
  }, [state, face]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    (async () => {
      try {
        stream = await openCamera(
          face
            ? { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } }
            : { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        );
        if (stopped) return stream.getTracks().forEach((tr) => tr.stop());
        streamRef.current = stream;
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
      streamRef.current = null;
    };
  }, [face, attempt]);

  // The help instead of the frame while the camera is off, and while "Try again" asks.
  const help = state !== "on" && problem !== null;

  const take = () => {
    const video = videoRef.current;
    if (!video || state !== "on" || taking || video.readyState < 2 || !video.videoWidth) return;
    setTaking(true);
    // Only the frame: the face exactly, a document with a little room so no edge is cut off.
    const box = (frameRef.current && boxInVideo(video, frameRef.current, face, face ? 0 : 0.04)) || {
      x: 0,
      y: 0,
      w: video.videoWidth,
      h: video.videoHeight,
    };
    const scale = Math.min(1, 1600 / Math.max(box.w, box.h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(box.w * scale);
    canvas.height = Math.round(box.h * scale);
    canvas.getContext("2d")!.drawImage(video, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height);
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    video.srcObject = null;
    canvas.toBlob(
      (b) => {
        // Free the canvas now: Safari keeps its memory until the next clean-up otherwise.
        canvas.width = 0;
        canvas.height = 0;
        setTaking(false);
        if (b) {
          onShot(b);
          onClose();
        } else setState("off");
      },
      "image/jpeg",
      0.9,
    );
  };

  // The frame: as wide as fits, leaving room for the bars above and below.
  const frame: CSSProperties = {
    position: "relative",
    aspectRatio: String(RATIO[guide]),
    width: `min(${face ? 72 : 88}vw, calc((100dvh - 300px) * ${RATIO[guide]}))`,
    borderRadius: face ? 36 : guide === "page" ? 10 : 18,
  };

  return (
    <div className="drv-cam" role="group" aria-label={title}>
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        disablePictureInPicture
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          opacity: state === "on" ? 1 : 0,
          transform: face ? "scaleX(-1)" : undefined,
        }}
      />

      <header className="drv-cam-top">
        <button type="button" className="press drv-cam-round" aria-label={t.close} onClick={onClose}>
          <Ic d={D.close} size={20} />
        </button>
        <h2 style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 16, fontWeight: 700, textAlign: "center" }}>{title}</h2>
        <span style={{ width: 44 }} aria-hidden="true" />
      </header>

      <div
        className="drv-cam-mid"
        style={help ? { justifyContent: "flex-start", overflowY: "auto", paddingTop: 8, paddingBottom: 8 } : undefined}
      >
        {help && problem ? (
          <CameraHelp
            tone="dark"
            problem={problem}
            retrying={state === "starting"}
            stillBlocked={stillBlocked}
            onRetry={() => {
              setState("starting");
              setAttempt((n) => n + 1);
            }}
            fallback={{ label: t.phoneCamera, onClick: () => fallback.current?.click() }}
          />
        ) : (
          <>
            <div ref={frameRef} style={{ ...frame, boxShadow: state === "off" ? "none" : "0 0 0 100vmax rgba(0,0,0,.55)" }}>
              {!face &&
                (["tl", "tr", "bl", "br"] as const).map((c) => (
                  <span key={c} aria-hidden="true" className={`drv-cam-corner ${c}`} style={fits ? { borderColor: FITS } : undefined} />
                ))}
              <GuideArt
                guide={guide}
                style={{
                  position: "absolute",
                  inset: face ? "6% 4% 0" : "5%",
                  width: face ? "92%" : "90%",
                  height: face ? "94%" : "90%",
                  color: fits ? FITS : "#fff",
                  opacity: state === "off" ? 0.9 : fits ? 1 : 0.6,
                  transition: "color 200ms ease, opacity 200ms ease",
                }}
              />
            </div>
            <p
              role="status"
              style={{
                color: fits ? FITS : undefined,
                transition: "color 200ms ease",
                margin: 0,
                maxWidth: 340,
                textAlign: "center",
                fontSize: 14,
                lineHeight: 1.45,
                fontWeight: 600,
              }}
            >
              {state === "starting" ? t.starting : fits ? t.fits : t.guide[guide]}
            </p>
          </>
        )}
      </div>

      <footer className="drv-cam-bottom">
        {!help && (
          <button type="button" className="press drv-cam-shutter" aria-label={t.shutter} disabled={state !== "on" || taking} onClick={take}>
            <span aria-hidden="true" />
          </button>
        )}
      </footer>

      {/* When the app's camera cannot start: the phone's camera (still a new photo, not a file). */}
      <input
        ref={fallback}
        type="file"
        accept="image/*"
        capture={face ? "user" : "environment"}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) {
            onShot(file);
            onClose();
          }
        }}
      />
    </div>
  );
}
