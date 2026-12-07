"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useRef, type CSSProperties } from "react";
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
 * in the empty photo slot, and in the guide shown before the camera opens.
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
 * How to take the photo, full screen, right before the camera opens: the
 * frame with a drawing of the document (or a face) and a tip. "Open camera"
 * opens the phone's own camera. Not the app's live camera: on an iPhone the
 * Home Screen app asks for camera permission at every start and can reload
 * on the shutter; the phone's camera needs no permission and stays out of
 * the app's memory.
 */
export function PhotoGuide({
  guide,
  title,
  onShot,
  onClose,
}: {
  guide: Guide;
  title: string;
  onShot: (photo: File) => void;
  onClose: () => void;
}) {
  const t = useT("driverApp").docs.capture;
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const face = guide === "face";

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const finish = (photo: File | null) => {
    ref.current?.close();
    if (photo) onShot(photo);
    onClose();
  };

  // The frame: as wide as fits, leaving room for the bars above and below.
  const frame: CSSProperties = {
    position: "relative",
    aspectRatio: String(RATIO[guide]),
    width: `min(${face ? 64 : 84}vw, calc((100dvh - 340px) * ${RATIO[guide]}))`,
    borderRadius: face ? 36 : guide === "page" ? 10 : 18,
    background: "rgba(255,255,255,.06)",
  };

  return (
    <dialog
      ref={ref}
      className="drv-cam"
      aria-labelledby="drv-guide-title"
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
      <header className="drv-cam-top">
        <button type="button" className="press drv-cam-round" aria-label={t.close} onClick={() => finish(null)}>
          <Ic d={D.close} size={20} />
        </button>
        <h2 id="drv-guide-title" style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 16, fontWeight: 700, textAlign: "center" }}>
          {title}
        </h2>
        <span style={{ width: 44 }} aria-hidden="true" />
      </header>

      <div className="drv-cam-mid">
        <div style={frame}>
          {!face && (["tl", "tr", "bl", "br"] as const).map((c) => <span key={c} aria-hidden="true" className={`drv-cam-corner ${c}`} />)}
          <GuideArt
            guide={guide}
            style={{
              position: "absolute",
              inset: face ? "6% 4% 0" : "5%",
              width: face ? "92%" : "90%",
              height: face ? "94%" : "90%",
              color: "#fff",
              opacity: 0.9,
            }}
          />
        </div>
        <div style={{ maxWidth: 340, textAlign: "center", display: "flex", flexDirection: "column", gap: 8 }}>
          <p style={{ margin: 0, fontSize: 16, lineHeight: 1.45, fontWeight: 700, color: "#fff" }}>{t.guide[guide]}</p>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.45, color: "rgba(255,255,255,.7)" }}>{t.guideNext}</p>
        </div>
      </div>

      <footer className="drv-cam-bottom">
        <button
          type="button"
          className="drv-cta press"
          style={{ height: 56, width: "min(100%, 360px)" }}
          onClick={() => input.current?.click()}
        >
          <Ic d={D.camera} size={20} />
          {t.openCamera}
        </button>
      </footer>

      {/* The phone's own camera: a new photo, not one from the files. */}
      <input
        ref={input}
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
