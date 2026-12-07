"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition, type CSSProperties } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { todayIso } from "@/lib/dates";
import { LOGIN_ASKS, LOGIN_ASKS_DEFAULT } from "@/lib/documents";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { driverAppAccess } from "../actions";

/** The driver's app access: null when they have no login yet. */
/**
 * `lastSignInAt` is when they last opened the app (else last signed in).
 * `docsAsked`: the documents to send before the app opens; `docsDue`: those not sent yet.
 */
export type AppAccessState = { invitedAt: string; email: string | null; lastSignInAt: string | null; docsAsked: string[]; docsDue: string[] } | null;



const PHONE_ICON = "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2";

/** No look-alike characters (0/O, 1/l/I), so it is easy to read out or type over. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** A random password like "k7Mq-Tz4p-Rw9e": 12 random characters in groups of four. */
function generatePassword(): string {
  const bytes = crypto.getRandomValues(new Uint32Array(12));
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]);
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8)].map((g) => g.join("")).join("-");
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * "Driver app" on the driver's profile: shows whether they have the app, and
 * lets someone with Drivers "edit" make the login (an email and a password
 * the office passes on), change it, or remove access.
 */
export function AppAccess({
  driverId,
  driverName,
  workEmail,
  employment,
  app,
  canInvite,
  style,
}: {
  driverId: string;
  driverName: string;
  workEmail: string | null;
  employment: string;
  app: AppAccessState;
  canInvite: boolean;
  style: CSSProperties;
}) {
  const t = useT("driver").app;
  const f = useFormat();
  const [open, setOpen] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [docs, setDocs] = useState<string[]>([]);
  const [pending, start] = useTransition();

  const active = employment === "Onboarding" || employment === "Active";
  const blocked = !canInvite ? t.noRights : !active ? t.inactive : null;
  // An email login to change; an older phone-only login has no password yet, so it needs one like a new login.
  const hasLogin = Boolean(app?.email);
  const cleanEmail = email.trim().toLowerCase();
  // An existing login whose email and password stay: only the documents change.
  const sameLogin = hasLogin && password === "" && cleanEmail === app?.email;
  const docsChanged = [...docs].sort().join("|") !== [...(app?.docsAsked ?? [])].sort().join("|");
  const ready =
    EMAIL.test(cleanEmail) &&
    (hasLogin ? password === "" || password.length >= 8 : password.length >= 8) &&
    password.length <= 72 &&
    (!sameLogin || docsChanged);

  const openDialog = () => {
    setEmail(app?.email ?? workEmail ?? "");
    setPassword(app?.email ? "" : generatePassword());
    // A new login asks for the email, a selfie and a passport or ID card unless unticked.
    setDocs(app ? app.docsAsked : [...LOGIN_ASKS_DEFAULT]);
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    setPassword("");
  };

  const save = () =>
    start(async () => {
      const login = { email: cleanEmail, password };
      const res = await driverAppAccess(driverId, "save", login, { types: docs, keepLogin: sameLogin });
      if (!res.ok) return void toast({ text: res.error, tone: "crit" });
      close();
      if (sameLogin) return void toast({ text: t.docsSaved });
      const text = t.shareText(res.url ?? "", login.email, login.password);
      toast({
        text: t.saved,
        tone: "info",
        ms: 20_000,
        action: { label: t.copy, run: () => void navigator.clipboard.writeText(text).then(() => toast({ text: t.copied })) },
      });
    });

  const revoke = () =>
    start(async () => {
      const res = await driverAppAccess(driverId, "revoke");
      if (!res.ok) return void toast({ text: res.error, tone: "crit" });
      setConfirmRevoke(false);
      close();
      toast({ text: t.removed });
    });

  const status = app ? (app.lastSignInAt ? t.lastSignIn(f.ago(app.lastSignInAt)) : t.invited(f.date(todayIso(new Date(app.invitedAt))))) : null;
  const editable = !blocked && !pending;

  return (
    <>
      <button type="button" className="btn2" style={{ ...style, gap: 8, cursor: "pointer" }} onClick={openDialog}>
        {app?.lastSignInAt && (
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--ok)", flex: "none" }} />
        )}
        {t.button}
        {app?.lastSignInAt && <span className="sr-only-tc">{` · ${t.using}`}</span>}
      </button>

      <ConfirmDialog
        open={open && !confirmRevoke}
        title={t.title}
        icon={PHONE_ICON}
        confirmLabel={hasLogin ? t.save : t.create}
        confirmDisabled={!editable || !ready}
        onConfirm={save}
        onCancel={close}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (editable && ready) save();
          }}
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
        >
          {status && <p style={{ margin: 0, color: "var(--text)", fontWeight: 600 }}>{status}</p>}
          <p style={{ margin: 0 }}>{t.intro}</p>
          {blocked && <p style={{ margin: 0, color: "var(--warn)", fontWeight: 600 }}>{blocked}</p>}

          <label style={labelStyle}>
            {t.email}
            <input
              className="fld"
              type="email"
              autoComplete="off"
              spellCheck={false}
              maxLength={200}
              disabled={!editable}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <span style={hintStyle}>{t.emailHint}</span>
          </label>

          <label style={labelStyle}>
            {hasLogin ? t.newPassword : t.password}
            <span style={{ display: "flex", gap: 8 }}>
              <input
                className="fld"
                type="text"
                autoComplete="new-password"
                spellCheck={false}
                maxLength={72}
                disabled={!editable}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{ flex: 1, minWidth: 0, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}
              />
              <button type="button" className="btn2" disabled={!editable} onClick={() => setPassword(generatePassword())} style={smallBtn}>
                {t.generate}
              </button>
            </span>
            <span style={hintStyle}>{hasLogin ? t.keepPassword : t.passwordHint}</span>
          </label>

          <fieldset style={{ margin: 0, padding: 0, border: 0, display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
            <legend style={{ padding: 0, marginBottom: 6, color: "var(--text)", fontWeight: 600 }}>{t.docs}</legend>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: "6px 12px" }}>
              {LOGIN_ASKS.map((d) => {
                const on = docs.includes(d);
                const due = on && (app?.docsDue ?? []).includes(d);
                return (
                  <label key={d} style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 32, cursor: editable ? "pointer" : "default" }}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!editable}
                      onChange={(e) => setDocs((cur) => (e.target.checked ? [...cur, d] : cur.filter((x) => x !== d)))}
                      style={{ width: 16, height: 16, accentColor: "var(--green)" }}
                    />
                    <span style={{ color: "var(--text)" }}>{t.asks[d] ?? d}</span>
                    {on && (app?.docsAsked ?? []).includes(d) && (
                      <span aria-hidden="true" style={{ fontSize: 12, color: due ? "var(--warn)" : "var(--ok)", fontWeight: 700 }}>
                        {due ? "•" : "✓"}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
            <span style={hintStyle}>{t.docsHint}</span>
            {(app?.docsAsked.length ?? 0) > 0 && (
              <span style={{ fontSize: 13, fontWeight: 600, color: app?.docsDue.length ? "var(--warn)" : "var(--ok)" }}>
                {app?.docsDue.length ? t.docsDue(app.docsDue.map((d) => t.asks[d] ?? d).join(", ")) : t.docsDone}
              </span>
            )}
          </fieldset>

          {app && canInvite && (
            <button
              type="button"
              onClick={() => setConfirmRevoke(true)}
              disabled={pending}
              style={{
                alignSelf: "flex-start",
                padding: 0,
                minHeight: 32,
                border: 0,
                background: "transparent",
                color: "var(--crit)",
                font: "inherit",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {t.revoke}
            </button>
          )}
        </form>
      </ConfirmDialog>

      <ConfirmDialog
        open={open && confirmRevoke}
        title={t.revokeTitle}
        danger
        icon={PHONE_ICON}
        confirmLabel={t.revoke}
        confirmDisabled={pending}
        onConfirm={revoke}
        onCancel={() => setConfirmRevoke(false)}
      >
        {t.revokeBody(driverName)}
      </ConfirmDialog>
    </>
  );
}

const labelStyle: CSSProperties = { display: "flex", flexDirection: "column", gap: 6, color: "var(--text)", fontWeight: 600 };
const hintStyle: CSSProperties = { fontSize: 12, fontWeight: 400, color: "var(--muted)" };
const smallBtn: CSSProperties = {
  height: 40,
  padding: "0 14px",
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  fontWeight: 600,
  cursor: "pointer",
  flex: "none",
};
