"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import jsQR from "jsqr";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { F } from "@/lib/fonts";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import type { DriverCheck, DriverTodayShift } from "@/lib/supabase/driver";
import { cleanPlate, plateFromQr, showPlate, type CheckMethod } from "@/lib/van-check";
import { D, Ic } from "../_ui/icons";
import { readPlateAction } from "./actions";
import { explain } from "./errors";
import { errorBox, h1, intro, type CheckT } from "./flow";
import { frameToBase64 } from "./image";

/** What the scan told us beyond the check itself, for the message under the van. */
export type VanInfo = { planned: string | null; offRoad: boolean };

type StartResult = { id: string; plate: string; make: string; matched: boolean; planned: string | null; off_road: boolean };

/** Step 1: the driver scans the plate or the QR sticker (or types the plate). */
export function ScanStep({
  shift,
  check,
  info,
  van,
  t,
  onStarted,
  onContinue,
}: {
  shift: DriverTodayShift;
  check: DriverCheck | null;
  info: VanInfo | null;
  van: string | null;
  t: CheckT;
  onStarted: (c: DriverCheck, i: VanInfo) => void;
  onContinue: () => void;
}) {
  const [mode, setMode] = useState<"plate" | "qr">(van ? "qr" : "plate");
  const [manual, setManual] = useState(false);
  const [typed, setTyped] = useState("");
  const [scanning, setScanning] = useState(!check || Boolean(van && van !== check.plate));
  const [camera, setCamera] = useState<"starting" | "on" | "off">("starting");
  const [busy, setBusy] = useState<null | "reading" | "checking">(null);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const busyRef = useRef(false);

  const start = useCallback(
    async (plate: string, method: CheckMethod) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy("checking");
      setError(null);
      const { data, error: err } = await createDriverBrowserClient().rpc("driver_van_check_start", {
        shift: shift.id,
        plate,
        method,
      });
      busyRef.current = false;
      setBusy(null);
      if (err) return setError(explain(err, t.errors, showPlate(plate)));
      const r = data as StartResult;
      const same = check && check.plate === r.plate;
      onStarted(
        {
          id: r.id,
          plate: r.plate,
          method,
          matched: r.matched,
          photos: same ? check.photos : [],
          damage: same ? check.damage : null,
          damageNote: same ? check.damageNote : null,
          completedAt: same ? check.completedAt : null,
        },
        { planned: r.planned, offRoad: r.off_road },
      );
      setScanning(false);
      setManual(false);
    },
    [shift.id, check, t.errors, onStarted],
  );

  // Opened from the QR sticker's link: that van, straight away.
  const fromLink = useRef(false);
  useEffect(() => {
    if (fromLink.current || !van || (check && check.plate === van)) return;
    fromLink.current = true;
    void start(van, "qr");
  }, [van, check, start]);

  // The camera runs while scanning, not while typing.
  const live = scanning && !manual;
  useEffect(() => {
    if (!live) return;
    let stream: MediaStream | null = null;
    let stopped = false;
    let failed = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera");
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (stopped) return stream.getTracks().forEach((tr) => tr.stop());
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => {});
        setCamera("on");
      } catch {
        if (!stopped) {
          failed = true;
          setCamera("off");
          setManual(true);
        }
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((tr) => tr.stop());
      // Back to "starting" for the next time, unless the camera is not there.
      if (!failed) setCamera("starting");
    };
  }, [live]);

  // QR mode: look for a code in the picture a few times a second.
  useEffect(() => {
    if (!live || mode !== "qr" || camera !== "on") return;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let lastWrong = "";
    const id = setInterval(() => {
      const video = videoRef.current;
      if (!video || !ctx || busyRef.current || video.readyState < 2) return;
      const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
      if (!code?.data) return;
      const plate = plateFromQr(code.data);
      if (plate) void start(plate, "qr");
      else if (code.data !== lastWrong) {
        lastWrong = code.data;
        setError(t.errors.notQr);
      }
    }, 300);
    return () => clearInterval(id);
  }, [live, mode, camera, start, t.errors.notQr]);

  const scanPlate = async () => {
    const video = videoRef.current;
    if (!video || camera !== "on" || busyRef.current) return;
    setBusy("reading");
    setError(null);
    let result: Awaited<ReturnType<typeof readPlateAction>>;
    try {
      result = await readPlateAction(await frameToBase64(video));
    } catch {
      setBusy(null);
      return setError(t.errors.network);
    }
    setBusy(null);
    if (result.ok) return start(result.plate, "plate");
    setError(result.reason === "setup" ? t.errors.setup : result.reason === "busy" ? t.errors.busy : t.errors.noPlate);
  };

  const confirmTyped = () => {
    const plate = cleanPlate(typed);
    if (!/^[A-Z0-9]{4,10}$/.test(plate)) return setError(t.errors.notPlate);
    void start(plate, "typed");
  };

  const pick = (m: "plate" | "qr") => {
    setMode(m);
    setError(null);
  };

  const done = !scanning && check;
  const offRoad = info?.offRoad;

  return (
    <>
      <div>
        <h1 style={h1}>{t.scanTitle}</h1>
        <p style={intro}>{t.scanBody}</p>
      </div>

      {!done && (
        <div className="glass" role="group" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", padding: 4, borderRadius: 16 }}>
          {(["plate", "qr"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m && !manual}
              onClick={() => {
                pick(m);
                if (camera !== "off") setManual(false);
              }}
              style={{
                height: 40,
                border: 0,
                borderRadius: 12,
                cursor: "pointer",
                font: `600 14px ${F.body}`,
                color: mode === m && !manual ? "var(--text)" : "var(--muted)",
                background: mode === m && !manual ? "var(--sel)" : "transparent",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <Ic d={m === "plate" ? D.plate : D.qr} size={17} />
              {m === "plate" ? t.modePlate : t.modeQr}
            </button>
          ))}
        </div>
      )}

      {/* The camera, or the van once scanned. */}
      {(!manual || done) && (
        <div role="img" aria-label={t.camera} style={viewBox}>
          {!done && (
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: camera === "on" ? 1 : 0 }}
            />
          )}
          <div style={{ position: "absolute", left: "50%", top: done ? "40%" : "50%", transform: "translate(-50%, -50%)", width: mode === "qr" && !done ? 190 : 250, height: mode === "qr" && !done ? 190 : 150 }}>
            {(["tl", "tr", "bl", "br"] as const).map((c) => (
              <span key={c} aria-hidden="true" style={corner(c)} />
            ))}
            {done && (
              <div className="drv-pop" style={plateStyle}>
                {showPlate(check.plate)}
              </div>
            )}
            {!done && camera === "on" && !busy && <span className="drv-scanline" aria-hidden="true" style={scanLine} />}
          </div>
          {done ? (
            <div className="drv-pop" style={banner}>
              <span style={{ width: 34, height: 34, borderRadius: "50%", flex: "none", display: "grid", placeItems: "center", background: check.matched ? "#D4F25A" : "#F5C26B", color: "#1B2A06" }}>
                <Ic d={check.matched ? D.check : D.warn} size={18} style={{ strokeWidth: 2.6 }} />
              </span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 15, fontWeight: 700 }}>
                  {check.matched ? t.matched(showPlate(check.plate)) : t.otherVan(showPlate(check.plate))}
                </span>
                <span style={{ display: "block", fontSize: 12, color: "rgba(255,255,255,.75)" }}>
                  {check.matched
                    ? shift.vehicle || info?.planned
                      ? t.matchedBody(shift.route)
                      : t.noPlannedBody
                    : t.otherVanBody(showPlate(info?.planned ?? shift.vehicle ?? ""))}
                </span>
              </span>
            </div>
          ) : (
            <div style={{ position: "absolute", left: 0, right: 0, bottom: 16, textAlign: "center", fontSize: 13, color: "rgba(255,255,255,.8)", padding: "0 16px" }}>
              {busy === "reading" ? t.reading : busy === "checking" ? t.checking : mode === "plate" ? t.hintPlate : t.hintQr}
            </div>
          )}
        </div>
      )}

      {manual && !done && (
        <form
          className="glass"
          onSubmit={(e) => {
            e.preventDefault();
            confirmTyped();
          }}
          style={{ display: "flex", flexDirection: "column", gap: 8, padding: 14, borderRadius: 20 }}
        >
          {camera === "off" && <p style={{ ...intro, marginTop: 0, fontSize: 13 }}>{t.noCamera}</p>}
          <label htmlFor="drv-plate" style={{ fontSize: 14, fontWeight: 600 }}>
            {t.plateLabel}
          </label>
          <input
            id="drv-plate"
            value={typed}
            onChange={(e) => setTyped(e.target.value.toUpperCase())}
            placeholder={t.platePlaceholder}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            style={{
              height: 50,
              padding: "0 14px",
              borderRadius: 14,
              border: "1px solid var(--line)",
              background: "var(--field)",
              font: `700 18px ${F.mono}`,
              letterSpacing: ".06em",
              color: "var(--text)",
            }}
          />
        </form>
      )}

      {error && (
        <p role="alert" style={errorBox}>
          {error}
        </p>
      )}
      {done && offRoad && <p style={{ ...errorBox, background: "var(--warn-bg)", color: "var(--warn)" }}>{t.offRoad}</p>}

      <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
        {done ? (
          <>
            <button type="button" className="drv-cta press" onClick={onContinue}>
              {t.continuePhotos}
              <Ic d={D.arrow} size={18} />
            </button>
            <button
              type="button"
              className="drv-btn2 press"
              onClick={() => {
                setError(null);
                setScanning(true);
              }}
            >
              {t.scanAgain}
            </button>
          </>
        ) : (
          <>
            {manual ? (
              <button type="button" className="drv-cta press" onClick={confirmTyped} disabled={Boolean(busy)}>
                {busy ? t.checking : t.confirmPlate}
              </button>
            ) : (
              mode === "plate" && (
                <button type="button" className="drv-cta press" onClick={scanPlate} disabled={Boolean(busy) || camera !== "on"}>
                  <Ic d={D.scan} size={18} />
                  {busy === "reading" ? t.reading : busy === "checking" ? t.checking : t.scan}
                </button>
              )
            )}
            {camera !== "off" && (
              <button
                type="button"
                className="drv-btn2 press"
                onClick={() => {
                  setError(null);
                  setManual(!manual);
                }}
              >
                {manual ? t.cameraInstead : t.typeInstead}
              </button>
            )}
            {check && (
              <button type="button" className="drv-btn2 press" onClick={() => setScanning(false)}>
                {t.cancel}
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
}

const viewBox: CSSProperties = {
  position: "relative",
  height: 300,
  borderRadius: 26,
  overflow: "hidden",
  background: "#0C1510",
  boxShadow: "inset 0 0 0 1px rgba(255,255,255,.06), 0 24px 50px -28px rgba(0,0,0,.6)",
};

function corner(c: "tl" | "tr" | "bl" | "br"): CSSProperties {
  const top = c[0] === "t";
  const left = c[1] === "l";
  return {
    position: "absolute",
    width: 34,
    height: 34,
    borderColor: "#D4F25A",
    borderStyle: "solid",
    borderWidth: 0,
    [top ? "top" : "bottom"]: 0,
    [left ? "left" : "right"]: 0,
    [top ? "borderTopWidth" : "borderBottomWidth"]: 4,
    [left ? "borderLeftWidth" : "borderRightWidth"]: 4,
    [`border${top ? "Top" : "Bottom"}${left ? "Left" : "Right"}Radius`]: 14,
  };
}

const plateStyle: CSSProperties = {
  position: "absolute",
  left: 14,
  right: 14,
  top: 50,
  height: 50,
  borderRadius: 8,
  background: "#F2C300",
  border: "2px solid #1A1A1A",
  display: "grid",
  placeItems: "center",
  font: `700 28px ${F.mono}`,
  letterSpacing: ".06em",
  color: "#111111",
};

const scanLine: CSSProperties = {
  position: "absolute",
  left: 8,
  right: 8,
  top: 0,
  height: 2,
  borderRadius: 2,
  background: "#D4F25A",
  boxShadow: "0 0 14px 2px rgba(212,242,90,.7)",
};

const banner: CSSProperties = {
  position: "absolute",
  left: 14,
  right: 14,
  bottom: 14,
  padding: "12px 14px",
  borderRadius: 16,
  background: "rgba(6,58,31,.92)",
  color: "#FFFFFF",
  display: "flex",
  alignItems: "center",
  gap: 12,
};
