"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Backdrop } from "@/components/Backdrop";
import { F } from "@/lib/fonts";
import { createClient } from "@/lib/supabase/client";
import { supabaseConfigured } from "@/lib/supabase/env";
import { useTheme } from "@/lib/theme";
import { useAmsClock } from "./Topbar";

type Locale = "en" | "nl";

const STRINGS = {
  en: {
    portal: "MANAGEMENT PORTAL",
    eyebrow: "1 TEAM · 1 MISSION · AMSTERDAM",
    line1: "One team.",
    line2: "One mission.",
    sub: "Drivers, placements and paperwork for every route out of Poortland, together in one system.",
    stat1: "drivers placed",
    stat2: "years active",
    stat3: "reachable",
    kicker: "SIGN IN",
    title: "Welcome back",
    lead: "Sign in to keep Team Cargo moving.",
    email: "Work email",
    password: "Password",
    show: "Show password",
    hide: "Hide password",
    caps: "Caps Lock is on",
    remember: "Keep me signed in",
    forgot: "Forgot password?",
    signin: "Sign in",
    signing: "Signing in…",
    or: "OR",
    passkey: "Passkey",
    link: "Email link",
    help: "Trouble signing in?",
    wa: "WhatsApp us",
    errEmail: "Enter a valid email address.",
    errPw: "Enter your password.",
    doneTitle: "You’re in",
    doneSub: "Opening your dashboard…",
    back: "Back to sign in",
    partners: "PARTNERS",
    langLabel: "Language",
    toDark: "Switch to dark mode",
    toLight: "Switch to light mode",
    sent: (e: string) => `If an account exists for ${e}, a sign-in link is on its way.`,
    reset: (e: string) => `If an account exists for ${e}, we sent reset instructions.`,
    pk: "Passkeys aren’t set up for Team Cargo yet. Use your password or an email link.",
    bad: "That email and password don’t match. Try again or use an email link.",
    failed: "Something went wrong. Check your connection and try again.",
    setup: "Supabase isn’t connected yet. Add the project URL and key to .env.local.",
    linkErr: "That link has expired or was already used. Request a new one.",
    ended: "Your session ended, for example because you signed out in another window. Sign in again.",
  },
  nl: {
    portal: "BEHEERPORTAAL",
    eyebrow: "1 TEAM · 1 MISSIE · AMSTERDAM",
    line1: "Eén team.",
    line2: "Eén missie.",
    sub: "Chauffeurs, plaatsingen en papierwerk voor elke route vanuit Poortland, samen in één systeem.",
    stat1: "chauffeurs geplaatst",
    stat2: "jaar actief",
    stat3: "bereikbaar",
    kicker: "INLOGGEN",
    title: "Welkom terug",
    lead: "Log in en houd Team Cargo in beweging.",
    email: "Zakelijk e-mailadres",
    password: "Wachtwoord",
    show: "Wachtwoord tonen",
    hide: "Wachtwoord verbergen",
    caps: "Caps Lock staat aan",
    remember: "Ingelogd blijven",
    forgot: "Wachtwoord vergeten?",
    signin: "Inloggen",
    signing: "Bezig met inloggen…",
    or: "OF",
    passkey: "Passkey",
    link: "Inloglink",
    help: "Problemen met inloggen?",
    wa: "Stuur ons een WhatsApp",
    errEmail: "Voer een geldig e-mailadres in.",
    errPw: "Voer je wachtwoord in.",
    doneTitle: "Je bent binnen",
    doneSub: "Je dashboard wordt geopend…",
    back: "Terug naar inloggen",
    partners: "PARTNERS",
    langLabel: "Taal",
    toDark: "Schakel naar donkere modus",
    toLight: "Schakel naar lichte modus",
    sent: (e: string) => `Als er een account bestaat voor ${e}, is er een inloglink onderweg.`,
    reset: (e: string) => `Als er een account bestaat voor ${e}, hebben we herstelinstructies gestuurd.`,
    pk: "Passkeys zijn nog niet ingesteld voor Team Cargo. Gebruik je wachtwoord of een inloglink.",
    bad: "Dit e-mailadres en wachtwoord horen niet bij elkaar. Probeer het opnieuw of gebruik een inloglink.",
    failed: "Er ging iets mis. Controleer je verbinding en probeer het opnieuw.",
    setup: "Supabase is nog niet gekoppeld. Zet de project-URL en sleutel in .env.local.",
    linkErr: "Deze link is verlopen of al gebruikt. Vraag een nieuwe aan.",
    ended: "Je sessie is beëindigd, bijvoorbeeld omdat je in een ander venster bent uitgelogd. Log opnieuw in.",
  },
};

/**
 * The partner strip: official logos (transparent, from /public/partners); a name
 * where there is no logo yet. h evens out the empty space some logo files carry.
 */
const PARTNERS: { name: string; logo?: string; h?: number }[] = [
  { name: "Amazon", logo: "/partners/amazon.svg", h: 22 },
  { name: "FedEx", logo: "/partners/fedex.svg", h: 22 },
  { name: "DPD", logo: "/partners/dpd.svg", h: 26 },
  { name: "GLS", logo: "/partners/gls.svg", h: 20 },
  { name: "Transmission", logo: "/partners/transmission.svg", h: 40 },
  { name: "Strunix Tech" },
];

const glassPill = {
  background: "var(--glass)",
  border: "1px solid var(--glass-line)",
  backdropFilter: "blur(20px) saturate(1.5)",
  WebkitBackdropFilter: "blur(20px) saturate(1.5)",
} as const;

const validEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

function Svg({ children, size = 18, sw }: { children: React.ReactNode; size?: number; sw?: number }) {
  return (
    <svg
      className="ic"
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ width: size, height: size, flex: "none", ...(sw ? { strokeWidth: sw } : null) }}
    >
      {children}
    </svg>
  );
}

type Notice = "sent" | "reset" | "pk" | "bad" | "failed" | "setup" | "linkErr" | "ended" | null;
const ERROR_NOTICES: Notice[] = ["pk", "bad", "failed", "setup", "linkErr"];

/** `initialNotice` comes from the URL (?setup=1, ?error=link, ?error=session), read by the page. */
export function SignIn({ initialNotice = null }: { initialNotice?: "setup" | "linkErr" | "ended" | null }) {
  const router = useRouter();
  const clock = useAmsClock();
  const { isDark, toggle } = useTheme();

  const [locale, setLocale] = useState<Locale>("en");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [caps, setCaps] = useState(false);
  const [errs, setErrs] = useState<{ email?: boolean; pw?: boolean }>({});
  const [notice, setNotice] = useState<Notice>(supabaseConfigured ? initialNotice : "setup");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const t = STRINGS[locale];
  const isEn = locale === "en";
  const em = email.trim();
  const noticeText = notice === "sent" ? t.sent(em) : notice === "reset" ? t.reset(em) : notice ? t[notice] : null;
  const noticeIsError = ERROR_NOTICES.includes(notice);

  /** Runs a Supabase auth call; shows a notice instead of throwing. */
  const authCall = async (run: (sb: ReturnType<typeof createClient>) => Promise<{ error: unknown }>, ok: Notice) => {
    if (!supabaseConfigured) return setNotice("setup");
    setErrs({});
    try {
      const { error } = await run(createClient());
      setNotice(error ? "failed" : ok);
    } catch {
      setNotice("failed");
    }
  };
  const callbackUrl = (next: string) => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
  const themeLabel = isDark ? t.toLight : t.toDark;

  const checkEmail = () => {
    if (!validEmail(email)) {
      setErrs({ email: true });
      setNotice(null);
      return false;
    }
    return true;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = { email: !validEmail(email), pw: !password };
    if (next.email || next.pw) {
      setErrs(next);
      setNotice(null);
      return;
    }
    if (!supabaseConfigured) return setNotice("setup");
    setLoading(true);
    setErrs({});
    setNotice(null);
    try {
      const { error } = await createClient().auth.signInWithPassword({ email: em, password });
      if (error) {
        setLoading(false);
        setNotice(error.status === 400 ? "bad" : "failed");
        return;
      }
    } catch {
      setLoading(false);
      setNotice("failed");
      return;
    }
    setLoading(false);
    setDone(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      router.replace("/dashboard");
      router.refresh();
    }, 700);
  };

  const fieldStyle = (invalid?: boolean, padRight = 16) =>
    ({
      width: "100%",
      height: 58,
      padding: `20px ${padRight}px 4px 46px`,
      borderRadius: 16,
      border: `1px solid ${invalid ? "var(--err)" : "var(--line)"}`,
      background: "var(--field)",
      color: "var(--text)",
      font: `500 15px ${F.body}`,
    }) as const;

  const ghostBtn = {
    height: 50,
    borderRadius: 14,
    border: "1px solid var(--line)",
    background: "var(--field)",
    color: "var(--text)",
    font: `600 14px ${F.body}`,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  } as const;

  return (
    <div
      className="login"
      lang={locale}
      style={{
        position: "relative",
        minHeight: "100vh",
        width: "100%",
        overflow: "hidden",
        background: "var(--bg)",
        color: "var(--text)",
        fontFamily: F.body,
      }}
    >
      <Backdrop />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background: "linear-gradient(180deg, transparent 45%, var(--bg) 96%)",
        }}
      />

      <div
        className="tc-grid"
        style={{
          position: "relative",
          minHeight: "100vh",
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) 460px",
          gridTemplateRows: "auto 1fr auto",
          columnGap: 56,
          rowGap: 24,
          padding: "28px 44px 24px",
        }}
      >
        {/* Header */}
        <header
          style={{
            gridColumn: "1 / -1",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <a
            href="https://teamcargoweb.vercel.app"
            aria-label="Team Cargo website"
            style={{ display: "flex", alignItems: "center", gap: 12, color: "var(--text)", textDecoration: "none" }}
          >
            <Image src="/brand/mark.png" alt="" width={38} height={38} style={{ height: 38, width: "auto" }} priority />
            <span style={{ fontFamily: F.display, fontWeight: 700, fontSize: 16, letterSpacing: ".14em" }}>
              TEAM <span style={{ color: "var(--accent)" }}>CARGO</span>
            </span>
            <span
              className="tc-hide"
              style={{
                font: `500 11px ${F.mono}`,
                letterSpacing: ".12em",
                padding: "5px 9px",
                borderRadius: 99,
                border: "1px solid var(--line)",
                color: "var(--muted)",
              }}
            >
              {t.portal}
            </span>
          </a>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              className="tc-hide"
              style={{
                ...glassPill,
                display: "flex",
                alignItems: "center",
                gap: 8,
                height: 44,
                padding: "0 14px",
                borderRadius: 99,
                font: `500 12px ${F.mono}`,
                letterSpacing: ".08em",
                color: "var(--muted)",
              }}
            >
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--flow)", boxShadow: "0 0 0 4px var(--ring)" }} />
              AMS {clock || "--:--"}
            </div>

            <div
              role="group"
              aria-label={t.langLabel}
              style={{ ...glassPill, position: "relative", display: "flex", padding: 4, height: 44, borderRadius: 99 }}
            >
              <span
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: 4,
                  left: 4,
                  width: 46,
                  height: 34,
                  borderRadius: 99,
                  background: "var(--sel)",
                  boxShadow: "0 2px 8px rgba(0,0,0,.12)",
                  transition: "transform .3s cubic-bezier(.3,.7,.2,1)",
                  transform: isEn ? "translateX(0)" : "translateX(46px)",
                }}
              />
              {(["en", "nl"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLocale(l)}
                  aria-pressed={locale === l}
                  style={{
                    position: "relative",
                    width: 46,
                    border: 0,
                    background: "transparent",
                    cursor: "pointer",
                    borderRadius: 99,
                    font: `600 13px ${F.body}`,
                    color: "var(--text)",
                  }}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="tc-ghost"
              onClick={toggle}
              aria-label={themeLabel}
              title={themeLabel}
              style={{
                ...glassPill,
                width: 44,
                height: 44,
                borderRadius: "50%",
                color: "var(--text)",
                cursor: "pointer",
                display: "grid",
                placeItems: "center",
              }}
            >
              {isDark ? (
                <Svg size={19}>
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </Svg>
              ) : (
                <Svg size={19}>
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </Svg>
              )}
            </button>
          </div>
        </header>

        {/* Hero */}
        <section
          className="tc-hide rise"
          style={{ alignSelf: "end", display: "flex", flexDirection: "column", gap: 22, maxWidth: 760, paddingBottom: 8 }}
        >
          <div style={{ font: `500 12px ${F.mono}`, letterSpacing: ".16em", color: "var(--accent)" }}>{t.eyebrow}</div>
          <h2
            className="tc-h1"
            style={{ margin: 0, fontFamily: F.display, fontWeight: 700, fontSize: 84, lineHeight: 0.98, letterSpacing: "-.035em" }}
          >
            {t.line1}
            <br />
            <span style={{ color: "var(--accent)" }}>{t.line2}</span>
          </h2>
          <p style={{ margin: 0, maxWidth: 520, fontSize: 18, lineHeight: 1.55, color: "var(--muted)" }}>{t.sub}</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {[
              ["500+", t.stat1],
              ["7+", t.stat2],
              ["24/7", t.stat3],
            ].map(([v, l]) => (
              <div key={v} style={{ ...glassPill, padding: "12px 18px", borderRadius: 18 }}>
                <div style={{ font: `700 22px ${F.display}` }}>{v}</div>
                <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{l}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Card */}
        <section
          className="tc-card rise"
          style={{
            alignSelf: "center",
            width: "100%",
            padding: 40,
            borderRadius: 32,
            background: "var(--glass)",
            border: "1px solid var(--glass-line)",
            backdropFilter: "blur(28px) saturate(1.6)",
            WebkitBackdropFilter: "blur(28px) saturate(1.6)",
            boxShadow: "var(--shadow)",
            animationDelay: ".12s",
          }}
        >
          {done ? (
            <div
              role="status"
              style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 16, padding: "48px 0" }}
            >
              <div
                style={{
                  width: 76,
                  height: 76,
                  borderRadius: "50%",
                  display: "grid",
                  placeItems: "center",
                  background: "var(--primary)",
                  color: "var(--on-primary)",
                  boxShadow: "0 0 0 10px var(--ring)",
                }}
              >
                <Svg size={34} sw={2.4}>
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </Svg>
              </div>
              <div style={{ font: `700 24px ${F.display}`, letterSpacing: "-.02em" }}>{t.doneTitle}</div>
              <div style={{ fontSize: 15, color: "var(--muted)" }}>{t.doneSub}</div>
              <button
                type="button"
                className="tc-ghost"
                onClick={() => {
                  clearTimeout(timer.current);
                  setDone(false);
                  setPassword("");
                }}
                style={{
                  marginTop: 8,
                  height: 44,
                  padding: "0 18px",
                  borderRadius: 99,
                  border: "1px solid var(--line)",
                  background: "transparent",
                  color: "var(--text)",
                  font: `600 14px ${F.body}`,
                  cursor: "pointer",
                }}
              >
                {t.back}
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ font: `500 11px ${F.mono}`, letterSpacing: ".16em", color: "var(--muted)" }}>{t.kicker}</div>
                <h1 style={{ margin: 0, fontFamily: F.display, fontWeight: 700, fontSize: 30, letterSpacing: "-.025em" }}>{t.title}</h1>
                <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: "var(--muted)" }}>{t.lead}</p>
              </div>

              {noticeText && (
                <div
                  role={noticeIsError ? "alert" : "status"}
                  style={{
                    display: "flex",
                    gap: 10,
                    padding: "12px 14px",
                    borderRadius: 14,
                    background: noticeIsError ? "var(--crit-bg)" : "var(--ok-bg)",
                    color: noticeIsError ? "var(--err)" : "var(--ok)",
                    fontSize: 14,
                    lineHeight: 1.45,
                    fontWeight: 500,
                  }}
                >
                  <span style={{ marginTop: 1 }}>
                    <Svg>
                      {noticeIsError ? (
                        <>
                          <circle cx="12" cy="12" r="10" />
                          <path d="M12 8v4M12 16h.01" />
                        </>
                      ) : (
                        <>
                          <path d="M22 11.1V12a10 10 0 1 1-5.9-9.1" />
                          <path d="M22 4 12 14l-3-3" />
                        </>
                      )}
                    </Svg>
                  </span>
                  <span>{noticeText}</span>
                </div>
              )}

              <form onSubmit={submit} noValidate style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div>
                  <div className="fl" style={{ position: "relative" }}>
                    <span style={{ position: "absolute", left: 16, top: 19, color: "var(--muted)", display: "flex" }}>
                      <Svg>
                        <rect x="3" y="5" width="18" height="14" rx="2" />
                        <path d="m3 7 9 6 9-6" />
                      </Svg>
                    </span>
                    <input
                      id="tc-email"
                      type="email"
                      autoComplete="username"
                      placeholder=" "
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setErrs((s) => ({ ...s, email: false }));
                      }}
                      aria-invalid={!!errs.email}
                      aria-describedby={errs.email ? "tc-email-err" : undefined}
                      style={fieldStyle(errs.email)}
                    />
                    <label htmlFor="tc-email">{t.email}</label>
                  </div>
                  {errs.email && (
                    <div
                      id="tc-email-err"
                      role="alert"
                      style={{ fontSize: 13, color: "var(--err)", fontWeight: 500, margin: "6px 0 0 4px" }}
                    >
                      {t.errEmail}
                    </div>
                  )}
                </div>

                <div>
                  <div className="fl" style={{ position: "relative" }}>
                    <span style={{ position: "absolute", left: 16, top: 19, color: "var(--muted)", display: "flex" }}>
                      <Svg>
                        <rect x="4" y="11" width="16" height="10" rx="2" />
                        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                      </Svg>
                    </span>
                    <input
                      id="tc-pw"
                      type={showPw ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder=" "
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setErrs((s) => ({ ...s, pw: false }));
                      }}
                      onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))}
                      aria-invalid={!!errs.pw}
                      aria-describedby={errs.pw ? "tc-pw-err" : undefined}
                      style={fieldStyle(errs.pw, 56)}
                    />
                    <label htmlFor="tc-pw">{t.password}</label>
                    <button
                      type="button"
                      className="tc-ghost"
                      onClick={() => setShowPw((v) => !v)}
                      aria-label={showPw ? t.hide : t.show}
                      aria-pressed={showPw}
                      style={{
                        position: "absolute",
                        right: 7,
                        top: 7,
                        width: 44,
                        height: 44,
                        border: 0,
                        borderRadius: 12,
                        background: "transparent",
                        color: "var(--muted)",
                        cursor: "pointer",
                        display: "grid",
                        placeItems: "center",
                      }}
                    >
                      {showPw ? (
                        <Svg>
                          <path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                        </Svg>
                      ) : (
                        <Svg>
                          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                          <circle cx="12" cy="12" r="3" />
                        </Svg>
                      )}
                    </button>
                  </div>
                  {caps && <div style={{ fontSize: 13, color: "var(--muted)", margin: "6px 0 0 4px" }}>⇪ {t.caps}</div>}
                  {errs.pw && (
                    <div id="tc-pw-err" role="alert" style={{ fontSize: 13, color: "var(--err)", fontWeight: 500, margin: "6px 0 0 4px" }}>
                      {t.errPw}
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, margin: "4px 0 6px" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, cursor: "pointer", minHeight: 32 }}>
                    <input className="sw" type="checkbox" role="switch" checked={remember} onChange={() => setRemember((v) => !v)} />
                    {t.remember}
                  </label>
                  <a
                    href="#"
                    onClick={(e) => {
                      e.preventDefault();
                      if (checkEmail())
                        authCall((sb) => sb.auth.resetPasswordForEmail(em, { redirectTo: callbackUrl("/reset-password") }), "reset");
                    }}
                    style={{ fontSize: 14 }}
                  >
                    {t.forgot}
                  </a>
                </div>

                <button
                  type="submit"
                  className="tc-btn"
                  disabled={loading}
                  style={{
                    height: 58,
                    border: 0,
                    borderRadius: 16,
                    background: "var(--primary)",
                    color: "var(--on-primary)",
                    font: `600 16px ${F.body}`,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 10,
                  }}
                >
                  {loading && (
                    <span className="tc-spin" style={{ display: "flex" }}>
                      <Svg sw={2.4}>
                        <circle cx="12" cy="12" r="9" style={{ opacity: 0.3 }} />
                        <path d="M21 12a9 9 0 0 0-9-9" />
                      </Svg>
                    </span>
                  )}
                  {loading ? t.signing : t.signin}
                  {!loading && (
                    <span className="arr" style={{ display: "flex" }}>
                      <Svg sw={2.2}>
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </Svg>
                    </span>
                  )}
                </button>
              </form>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  color: "var(--muted)",
                  font: `500 11px ${F.mono}`,
                  letterSpacing: ".14em",
                }}
              >
                <div style={{ flex: 1, height: 1, background: "var(--line)" }} />
                {t.or}
                <div style={{ flex: 1, height: 1, background: "var(--line)" }} />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                <button
                  type="button"
                  className="tc-ghost"
                  onClick={() => {
                    setErrs({});
                    setNotice("pk");
                  }}
                  style={ghostBtn}
                >
                  <Svg>
                    <path d="M12 11v4M8.6 7.6A5 5 0 0 1 17 11v1.5M7 14.5V11a5 5 0 0 1 .3-1.7M10 21a8 8 0 0 0 2-5.5M14.6 20.5c.6-1.5.9-3.3.9-5.5V14M4 13v-2a8 8 0 0 1 13.5-5.8M20 11v1" />
                  </Svg>
                  {t.passkey}
                </button>
                <button
                  type="button"
                  className="tc-ghost"
                  onClick={() => {
                    if (checkEmail())
                      authCall(
                        (sb) =>
                          sb.auth.signInWithOtp({
                            email: em,
                            options: { shouldCreateUser: false, emailRedirectTo: callbackUrl("/dashboard") },
                          }),
                        "sent",
                      );
                  }}
                  style={ghostBtn}
                >
                  <Svg>
                    <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" />
                  </Svg>
                  {t.link}
                </button>
              </div>

              <div style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.5, textAlign: "center" }}>
                {t.help} <a href="https://wa.me/31685352412">{t.wa}</a>
              </div>
            </div>
          )}
        </section>

        {/* Footer: partner marquee */}
        <footer
          className="tc-hide"
          style={{
            gridColumn: "1 / -1",
            display: "flex",
            alignItems: "center",
            gap: 24,
            font: `500 11px ${F.mono}`,
            letterSpacing: ".12em",
            color: "var(--muted)",
          }}
        >
          <span style={{ flex: "none" }}>{t.partners}</span>
          <div
            style={{
              flex: 1,
              minWidth: 0,
              overflow: "hidden",
              WebkitMaskImage: "linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)",
              maskImage: "linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)",
            }}
          >
            <div
              className="marq"
              style={{ alignItems: "center", gap: 56, font: `600 13px ${F.display}`, letterSpacing: ".1em", color: "var(--text)" }}
            >
              {[0, 1].flatMap((copy) =>
                PARTNERS.map((p) =>
                  p.logo ? (
                    // Static SVGs from /public: next/image adds nothing here.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={`${copy}-${p.name}`}
                      className="plogo"
                      src={p.logo}
                      alt={copy === 0 ? p.name : ""}
                      aria-hidden={copy === 1 || undefined}
                      draggable={false}
                      style={{ height: p.h, width: "auto", display: "block", flex: "none" }}
                    />
                  ) : (
                    <span key={`${copy}-${p.name}`} className="plogo-text" aria-hidden={copy === 1 || undefined}>
                      {p.name.toUpperCase()}
                    </span>
                  ),
                ),
              )}
            </div>
          </div>
          <span style={{ flex: "none" }}>© 2026 · KVK 84820667</span>
        </footer>
      </div>
    </div>
  );
}
