/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { formatters } from "./format";
import { isLocale, LOCALE_COOKIE, localeFromAcceptLanguage, type Locale } from "./locale";
import { MESSAGES, type Messages, type Namespace } from "./messages";

/**
 * The language of this request: the cookie, else the browser's language
 * (proxy.ts sets the cookie on the first visit, so the fallback is rare).
 * Reads the request, so call it in request-time code: inside <Suspense>,
 * in server actions and route handlers, never in "use cache".
 */
export const getLocale = cache(async (): Promise<Locale> => {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(value)) return value;
  return localeFromAcceptLanguage((await headers()).get("accept-language"));
});

/** The texts of one area in this request's language: `const t = await getT("drivers")`. */
export async function getT<N extends Namespace>(ns: N): Promise<Messages<N>> {
  return MESSAGES[await getLocale()][ns] as Messages<N>;
}

/** Dates and numbers in this request's language: `const f = await getFormat(); f.date(iso)`. */
export async function getFormat() {
  return formatters(await getLocale());
}
