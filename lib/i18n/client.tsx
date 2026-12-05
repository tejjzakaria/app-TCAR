"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { createContext, use, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { Bi } from "./Bi";
import { formatters } from "./format";
import { isLocale, LOCALE_COOKIE, LOCALE_EVENT, LOCALE_MAX_AGE, type Locale } from "./locale";
import { MESSAGES, type Messages, type Namespace } from "./messages";

/**
 * Language in client components.
 *
 * The root layout passes the request's language as a promise (reading the
 * cookie there would hold up every page). Once the page has hydrated, the
 * language is read from <html lang>, set before first paint by LOCALE_SCRIPT.
 *
 * - useT / useFormat / useLocale: for page content. During server rendering
 *   they wait for the request's language, so they must not run in a
 *   prerendered shell (outside <Suspense>): the layout's sidebar placeholder,
 *   PageSkeleton and the top bar. After hydration they never wait.
 * - useShellT: for that shell. It renders both languages (Bi) until the page
 *   has hydrated, and CSS shows the one on <html lang>.
 */

const LocaleContext = createContext<Promise<Locale> | null>(null);

export function LocaleProvider({ locale, children }: { locale: Promise<Locale>; children: ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

function subscribe(cb: () => void) {
  window.addEventListener(LOCALE_EVENT, cb);
  return () => window.removeEventListener(LOCALE_EVENT, cb);
}
const readHtml = (): Locale | null => {
  const l = document.documentElement.lang;
  return isLocale(l) ? l : null;
};
const serverSnapshot = () => null;

/** The language from <html lang>, or null while server rendering and hydrating. */
function useHtmlLocale(): Locale | null {
  return useSyncExternalStore(subscribe, readHtml, serverSnapshot);
}

/** The current language. Page content only (see above). */
export function useLocale(): Locale {
  const fromHtml = useHtmlLocale();
  const promise = useContext(LocaleContext);
  if (fromHtml) return fromHtml;
  if (!promise) return "en";
  return use(promise);
}

/** The texts of one area: `const t = useT("drivers")`. Page content only (see above). */
export function useT<N extends Namespace>(ns: N): Messages<N> {
  return MESSAGES[useLocale()][ns] as Messages<N>;
}

/** Dates and numbers in the current language: `const f = useFormat(); f.date(iso)`. */
export function useFormat() {
  const locale = useLocale();
  return useMemo(() => formatters(locale), [locale]);
}

/**
 * For components in a prerendered shell. `t` is the current language once
 * hydrated (English before: use it for attributes such as aria-label and
 * placeholder). `tx(m => m.key)` gives text for the page: both languages
 * until hydrated, then just the current one.
 */
export function useShellT<N extends Namespace>(ns: N) {
  const locale = useHtmlLocale();
  const t = MESSAGES[locale ?? "en"][ns] as Messages<N>;
  const tx = useCallback(
    (pick: (m: Messages<N>) => string): ReactNode =>
      locale ? pick(MESSAGES[locale][ns] as Messages<N>) : <Bi en={pick(MESSAGES.en[ns])} nl={pick(MESSAGES.nl[ns] as Messages<N>)} />,
    [locale, ns],
  );
  return { t, tx, locale };
}

/** True once the page has hydrated (false while server rendering). */
export function useHydrated() {
  return useHtmlLocale() !== null;
}

/**
 * Changes the language: saves the cookie, switches <html lang> (so client
 * text changes at once) and refreshes the page so text made on the server
 * follows.
 */
export function useSetLocale() {
  const router = useRouter();
  return useCallback(
    (locale: Locale) => {
      document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_MAX_AGE}; samesite=lax`;
      document.documentElement.lang = locale;
      window.dispatchEvent(new Event(LOCALE_EVENT));
      router.refresh();
    },
    [router],
  );
}
