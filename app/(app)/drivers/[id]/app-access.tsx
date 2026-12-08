"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Icon, ICONS } from "@/components/Icon";
import { todayIso } from "@/lib/dates";
import { LOGIN_ASKS, LOGIN_ASKS_DEFAULT } from "@/lib/documents";
import { loginEmailFor } from "@/lib/drivers/login-email";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { driverAppAccess } from "../actions";

/**
 * The driver's app access: null when they have no login yet.
 * `lastSignInAt` is when they last opened the app (else last signed in).
 * `docsAsked`: the documents to send before the app opens; `docsDue`: those not sent yet.
 * `photoFiles`: the documents the driver may send from files (the rest only with the app's camera).
 */
export type AppAccessState = {
  invitedAt: string;
  email: string | null;
  lastSignInAt: string | null;
  docsAsked: string[];
  docsDue: string[];
  photoFiles: string[];
} | null;

const PHONE_ICON = "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2";
const REFRESH_ICON = "M20 11a8 8 0 0 0-14.9-3.9M4 4v4h4M4 13a8 8 0 0 0 14.9 3.9M20 20v-4h-4";
const COPY_ICON =
  "M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1";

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
 * the office passes on), change it, choose what the driver sends first, or
 * remove access. A new login's email is made from the name
 * ("Zakaria Tejjani" → z.tejjani@teamcargo.nl).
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
  const tc = useT("common");
  const f = useFormat();
  const emailId = useId();
  const passwordId = useId();
  const [open, setOpen] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [docs, setDocs] = useState<string[]>([]);
  const [files, setFiles] = useState<string[]>([]);
  const [pending, start] = useTransition();

  const suggested = loginEmailFor(driverName);
  const active = employment === "Onboarding" || employment === "Active";
  const blocked = !canInvite ? t.noRights : !active ? t.inactive : null;
  // An email login to change; an older phone-only login has no password yet, so it needs one like a new login.
  const hasLogin = Boolean(app?.email);
  const cleanEmail = email.trim().toLowerCase();
  // An existing login whose email and password stay: only the documents change.
  const sameLogin = hasLogin && password === "" && cleanEmail === app?.email;
  const docsChanged = [...docs].sort().join("|") !== [...(app?.docsAsked ?? [])].sort().join("|");
  const filesChanged = [...files].sort().join("|") !== [...(app?.photoFiles ?? [])].sort().join("|");
  const ready =
    EMAIL.test(cleanEmail) &&
    (hasLogin ? password === "" || password.length >= 8 : password.length >= 8) &&
    password.length <= 72 &&
    (!sameLogin || docsChanged || filesChanged);

  const openDialog = () => {
    setEmail(app?.email ?? workEmail ?? suggested ?? "");
    setPassword(app?.email ? "" : generatePassword());
    // A new login asks for the email, a selfie and a passport or ID card unless unticked.
    setDocs(app ? app.docsAsked : [...LOGIN_ASKS_DEFAULT]);
    setFiles(app?.photoFiles ?? []);
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    setPassword("");
  };

  const save = () =>
    start(async () => {
      const login = { email: cleanEmail, password };
      const res = await driverAppAccess(driverId, "save", login, {
        types: docs,
        keepLogin: sameLogin,
        files: filesChanged ? files : undefined,
      });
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

  const status = !app
    ? { text: t.statusNone, tone: "var(--muted)" }
    : app.lastSignInAt
      ? { text: `${t.statusUsing} · ${t.lastSignIn(f.ago(app.lastSignInAt))}`, tone: "var(--ok)" }
      : { text: `${t.statusMade} · ${t.invited(f.date(todayIso(new Date(app.invitedAt))))}`, tone: "var(--warn)" };
  const editable = !blocked && !pending;
  const toggle = (d: string, on: boolean) => setDocs((cur) => (on ? [...cur, d] : cur.filter((x) => x !== d)));
  const canCopyLogin = EMAIL.test(cleanEmail) && password.length > 0;
  const copyLogin = () => void navigator.clipboard.writeText(`${cleanEmail}\n${password}`).then(() => toast({ text: t.loginCopied }));

  return (
    <>
      <button type="button" className="btn2" style={{ ...style, gap: 8, cursor: "pointer" }} onClick={openDialog}>
        {app?.lastSignInAt && (
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--ok)", flex: "none" }} />
        )}
        {t.button}
        {app?.lastSignInAt && <span className="sr-only-tc">{` · ${t.using}`}</span>}
      </button>

      <AppDialog
        open={open && !confirmRevoke}
        title={t.title}
        subtitle={driverName}
        status={status}
        onClose={close}
        onSubmit={() => editable && ready && save()}
        footer={
          <>
            {app && canInvite && (
              <button type="button" onClick={() => setConfirmRevoke(true)} disabled={pending} style={dangerLink}>
                {t.revoke}
              </button>
            )}
            <span style={{ flex: 1 }} />
            <button type="button" className="btn2" onClick={close} style={btnSecondary}>
              {tc.cancel}
            </button>
            <button
              type="submit"
              className="btnl"
              disabled={!editable || !ready}
              style={{ ...btnPrimary, opacity: !editable || !ready ? 0.5 : 1, cursor: !editable || !ready ? "default" : "pointer" }}
            >
              {hasLogin ? t.save : t.create}
            </button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: "var(--muted)" }}>{t.intro}</p>
        {blocked && (
          <p
            role="status"
            style={{
              margin: 0,
              padding: "10px 14px",
              borderRadius: 12,
              background: "var(--chip)",
              color: "var(--warn)",
              fontWeight: 600,
              fontSize: 13,
            }}
          >
            {blocked}
          </p>
        )}

        <Section title={t.login}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
            <Field id={emailId} label={t.email} hint={!hasLogin && suggested && cleanEmail === suggested ? t.emailFromName : t.emailHint}>
              <input
                id={emailId}
                className="fld"
                type="email"
                autoComplete="off"
                spellCheck={false}
                maxLength={200}
                disabled={!editable}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{ width: "100%" }}
              />
              {!hasLogin && suggested && cleanEmail !== suggested && editable && (
                <button type="button" onClick={() => setEmail(suggested)} style={linkBtn}>
                  {t.useSuggested(suggested)}
                </button>
              )}
            </Field>
            <Field id={passwordId} label={hasLogin ? t.newPassword : t.password} hint={hasLogin ? t.keepPassword : t.passwordHint}>
              <span style={{ display: "flex", gap: 6 }}>
                <input
                  id={passwordId}
                  className="fld"
                  type="text"
                  autoComplete="new-password"
                  spellCheck={false}
                  maxLength={72}
                  disabled={!editable}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  style={{ flex: 1, minWidth: 0, font: `500 14px ${F.mono}`, letterSpacing: ".02em" }}
                />
                <IconButton label={t.generate} icon={REFRESH_ICON} disabled={!editable} onClick={() => setPassword(generatePassword())} />
                <IconButton
                  label={t.copyPassword}
                  icon={COPY_ICON}
                  disabled={!password}
                  onClick={() => void navigator.clipboard.writeText(password).then(() => toast({ text: t.passwordCopied }))}
                />
              </span>
            </Field>
          </div>
          <span style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn2"
              disabled={!canCopyLogin}
              onClick={copyLogin}
              style={{
                ...btnSecondary,
                height: 38,
                padding: "0 14px",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                opacity: canCopyLogin ? 1 : 0.5,
                cursor: canCopyLogin ? "pointer" : "default",
              }}
            >
              <Icon d={COPY_ICON} size={15} />
              {t.copyLogin}
            </button>
            {hasLogin && !password && <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.copyLoginNeedsPassword}</span>}
          </span>
        </Section>

        <Section title={t.docs} aside={t.docsCount(docs.length, LOGIN_ASKS.length)}>
          <div
            role="group"
            aria-label={t.docs}
            style={{ display: "flex", flexDirection: "column", borderRadius: 14, border: "1px solid var(--line)", overflow: "hidden" }}
          >
            {LOGIN_ASKS.map((d, i) => {
              const on = docs.includes(d);
              const asked = (app?.docsAsked ?? []).includes(d);
              const due = asked && (app?.docsDue ?? []).includes(d);
              const label = t.asks[d] ?? d;
              return (
                <AskRow
                  key={d}
                  label={label}
                  checked={on}
                  first={i === 0}
                  disabled={!editable}
                  badge={on && asked ? (due ? { text: t.docsToDo, tone: "var(--warn)" } : { text: t.docsSent, tone: "var(--ok)" }) : null}
                  onChange={(next) => toggle(d, next)}
                  files={
                    // The private email is typed, not photographed.
                    d === "Private email"
                      ? null
                      : {
                          text: t.fromFiles,
                          label: t.fromFilesFor(label),
                          on: files.includes(d),
                          onChange: (next) => setFiles((cur) => (next ? [...cur, d] : cur.filter((x) => x !== d))),
                        }
                  }
                />
              );
            })}
          </div>
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: "var(--muted)" }}>
            {t.docsHint} {t.fromFilesHint}
          </p>
          {(app?.docsAsked.length ?? 0) > 0 && (
            <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: app?.docsDue.length ? "var(--warn)" : "var(--ok)" }}>
              {app?.docsDue.length ? t.docsDue(app.docsDue.map((d) => t.asks[d] ?? d).join(", ")) : t.docsDone}
            </p>
          )}
        </Section>
      </AppDialog>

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

/** The dialog shell: header with icon, title, driver and status; scrolling body; footer actions. */
export function AppDialog({
  open,
  title,
  subtitle,
  status,
  onClose,
  onSubmit,
  footer,
  children,
  icon = PHONE_ICON,
}: {
  open: boolean;
  title: string;
  subtitle: string;
  status: { text: string; tone: string };
  onClose: () => void;
  onSubmit: () => void;
  footer: ReactNode;
  children: ReactNode;
  /** The header icon's path (a phone by default). */
  icon?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const tc = useT("common");

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        width: "min(640px, calc(100vw - 32px))",
        maxHeight: "calc(100dvh - 48px)",
        margin: "auto",
        padding: 0,
        border: "1px solid var(--glass-line)",
        borderRadius: 24,
        background: "var(--menu)",
        color: "var(--text)",
        boxShadow: "0 40px 90px -30px rgba(6,40,20,.55)",
        font: `400 14px ${F.body}`,
        overflow: "hidden",
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        style={{ display: "flex", flexDirection: "column", maxHeight: "calc(100dvh - 48px)" }}
      >
        <header
          style={{ display: "flex", alignItems: "center", gap: 14, padding: "20px 22px 16px", borderBottom: "1px solid var(--line)" }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              flex: "none",
              display: "grid",
              placeItems: "center",
              background: "var(--tint)",
              color: "var(--green)",
            }}
          >
            <Icon d={icon} size={20} />
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 id={titleId} style={{ margin: 0, font: `700 18px ${F.display}`, letterSpacing: "-.015em" }}>
              {title}
              <span style={{ fontWeight: 500, color: "var(--muted)" }}>{` · ${subtitle}`}</span>
            </h2>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, fontSize: 12.5, color: "var(--muted)" }}>
              <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: "50%", background: status.tone, flex: "none" }} />
              {status.text}
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label={tc.close} className="btn2" style={closeBtn}>
            <Icon d={ICONS.close} size={16} />
          </button>
        </header>
        <div style={{ padding: "18px 22px", display: "flex", flexDirection: "column", gap: 18, overflowY: "auto", minHeight: 0 }}>
          {children}
        </div>
        <footer style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 22px 18px", borderTop: "1px solid var(--line)" }}>
          {footer}
        </footer>
      </form>
    </dialog>
  );
}

export function Section({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--muted)" }}>
          {title}
        </h3>
        {aside && <span style={{ fontSize: 12, color: "var(--muted)" }}>{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <label htmlFor={id} style={{ fontSize: 13, fontWeight: 600, color: "var(--text)" }}>
        {label}
      </label>
      {children}
      {hint && <span style={{ fontSize: 12, lineHeight: 1.45, color: "var(--muted)" }}>{hint}</span>}
    </div>
  );
}

function IconButton({ label, icon, disabled, onClick }: { label: string; icon: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="btn2"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      style={{
        width: 42,
        height: 42,
        flex: "none",
        display: "grid",
        placeItems: "center",
        borderRadius: 12,
        border: "1px solid var(--line)",
        background: "var(--field)",
        color: "var(--text)",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Icon d={icon} size={17} />
    </button>
  );
}

/**
 * One thing the driver sends first: a row with a checkbox (asked or not) and,
 * for a photo, a switch for whether it may come from files. Both drawn in the
 * app's style (no native checkbox).
 */
export function AskRow({
  label,
  checked,
  first,
  disabled,
  badge,
  onChange,
  files,
}: {
  label: string;
  checked: boolean;
  first: boolean;
  disabled?: boolean;
  badge: { text: string; tone: string } | null;
  onChange: (checked: boolean) => void;
  files: { text: string; label: string; on: boolean; onChange: (on: boolean) => void } | null;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "4px 12px",
        padding: "0 12px 0 0",
        borderTop: first ? 0 : "1px solid var(--line)",
        background: checked ? "var(--tint)" : "var(--field)",
        transition: "background .15s",
      }}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="chk ask-tile"
        style={{
          flex: "1 1 220px",
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          gap: 10,
          minHeight: 44,
          padding: "8px 0 8px 12px",
          border: 0,
          background: "transparent",
          color: "var(--text)",
          font: `500 13.5px ${F.body}`,
          textAlign: "left",
          cursor: disabled ? "default" : "pointer",
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <span
          aria-hidden="true"
          className="chk-box"
          data-on={checked || undefined}
          style={{
            width: 20,
            height: 20,
            flex: "none",
            borderRadius: 6,
            display: "grid",
            placeItems: "center",
            border: `1.5px solid ${checked ? "var(--green)" : "var(--line-strong)"}`,
            background: checked ? "var(--green)" : "var(--menu)",
            color: "#fff",
          }}
        >
          {checked && <Icon d={ICONS.check} size={13} strokeWidth={3} />}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
        {badge && <span style={{ fontSize: 11, fontWeight: 700, color: badge.tone, flex: "none" }}>{badge.text}</span>}
      </button>
      {files && (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, marginLeft: "auto", padding: "6px 0" }}>
          <span aria-hidden="true" style={{ fontSize: 12, fontWeight: 600, color: files.on ? "var(--text)" : "var(--muted)" }}>
            {files.text}
          </span>
          <Switch label={files.label} checked={files.on} disabled={disabled} onChange={files.onChange} />
        </span>
      )}
    </div>
  );
}

/** An on/off switch drawn in the app's style. */
function Switch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        position: "relative",
        width: 36,
        height: 22,
        flex: "none",
        padding: 0,
        borderRadius: 99,
        border: 0,
        background: checked ? "var(--green)" : "var(--line-strong)",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.6 : 1,
        transition: "background .15s",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          top: 3,
          left: checked ? 17 : 3,
          width: 16,
          height: 16,
          borderRadius: "50%",
          background: "#fff",
          boxShadow: "0 1px 3px rgba(0,0,0,.25)",
          transition: "left .15s",
        }}
      />
    </button>
  );
}

const btnBase: CSSProperties = { height: 42, padding: "0 18px", borderRadius: 12, font: `600 14px ${F.body}`, cursor: "pointer" };
export const btnSecondary: CSSProperties = { ...btnBase, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)" };
export const btnPrimary: CSSProperties = { ...btnBase, border: 0, background: "var(--btn)", color: "#fff" };
export const dangerLink: CSSProperties = {
  padding: 0,
  minHeight: 32,
  border: 0,
  background: "transparent",
  color: "var(--crit)",
  font: `600 14px ${F.body}`,
  cursor: "pointer",
};
const linkBtn: CSSProperties = {
  alignSelf: "flex-start",
  padding: 0,
  border: 0,
  background: "none",
  color: "var(--green)",
  font: `600 12.5px ${F.body}`,
  cursor: "pointer",
  textDecoration: "underline",
  textUnderlineOffset: 2,
};
const closeBtn: CSSProperties = {
  width: 36,
  height: 36,
  flex: "none",
  display: "grid",
  placeItems: "center",
  borderRadius: 10,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  cursor: "pointer",
};
