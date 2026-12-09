"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { CSSProperties } from "react";
import type { PhotoKind } from "@/lib/van-check";
import { D, Ic } from "../_ui/icons";
import { card, h2, muted } from "../_ui/styles";
import { h1, intro, type CheckT } from "./flow";

/** Width ÷ height of the frame over the camera, per photo: a side is long, the front tall. */
export const GUIDE_ASPECT: Record<PhotoKind, number> = {
  front: 0.95,
  back: 0.95,
  left: 2.3,
  right: 2.3,
  interior: 1,
  dashboard: 1.65,
};

const VIEW: Record<PhotoKind, string> = {
  front: "0 0 300 316",
  back: "0 0 300 316",
  left: "0 0 600 260",
  right: "0 0 600 260",
  interior: "0 0 300 300",
  dashboard: "0 0 400 242",
};

/** Seen the "how to take good photos" screen on this phone. */
const TIPS_SEEN = "drv-van-photo-tips";
export const tipsSeen = () => {
  try {
    return Boolean(localStorage.getItem(TIPS_SEEN));
  } catch {
    return true;
  }
};
export const markTipsSeen = () => {
  try {
    localStorage.setItem(TIPS_SEEN, "1");
  } catch {
    // Private mode: the tips show again next time, nothing worse.
  }
};

/**
 * A line drawing of how the van should sit in each photo: over the live
 * camera inside the frame, and on the tips screen. What must be readable
 * (the number plate, the mileage) is drawn in the `keyColor`.
 */
export function VanGuideArt({ kind, keyColor = "#D4F25A", style }: { kind: PhotoKind; keyColor?: string; style?: CSSProperties }) {
  const line = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    vectorEffect: "non-scaling-stroke",
  } as const;
  const soft = { ...line, strokeOpacity: 0.6 };
  const dash = { ...soft, strokeDasharray: "6 6" };
  const key = { ...line, stroke: keyColor, strokeWidth: 3 };

  let art;
  if (kind === "front") {
    art = (
      <>
        {/* Body, roof to bumper, with the wheels under it. */}
        <path d="M44 252 V132 Q44 104 62 92 L82 30 Q86 16 102 16 H198 Q214 16 218 30 L238 92 Q256 104 256 132 V252 Z" {...line} />
        <path d="M84 36 H216 L232 100 H68 Z" {...soft} />
        <path d="M44 106 H24 V136 H44 M256 106 H276 V136 H256" {...soft} />
        <path d="M58 160 H104 V184 H58 Z M196 160 H242 V184 H196 Z" {...soft} />
        <path d="M118 158 H182 V190 H118 Z" {...dash} />
        <path d="M44 214 H256" {...soft} />
        <path d="M54 252 V292 H90 V252 M210 252 V292 H246 V252" {...line} />
        <rect x="112" y="224" width="76" height="22" rx="3" {...key} />
      </>
    );
  } else if (kind === "back") {
    art = (
      <>
        <path d="M44 252 V36 Q44 16 64 16 H236 Q256 16 256 36 V252 Z" {...line} />
        <path d="M150 20 V214" {...soft} />
        <path d="M62 34 H138 V96 H62 Z M162 34 H238 V96 H162 Z" {...soft} />
        <path d="M50 118 V178 M250 118 V178" {...line} strokeWidth={4} />
        <path d="M128 150 H138 M162 150 H172" {...soft} />
        <path d="M44 214 H256" {...soft} />
        <path d="M54 252 V292 H90 V252 M210 252 V292 H246 V252" {...line} />
        <rect x="112" y="224" width="76" height="22" rx="3" {...key} />
      </>
    );
  } else if (kind === "left" || kind === "right") {
    art = (
      <g transform={kind === "right" ? "translate(600 0) scale(-1 1)" : undefined}>
        {/* Nose at the left, the cargo box behind the cab. */}
        <path d="M24 204 V156 Q24 140 40 134 L104 60 Q114 48 130 48 H560 Q578 48 578 66 V204 H530 M434 204 H184 M88 204 H24" {...line} />
        <path d="M110 66 H196 V128 H58 Z" {...soft} />
        <path d="M206 52 V204 M342 52 V204" {...soft} />
        <path d="M222 98 H328 M356 98 H560" {...dash} />
        <path d="M24 170 H58" {...soft} />
        <circle cx="136" cy="206" r="34" {...line} />
        <circle cx="482" cy="206" r="34" {...line} />
        <circle cx="136" cy="206" r="13" {...soft} />
        <circle cx="482" cy="206" r="13" {...soft} />
      </g>
    );
  } else if (kind === "interior") {
    art = (
      <>
        {/* The open back: the door frame, the far wall and the floor. */}
        <rect x="20" y="16" width="260" height="268" rx="10" {...line} />
        <rect x="96" y="80" width="108" height="112" rx="4" {...soft} />
        <path d="M20 16 L96 80 M280 16 L204 80 M20 284 L96 192 M280 284 L204 192" {...soft} />
        <path d="M58 238 L120 192 M242 238 L180 192 M150 284 V192" {...dash} />
        <path d="M130 36 H170" {...line} strokeWidth={4} />
      </>
    );
  } else {
    art = (
      <>
        {/* The instrument panel with the odometer between the dials, the wheel below. */}
        <rect x="40" y="20" width="320" height="130" rx="34" {...line} />
        <circle cx="122" cy="84" r="44" {...soft} />
        <circle cx="278" cy="84" r="44" {...soft} />
        <path d="M122 84 L146 62 M278 84 L300 70" {...soft} />
        <rect x="166" y="96" width="68" height="28" rx="4" {...key} />
        <path d="M184 110 H216" {...key} strokeWidth={2} />
        <path d="M30 240 Q200 120 370 240" {...line} />
        <path d="M80 240 Q200 166 320 240" {...soft} />
      </>
    );
  }
  return (
    <svg viewBox={VIEW[kind]} aria-hidden="true" style={style}>
      {art}
    </svg>
  );
}

const TIP_ICON = [D.sun, D.scan, D.camera, D.plate];

/**
 * Before the first photos on a phone (and from "Photo tips"): how to take
 * good van photos, and a drawing of each photo asked today.
 */
export function PhotoTips({ kinds, t, onDone }: { kinds: PhotoKind[]; t: CheckT; onDone: () => void }) {
  const tt = t.photoTips;
  return (
    <>
      <div>
        <h1 style={h1}>{tt.title}</h1>
        <p style={intro}>{tt.body}</p>
      </div>

      <section className="glass" style={{ ...card, gap: 12 }}>
        {tt.general.map((g, i) => (
          <div key={g.title} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <span
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                flex: "none",
                display: "grid",
                placeItems: "center",
                background: "var(--chip)",
                color: "var(--green)",
              }}
            >
              <Ic d={TIP_ICON[i % TIP_ICON.length]} size={18} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{g.title}</div>
              <p style={{ ...muted, fontSize: 13 }}>{g.body}</p>
            </div>
          </div>
        ))}
      </section>

      <section className="glass" style={{ ...card, gap: 10 }}>
        <h2 style={h2}>{tt.perPhoto}</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          {kinds.map((k) => (
            <div key={k} style={{ padding: 10, borderRadius: 16, background: "var(--field)", display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ height: 64, display: "grid", placeItems: "center", color: "var(--text2)" }}>
                <VanGuideArt kind={k} keyColor="var(--green)" style={{ maxWidth: "100%", maxHeight: 64 }} />
              </div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{t.kinds[k]}</div>
              <div style={{ fontSize: 12, lineHeight: 1.4, color: "var(--muted)" }}>{t.tips[k]}</div>
            </div>
          ))}
        </div>
      </section>

      <div style={{ marginTop: "auto" }}>
        <button type="button" className="drv-cta press" onClick={onDone}>
          <Ic d={D.camera} size={18} />
          {tt.start}
        </button>
      </div>
    </>
  );
}
