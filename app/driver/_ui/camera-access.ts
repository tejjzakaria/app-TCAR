/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * Why the app's camera did not start, in the cases a driver can do something about:
 * - denied: the driver just tapped "Don't allow" (a new try can ask again);
 * - blocked: the phone remembers the refusal and does not ask any more;
 * - missing: the phone gave no camera (none, or none that fits);
 * - busy: another app holds the camera (a call, the camera app);
 * - insecure: the page is not on https, so the browser hides the camera;
 * - unsupported: this browser has no camera for web pages (an old phone, an in-app browser).
 */
export type CameraProblem = "denied" | "blocked" | "missing" | "busy" | "insecure" | "unsupported";

export class CameraError extends Error {
  constructor(readonly problem: CameraProblem) {
    super(problem);
  }
}

/**
 * A refusal faster than this came without a question on screen: nobody taps
 * "Don't allow" this quickly, so the phone answered by itself (it remembered).
 */
const NO_PROMPT_MS = 400;

/** The browser's word on the camera permission, where it says (Chrome, Safari 16+). */
async function permission(): Promise<PermissionState | null> {
  try {
    const status = await navigator.permissions?.query({ name: "camera" as PermissionName });
    return status?.state ?? null;
  } catch {
    return null;
  }
}

/** The CameraProblem behind a getUserMedia failure. */
function problemOf(err: unknown, quick: boolean, state: PermissionState | null): CameraProblem {
  const name = err instanceof DOMException || err instanceof Error ? err.name : "";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      if (!window.isSecureContext) return "insecure";
      return state === "denied" || quick ? "blocked" : "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return "missing";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "busy";
    default:
      return "busy";
  }
}

/**
 * The camera as a stream, or a CameraError saying why not. Each call asks
 * the browser again, so a "Try again" button can call it once more: where
 * the browser still may ask, it shows its question again; where it
 * remembered the refusal, the error is "blocked".
 */
export async function openCamera(video: MediaTrackConstraints): Promise<MediaStream> {
  if (!window.isSecureContext) throw new CameraError("insecure");
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError("unsupported");
  const before = await permission();
  const began = performance.now();
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: false, video });
  } catch (err) {
    const quick = performance.now() - began < NO_PROMPT_MS;
    // Chrome turns a refusal into "denied" right away; ask after, too.
    const state = before === "denied" ? before : await permission();
    throw new CameraError(problemOf(err, quick, state));
  }
}

/** The CameraProblem of anything openCamera (or a caller around it) threw. */
export function cameraProblem(err: unknown): CameraProblem {
  return err instanceof CameraError ? err.problem : "busy";
}

/**
 * Where the app runs, for the steps that turn the camera back on: an iPhone
 * or an Android phone, in its browser or opened from the Home Screen icon.
 */
export type CameraPlatform = "iosApp" | "iosSafari" | "iosOther" | "androidApp" | "androidChrome" | "androidOther" | "other";

export function cameraPlatform(): CameraPlatform {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: fullscreen)").matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  // iPads say "Macintosh" but have a touch screen.
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) {
    if (standalone) return "iosApp";
    return /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//i.test(ua) ? "iosOther" : "iosSafari";
  }
  if (/Android/i.test(ua)) {
    if (standalone) return "androidApp";
    return /Chrome\//i.test(ua) && !/SamsungBrowser|EdgA|OPR|Firefox|; wv\)/i.test(ua) ? "androidChrome" : "androidOther";
  }
  return "other";
}
