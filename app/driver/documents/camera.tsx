"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useT } from "@/lib/i18n/client";
import { D, Ic } from "../_ui/icons";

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

/** Width ÷ height of each guide: a bank card (85.6 × 54 mm), a passport page (125 × 88 mm), A4, a face. */
const RATIO: Record<Guide, number> = { cardFront: 85.6 / 54, cardBack: 85.6 / 54, passport: 125 / 88, page: 210 / 297, face: 3 / 4 };

/**
 * A line drawing of the document (or a head and shoulders for a selfie):
 * in the empty photo slot, and over the camera inside the frame.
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
 * The app's own camera, full screen, with a frame and a drawing of how the
 * document should sit in the picture. When the camera cannot start (no
 * permission, an old phone) it offers the phone's own camera instead.
 */
export function GuidedCamera({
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
  const ref = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fallback = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<"starting" | "on" | "off">("starting");
  const [taking, setTaking] = useState(false);
  const face = guide === "face";

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera");
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: face
            ? { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } }
            : { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (stopped) return stream.getTracks().forEach((tr) => tr.stop());
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => {});
        setState("on");
      } catch {
        if (!stopped) setState("off");
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    };
  }, [face]);

  const finish = (photo: Blob | null) => {
    ref.current?.close();
    if (photo) onShot(photo);
    onClose();
  };

  /**
   * Takes the frame at upload size (1600 px on the long side, as compressPhoto
   * keeps it), then stops the camera before encoding. Phones (iPhones from
   * the Home Screen above all) reload the page when a full-size frame, the
   * running camera and the encoding are in memory at once.
   */
  const take = () => {
    const video = videoRef.current;
    if (!video || state !== "on" || taking || video.readyState < 2 || !video.videoWidth) return;
    setTaking(true);
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    video.srcObject = null;
    canvas.toBlob(
      (b) => {
        // Free the canvas now: Safari keeps its memory until the next clean-up otherwise.
        canvas.width = 0;
        canvas.height = 0;
        setTaking(false);
        if (b) finish(b);
        else setState("off");
      },
      "image/jpeg",
      0.9,
    );
  };

  const hint = t.guide[guide];
  // The frame: as wide as fits, leaving room for the bars above and below.
  const frame: CSSProperties = {
    position: "relative",
    aspectRatio: String(RATIO[guide]),
    width: `min(${face ? 72 : 88}vw, calc((100dvh - 300px) * ${RATIO[guide]}))`,
    borderRadius: face ? 36 : guide === "page" ? 10 : 18,
  };

  return (
    <dialog
      ref={ref}
      className="drv-cam"
      aria-label={title}
      // These events must not reach the photo sheet behind (React passes them up the tree).
      onClose={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        finish(null);
      }}
    >
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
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
        <button type="button" className="press drv-cam-round" aria-label={t.close} onClick={() => finish(null)}>
          <Ic d={D.close} size={20} />
        </button>
        <h2 style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 16, fontWeight: 700, textAlign: "center" }}>{title}</h2>
        <span style={{ width: 44 }} aria-hidden="true" />
      </header>

      <div className="drv-cam-mid">
        <div style={{ ...frame, boxShadow: state === "off" ? "none" : "0 0 0 100vmax rgba(0,0,0,.55)" }}>
          {!face && (["tl", "tr", "bl", "br"] as const).map((c) => <span key={c} aria-hidden="true" className={`drv-cam-corner ${c}`} />)}
          <GuideArt
            guide={guide}
            style={{
              position: "absolute",
              inset: face ? "6% 4% 0" : "5%",
              width: face ? "92%" : "90%",
              height: face ? "94%" : "90%",
              color: "#fff",
              opacity: state === "off" ? 0.9 : 0.55,
            }}
          />
        </div>
        <p
          role="status"
          style={{
            margin: 0,
            maxWidth: 340,
            textAlign: "center",
            fontSize: 14,
            lineHeight: 1.45,
            fontWeight: 600,
            color: "rgba(255,255,255,.92)",
          }}
        >
          {state === "starting" ? t.starting : state === "off" ? t.noCamera : hint}
        </p>
      </div>

      <footer className="drv-cam-bottom">
        {state === "off" ? (
          <button
            type="button"
            className="drv-cta press"
            style={{ height: 54, width: "min(100%, 360px)" }}
            onClick={() => fallback.current?.click()}
          >
            <Ic d={D.camera} size={20} />
            {t.phoneCamera}
          </button>
        ) : (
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
          if (file) finish(file);
        }}
      />
    </dialog>
  );
}
