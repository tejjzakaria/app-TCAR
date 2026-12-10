"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type CSSProperties } from "react";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import type { DriverCheck, DriverTodayShift } from "@/lib/supabase/driver";
import { looksLikeVanQr, showPlate } from "@/lib/van-check";
import { isVanCheckItem, VAN_CHECK_ITEMS, type PhotosReason } from "@/lib/van-check-rule";
import { cameraProblem, openCamera, type CameraProblem } from "../_ui/camera-access";
import { CameraHelp } from "../_ui/camera-help";
import { D, Ic } from "../_ui/icons";
import { explain } from "./errors";
import { errorBox, h1, intro, type CheckT } from "./flow";
import { qrReader, readQrFromPhoto } from "./qr-reader";

/** What the scan told us beyond the check itself, for the message under the van. */
export type VanInfo = { planned: string | null; offRoad: boolean };

/** What driver_van_check_scan and driver_van_check_begin send back. */
export type StartResult = {
  id: string;
  plate: string;
  make: string;
  matched: boolean;
  planned: string | null;
  off_road: boolean;
  /** Since migration 20261209120000: whether the photos are asked, why, and the scan finishing the check without them. */
  with_photos?: boolean;
  photos_reason?: PhotosReason | null;
  completed_at?: string | null;
  /** Since migration 20261209160000: how the van was found, what the check asks, and the photos it holds. */
  method?: DriverCheck["method"];
  items?: string[];
  photos?: string[];
};

/** The check from the database's answer; `prev` keeps what was done for the same van. */
export function checkFromResult(r: StartResult, prev: DriverCheck | null): DriverCheck {
  const same = prev !== null && prev.plate === r.plate;
  const withPhotos = r.with_photos ?? true;
  return {
    id: r.id,
    plate: r.plate,
    method: r.method ?? "qr",
    matched: r.matched,
    photos: r.photos ?? (same ? prev.photos : []),
    damage: same ? prev.damage : null,
    damageNote: same ? prev.damageNote : null,
    completedAt: r.completed_at !== undefined ? r.completed_at : same ? prev.completedAt : null,
    withPhotos,
    photosReason: r.photos_reason ?? null,
    items: r.items ? r.items.filter(isVanCheckItem) : withPhotos ? [...VAN_CHECK_ITEMS] : ["qr"],
  };
}

/** How long the scanned van shows before the check moves on by itself. */
const AUTO_NEXT_MS = 1400;

/**
 * Step 1: the driver scans the QR sticker on the windshield. Only a sticker
 * from Fleet starts the check (driver_van_check_scan decides); there is no
 * reading the plate or typing it. Another van than the planned one asks
 * whether to switch to it (migration 20261210090000): confirmed, it is the
 * driver's van today and its check asks every photo.
 */
export function ScanStep({
  shift,
  check,
  info,
  rescan = false,
  t,
  next,
  onStarted,
  onContinue,
}: {
  shift: DriverTodayShift;
  check: DriverCheck | null;
  info: VanInfo | null;
  /** Open straight on the camera, also when a van was checked (the office changed the van). */
  rescan?: boolean;
  t: CheckT;
  /** Where the check goes after the scan: the photos, the damage question or clocking in. */
  next: "photos" | "damage" | "clock" | "begin" | "scan" | null;
  onStarted: (c: DriverCheck, i: VanInfo) => void;
  onContinue: () => void;
}) {
  const [scanning, setScanning] = useState(!check || rescan);
  // Scanned on this screen just now: the check moves on by itself.
  const [justScanned, setJustScanned] = useState(false);
  const goOn = useRef(onContinue);
  useEffect(() => {
    goOn.current = onContinue;
  }, [onContinue]);
  const [camera, setCamera] = useState<"starting" | "on" | "off">("starting");
  // Why the camera did not start; kept while "Try again" asks once more.
  const [problem, setProblem] = useState<CameraProblem | null>(null);
  // "Try again" came back blocked: the phone did not ask.
  const [stillBlocked, setStillBlocked] = useState(false);
  // Bumped by "Try again" to ask for the camera once more.
  const [attempt, setAttempt] = useState(0);
  // Reading the QR code from a photo taken with the phone's own camera.
  const [reading, setReading] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const tc = useT("driverApp").camera;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const busyRef = useRef(false);
  const router = useRouter();
  // Another van than the planned one was scanned: the question whether to switch to it.
  const [offer, setOffer] = useState<{ code: string; scanned: string; planned: string } | null>(null);

  const start = useCallback(
    async (code: string, switchVan = false) => {
      if (busyRef.current) return false;
      busyRef.current = true;
      setBusy(true);
      setError(null);
      // switch_van only when switching: a database before migration 20261210090000 does not know it.
      const args = switchVan ? { shift: shift.id, code, switch_van: true } : { shift: shift.id, code };
      const { data, error: err } = await createDriverBrowserClient().rpc("driver_van_check_scan", args);
      busyRef.current = false;
      setBusy(false);
      if (err) {
        if (!switchVan && err.code === "P0001" && /not the van planned/i.test(err.message ?? "") && err.details) {
          setOffer({ code, scanned: err.details, planned: err.hint ?? "" });
          return false;
        }
        setError(explain(err, t.errors));
        return false;
      }
      const r = data as StartResult;
      setOffer(null);
      onStarted(checkFromResult(r, check), { planned: r.planned, offRoad: r.off_road });
      setScanning(false);
      setJustScanned(true);
      // The shift has the new van now: Today and the plan follow.
      if (switchVan) router.refresh();
      return true;
    },
    [shift.id, check, t.errors, onStarted, router],
  );

  // The camera runs while scanning, not while the switch question is open.
  const live = scanning && !offer;
  useEffect(() => {
    if (!live) return;
    let stream: MediaStream | null = null;
    let stopped = false;
    let failed = false;
    (async () => {
      try {
        stream = await openCamera({ facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } });
        if (stopped) return stream.getTracks().forEach((tr) => tr.stop());
        // Keep focusing while the phone moves, where the camera can.
        const track = stream.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as { focusMode?: string[] };
        if (caps.focusMode?.includes("continuous")) {
          await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => {});
        setCamera("on");
        setProblem(null);
        setStillBlocked(false);
      } catch (err) {
        if (!stopped) {
          failed = true;
          const why = cameraProblem(err);
          setProblem(why);
          setStillBlocked(attempt > 0 && why === "blocked");
          setCamera("off");
        }
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((tr) => tr.stop());
      // Back to "starting" for the next time, unless the camera is not there.
      if (!failed) setCamera("starting");
    };
  }, [live, attempt]);

  // Read QR codes from the picture continuously, many times a second,
  // pausing while the database checks one. A code that was just refused is
  // left alone for a few seconds, so its message stays put.
  useEffect(() => {
    if (!live || camera !== "on") return;
    let stopped = false;
    let wrong = { text: "", at: 0 };
    const refuse = (text: string) => (wrong = { text, at: Date.now() });
    void (async () => {
      const read = await qrReader();
      while (!stopped) {
        const began = performance.now();
        const video = videoRef.current;
        if (video && !busyRef.current && video.readyState >= 2) {
          const text = await read(video).catch(() => null);
          if (!stopped && text && !(text === wrong.text && Date.now() - wrong.at < 4000)) {
            if (!looksLikeVanQr(text)) {
              refuse(text);
              setError(t.errors.notQr);
            } else {
              navigator.vibrate?.(30);
              void start(text).then((ok) => {
                if (!ok) refuse(text);
              });
            }
          }
        }
        // A short breather between reads, so the page stays smooth.
        await new Promise((r) => setTimeout(r, Math.max(16, 50 - (performance.now() - began))));
      }
    })();
    return () => {
      stopped = true;
    };
  }, [live, camera, start, t.errors.notQr]);

  const done = !scanning && check;
  const offRoad = info?.offRoad;
  // A good scan: show the van a moment, then on to the next step. An off-road van waits for a tap.
  const auto = Boolean(done && justScanned && !offRoad);
  useEffect(() => {
    if (!auto) return;
    const id = setTimeout(() => goOn.current(), AUTO_NEXT_MS);
    return () => clearTimeout(id);
  }, [auto]);
  // The help instead of the camera while it is off, and while "Try again" asks.
  const help = !done && problem !== null && camera !== "on";

  // Without the app's camera: a photo of the sticker from the phone's camera, read here.
  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busyRef.current) return;
    setReading(true);
    setError(null);
    const text = await readQrFromPhoto(file).catch(() => null);
    setReading(false);
    if (!text) return setError(tc.noQrInPhoto);
    if (!looksLikeVanQr(text)) return setError(t.errors.notQr);
    navigator.vibrate?.(30);
    await start(text);
  };

  return (
    <>
      <div>
        <h1 style={h1}>{t.scanTitle}</h1>
        <p style={intro}>{shift.vehicle ? t.scanBodyPlanned(showPlate(shift.vehicle)) : t.scanBody}</p>
      </div>

      {!offer && help && problem && (
        <CameraHelp
          problem={problem}
          retrying={camera === "starting"}
          stillBlocked={stillBlocked}
          onRetry={() => {
            setError(null);
            setCamera("starting");
            setAttempt((n) => n + 1);
          }}
          fallback={{
            label: reading ? tc.readingPhoto : busy ? t.checking : tc.qrPhoto,
            hint: tc.qrPhotoHint,
            busy: reading || busy,
            onClick: () => photoRef.current?.click(),
          }}
        />
      )}
      {/* The phone's own camera: needs no permission from the browser. */}
      <input ref={photoRef} type="file" accept="image/*" capture="environment" onChange={(e) => void onPhoto(e)} hidden />

      {offer && (
        <SwitchOffer
          t={t}
          scanned={offer.scanned}
          planned={offer.planned}
          busy={busy}
          onYes={() => void start(offer.code, true)}
          onNo={() => {
            setOffer(null);
            setError(null);
            setScanning(true);
          }}
        />
      )}

      {/* The camera, or the van once scanned. Hidden, not gone, behind the help: "Try again" needs the video. */}
      {!offer && (camera !== "off" || done || help) && (
        <div role="img" aria-label={t.camera} style={help ? { ...viewBox, display: "none" } : viewBox}>
          {!done && (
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
                opacity: camera === "on" ? 1 : 0,
              }}
            />
          )}
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: done ? "40%" : "50%",
              transform: "translate(-50%, -50%)",
              width: done ? 250 : 190,
              height: done ? 150 : 190,
            }}
          >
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
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  flex: "none",
                  display: "grid",
                  placeItems: "center",
                  background: check.matched ? "#D4F25A" : "#F5C26B",
                  color: "#1B2A06",
                }}
              >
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
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 16,
                textAlign: "center",
                fontSize: 13,
                color: "rgba(255,255,255,.8)",
                padding: "0 16px",
              }}
            >
              {busy ? t.checking : t.hintQr}
            </div>
          )}
        </div>
      )}

      {error && (
        <p role="alert" style={errorBox}>
          {error}
        </p>
      )}
      {done && offRoad && <p style={{ ...errorBox, background: "var(--warn-bg)", color: "var(--warn)" }}>{t.offRoad}</p>}
      {done && <p style={{ ...errorBox, background: "var(--ok-bg)", color: "var(--ok)" }}>{todayLine(check, t)}</p>}

      <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
        {done ? (
          <>
            {auto ? (
              <div role="status" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 600, textAlign: "center" }}>
                  {next === "photos" ? t.nextPhotos : next === "damage" ? t.nextDamage : t.nextClock}
                </span>
                <span aria-hidden="true" style={{ height: 6, borderRadius: 4, background: "var(--chip)", overflow: "hidden" }}>
                  <span
                    className="drv-autonext"
                    style={{ display: "block", height: "100%", background: "#D4F25A", ["--drv-autonext" as string]: `${AUTO_NEXT_MS}ms` }}
                  />
                </span>
              </div>
            ) : (
              <button type="button" className="drv-cta press" onClick={onContinue}>
                {next === "photos" ? t.continuePhotos : next === "damage" ? t.continueDamage : t.continueClock}
                <Ic d={D.arrow} size={18} />
              </button>
            )}
            <button
              type="button"
              className="drv-btn2 press"
              onClick={() => {
                setError(null);
                setJustScanned(false);
                setScanning(true);
              }}
            >
              {t.scanAgain}
            </button>
          </>
        ) : (
          <>
            {check && !offer && (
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

/** The question after scanning another van than the planned one: switch to it, or scan again. */
export function SwitchOffer({
  t,
  scanned,
  planned,
  busy,
  onYes,
  onNo,
}: {
  t: CheckT;
  scanned: string;
  planned: string;
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <section className="glass drv-pop" style={{ borderRadius: 24, padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <span
          style={{
            width: 40,
            height: 40,
            borderRadius: 14,
            flex: "none",
            display: "grid",
            placeItems: "center",
            background: "var(--warn-bg)",
            color: "var(--warn)",
          }}
        >
          <Ic d={D.swap} size={20} />
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 17, fontWeight: 700 }}>{t.switchTitle(showPlate(scanned))}</div>
          {planned && <div style={{ fontSize: 13, color: "var(--muted)" }}>{t.switchPlanned(showPlate(planned))}</div>}
        </div>
      </div>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{t.switchBody}</p>
      <button type="button" className="drv-cta press" disabled={busy} onClick={onYes}>
        {busy ? <span className="drv-spin" /> : <Ic d={D.swap} size={18} />}
        {busy ? t.switching : t.switchYes(showPlate(scanned))}
      </button>
      <button type="button" className="drv-btn2 press" disabled={busy} onClick={onNo}>
        {t.switchNo}
      </button>
    </section>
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

/** Under the scanned van: what the check asks next today. */
function todayLine(check: DriverCheck, t: CheckT): string {
  const photos = check.items.filter((i) => i !== "qr" && i !== "damage").length;
  const damage = check.items.includes("damage");
  if (!photos && !damage) return t.noPhotosToday;
  const why = check.photosReason ? ` · ${t.photosWhy[check.photosReason]}` : "";
  return t.todayAsks(photos, damage) + why;
}
