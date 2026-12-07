"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useCallback, useEffect, useState } from "react";
import { useLocale } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";

// Push notifications on this phone.
//
// The service worker lives at /driver/sw.js (scope /driver/). Turning
// notifications on asks the phone for permission, subscribes with the
// project's VAPID key and saves the subscription through
// driver_push_subscribe; the database then sends a welcome message. When the
// driver turns them off here we remember it, so the app does not quietly
// turn them back on.

const SW = "/driver/sw.js";
const SCOPE = "/driver/";
const OFF = "tc-driver-push-off";
/** Fired when this phone's subscription changes, so every switch shows it. */
const CHANGED = "tc-driver-push-change";
const announce = () => window.dispatchEvent(new Event(CHANGED));

export type PushState = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

const isIos = () => {
  const ua = navigator.userAgent;
  return !/Android/i.test(ua) && (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
};
const isStandalone = () =>
  matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const b64 = (s + "=".repeat((4 - (s.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

/**
 * The worker's registration, once it is active. Not serviceWorker.ready: Today
 * is /driver, just outside the /driver/ scope, where ready never settles.
 */
/**
 * This phone's push subscription address, if it has one, without asking for
 * anything. Used at sign-in so this phone keeps its notifications.
 */
export async function currentPushEndpoint(): Promise<string | null> {
  if (!supported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration(SCOPE);
    const sub = await reg?.pushManager.getSubscription();
    return sub?.endpoint ?? null;
  } catch {
    return null;
  }
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg =
    (await navigator.serviceWorker.getRegistration(SCOPE)) ??
    (await navigator.serviceWorker.register(SW, { scope: SCOPE, updateViaCache: "none" }));
  const worker = reg.installing ?? reg.waiting;
  if (!reg.active && worker) {
    await new Promise<void>((done) => {
      const check = () => {
        if (worker.state === "activated" || worker.state === "redundant") {
          worker.removeEventListener("statechange", check);
          done();
        }
      };
      worker.addEventListener("statechange", check);
      check();
    });
  }
  return reg;
}

async function save(sub: PushSubscription, locale: string): Promise<void> {
  const json = sub.toJSON();
  const { error } = await createDriverBrowserClient().rpc("driver_push_subscribe", {
    endpoint: sub.endpoint,
    p256dh: json.keys?.p256dh ?? "",
    auth: json.keys?.auth ?? "",
    locale,
    agent: navigator.userAgent.slice(0, 300),
  });
  if (error) throw new Error(error.message);
}

/** One subscribe at a time: two at once make Chrome replace the first. */
let pending: Promise<PushSubscription | null> | null = null;
/** The background sync's save in flight, and whether it may still save. */
let syncing: Promise<void> | null = null;
let stopped = false;

/** The phone's subscription with the current key: the one it has, or a new one. */
function subscription(): Promise<PushSubscription | null> {
  pending ??= subscribe().finally(() => {
    pending = null;
  });
  return pending;
}

async function subscribe(): Promise<PushSubscription | null> {
  const reg = await registration();
  const current = await reg.pushManager.getSubscription();
  const { data: key, error } = await createDriverBrowserClient().rpc("driver_push_key");
  if (error || typeof key !== "string" || !key) throw new Error(error?.message ?? "No push key yet.");
  const appKey = fromBase64Url(key);
  if (current && sameKey(current.options.applicationServerKey, appKey)) return current;
  if (current) await current.unsubscribe();
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey });
}

function readState(): PushState {
  if (!supported()) return isIos() && !isStandalone() ? "ios-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  return "off"; // "on" once a subscription is found (see usePush)
}

/** This phone's notification state, with on() and off(). */
export function usePush() {
  const locale = useLocale();
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    const first = readState();
    if (first !== "off") {
      // After the first render, so server and phone render the same page first.
      const id = setTimeout(() => live && setState(first), 0);
      return () => {
        live = false;
        clearTimeout(id);
      };
    }
    const check = () =>
      registration()
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => live && setState(sub && Notification.permission === "granted" ? "on" : "off"))
        .catch(() => live && setState("off"));
    void check();
    window.addEventListener(CHANGED, check);
    return () => {
      live = false;
      window.removeEventListener(CHANGED, check);
    };
  }, []);

  const on = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    stopped = false;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const sub = await subscription();
      if (!sub) throw new Error("No subscription.");
      await save(sub, locale);
      localStorage.removeItem(OFF);
      setState("on");
      announce();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [locale]);

  const off = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    try {
      await turnOffHere();
      localStorage.setItem(OFF, "1");
      setState("off");
      announce();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, []);

  return { state, busy, failed, on, off };
}

/** Forgets this phone: on the server first, then in the browser. */
export async function turnOffHere(): Promise<void> {
  if (!supported()) return;
  // Let a background save finish first, so it cannot put this phone back.
  stopped = true;
  await Promise.allSettled([pending, syncing]);
  const reg = await navigator.serviceWorker.getRegistration(SCOPE);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await createDriverBrowserClient().rpc("driver_push_unsubscribe", { endpoint: sub.endpoint });
  await sub.unsubscribe();
}

/**
 * Keeps this phone's subscription fresh on every app start and language
 * change: registers the service worker (so it updates), re-saves the
 * subscription with the current language, and quietly makes a new one when
 * the phone lost it or the key changed, unless the driver turned them off.
 */
export function PushSync() {
  const locale = useLocale();
  useEffect(() => {
    if (!supported()) return;
    let live = true;
    syncing = (async () => {
      try {
        const reg = await registration();
        void reg.update().catch(() => {});
        if (stopped || Notification.permission !== "granted" || localStorage.getItem(OFF)) return;
        const sub = await subscription();
        if (live && sub && !stopped) {
          await save(sub, locale);
          announce();
        }
      } catch {
        // No network or no key yet: the next start tries again.
      }
    })();
    return () => {
      live = false;
    };
  }, [locale]);
  return null;
}
