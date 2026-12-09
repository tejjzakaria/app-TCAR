/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DRIVER_WORK_COOKIE } from "@/lib/driver-team";
import { isLocale, LOCALE_COOKIE, LOCALE_MAX_AGE, localeFromAcceptLanguage } from "@/lib/i18n/locale";
import { DRIVER_COOKIE, SUPABASE_KEY, SUPABASE_URL, supabaseConfigured } from "@/lib/supabase/env";

// Pages anyone can open without signing in.
const PUBLIC = ["/", "/auth/callback", "/auth/invite", "/reset-password"];
// Drivers' weekly links: no sign-in, the secret in the URL is the key.
const LINK = /^\/w\/[A-Za-z0-9_-]{1,64}$/;
// Two-step sign-in: set up or enter the authenticator app code.
const MFA = "/mfa";
// The driver app: its own session (phone + text code), its own sign-in page.
const DRIVER = /^\/driver(?:\/|$)/;
const DRIVER_SIGN_IN = "/driver/sign-in";
// Driver app files anyone can open: sign-in, the home-screen manifest and the
// service worker (the browser fetches it to check for updates, signed in or not).
const DRIVER_OPEN = [DRIVER_SIGN_IN, "/driver/manifest.webmanifest", "/driver/sw.js"];

/**
 * Keeps the Supabase session fresh on every request and does the optimistic
 * redirects: signed-out visitors go to the sign-in page, signed-in users who
 * have not entered their authenticator code yet go to /mfa, and fully signed-in
 * users skip both. Real access control is Row Level Security in the database,
 * which also refuses sessions without two-step sign-in.
 */
export async function proxy(request: NextRequest) {
  // First visit: pick the language from the browser and remember it, so the
  // page (server and client) and later visits agree on it.
  let newLocale: string | null = null;
  if (!isLocale(request.cookies.get(LOCALE_COOKIE)?.value)) {
    newLocale = localeFromAcceptLanguage(request.headers.get("accept-language"));
    request.cookies.set(LOCALE_COOKIE, newLocale);
  }
  const withLocale = (res: NextResponse) => {
    if (newLocale) res.cookies.set(LOCALE_COOKIE, newLocale, { path: "/", maxAge: LOCALE_MAX_AGE, sameSite: "lax" });
    return res;
  };
  return withLocale(await route(request));
}

async function route(request: NextRequest) {
  if (!supabaseConfigured) return NextResponse.next({ request });
  if (DRIVER.test(request.nextUrl.pathname)) return driverRoute(request);

  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Validates the token (and refreshes it when needed). Don't put code between
  // createServerClient and this call.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  // "aal2" once the authenticator code was entered in this session.
  const verified = data?.claims?.aal === "aal2";
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC.includes(path);

  // A driver's link never redirects, whoever is signed in on this device.
  if (LINK.test(path)) return response;

  const redirectTo = (to: string) => {
    const url = request.nextUrl.clone();
    url.pathname = to;
    url.search = "";
    const res = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  if (!signedIn) return isPublic ? response : redirectTo("/");
  // Email links and password reset still work; everything else waits for the code.
  if (!verified) return path === MFA || (isPublic && path !== "/") ? response : redirectTo(MFA);
  if (path === "/" || path === MFA) return redirectTo("/dashboard");
  return response;
}

/**
 * The driver app: keeps the driver's session fresh (its own cookie, so a
 * portal session in the same browser is never used or touched) and sends
 * signed-out drivers to the driver sign-in page. No authenticator step:
 * driver accounts can read only their own data (see the driver_app migration).
 */
async function driverRoute(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookieOptions: { name: DRIVER_COOKIE },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Validates the token (and refreshes it when needed). Don't put code between
  // createServerClient and this call.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const path = request.nextUrl.pathname;

  const redirectTo = (to: string) => {
    const url = request.nextUrl.clone();
    url.pathname = to;
    url.search = "";
    const res = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  if (!signedIn) return DRIVER_OPEN.includes(path) ? response : redirectTo(DRIVER_SIGN_IN);
  // Signed in: skip the sign-in page, unless it was sent there to sign out
  // (an account that is no longer linked to a driver, or that signed in on
  // another phone since: one phone at a time).
  const signOut = request.nextUrl.searchParams.has("gone") || request.nextUrl.searchParams.has("other");
  if (path === DRIVER_SIGN_IN && !signOut) return redirectTo("/driver");
  // A team leader opens the app on Team. Only a fresh page load of plain
  // /driver (the home-screen icon, after signing in): moving around inside the
  // app is a fetch, not a document load, so My work stays reachable. A tapped
  // shift reminder opens /driver?work (sw.js), and a team leader who just chose
  // My work has the cookie. Browsers without Sec-Fetch-Dest open on My work.
  if (
    path === "/driver" &&
    !request.nextUrl.search &&
    request.method === "GET" &&
    request.headers.get("sec-fetch-dest") === "document" &&
    !request.cookies.has(DRIVER_WORK_COOKIE)
  ) {
    const { data: role } = await supabase.rpc("driver_team_role");
    if ((role as { role?: string } | null)?.role === "voorman") return redirectTo("/driver/team");
  }
  return response;
}

export const config = {
  // Everything except static files and images.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|brand/|fonts/|Team Cargo design/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
