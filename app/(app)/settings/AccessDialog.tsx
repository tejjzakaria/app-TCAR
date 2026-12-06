"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, useState } from "react";
import { CheckChips, Checkbox, Segmented } from "@/components/Choice";
import { Icon, ICONS } from "@/components/Icon";
import { Select } from "@/components/Select";
import { AREAS, TEMPLATES, accessSummary, type Access, type AreaGroup, type Level, type Permissions } from "@/lib/access";
import { useT } from "@/lib/i18n/client";
import { F } from "@/lib/fonts";

const GROUPS: AreaGroup[] = ["People", "Operations", "Finance", "System"];
const PICK = "__pick__";
const CLEAR = "__clear__";

export type NewPerson = { name: string; email: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const smallBtn = {
  height: 32,
  padding: "0 12px",
  borderRadius: 10,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  font: `600 13px ${F.body}`,
  cursor: "pointer",
} as const;

/** `text` with its first `part` in bold. */
function withBold(text: string, part: string) {
  const at = text.indexOf(part);
  if (at === -1) return text;
  return (
    <>
      {text.slice(0, at)}
      <strong style={{ color: "var(--text)" }}>{part}</strong>
      {text.slice(at + part.length)}
    </>
  );
}

/**
 * What one team member may see and do: Full access, or a level per area.
 * "Start from" fills the grid from a template, to adjust from there.
 * With readOnly (your own access, or without full access) it only shows.
 * With create it adds someone: their name and email first, and once added,
 * what is left to do before they can sign in. With onInvite it can also email
 * them the Supabase sign-in invite. Under Planning it sets the depots they
 * may plan: every depot, or only some.
 */
export function AccessDialog({
  name,
  initial,
  readOnly,
  create,
  note,
  depots,
  onSave,
  onInvite,
  onClose,
}: {
  name: string;
  initial: Permissions;
  /** Every depot, for the depots they may plan. */
  depots: { id: string; label: string }[];
  readOnly?: boolean;
  create?: boolean;
  /** Why it is read-only. */
  note?: string;
  /** Resolves to an error, or null when saved. `person` is the name and email typed in create mode. */
  onSave?: (next: Permissions, person: NewPerson) => Promise<string | null>;
  /** Create mode: email the sign-in invite. Resolves to an error, or null when sent. */
  onInvite?: (email: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const ta = useT("access");
  const t = useT("settings").dialog;
  const ts = useT("settings");
  const tc = useT("common");
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [fullAccess, setFullAccess] = useState(initial.fullAccess);
  const [access, setAccess] = useState<Access>(initial.access);
  const [template, setTemplate] = useState(PICK);
  // Depots they may plan: null is every depot.
  const [planDepots, setPlanDepots] = useState<string[] | null>(initial.planningDepots ?? null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [person, setPerson] = useState<NewPerson>({ name: "", email: "" });
  const [added, setAdded] = useState<NewPerson | null>(null);
  const [copied, setCopied] = useState(false);
  const [sendInvite, setSendInvite] = useState(Boolean(onInvite));
  const [invite, setInvite] = useState<{ state: "idle" | "sending" | "sent" | "failed"; error?: string }>({ state: "idle" });
  const locked = readOnly || busy;
  const who = create ? person.name.trim() || t.newMember : name;

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const plans = !fullAccess && (access.planning ?? 0) > 0;
  /** What is stored: a depot list only for someone who plans with a limit. */
  const depotsToSave = plans ? planDepots : null;
  const sameDepots = (a: string[] | null, b: string[] | null) =>
    a === null || b === null ? a === b : a.length === b.length && a.every((d) => b.includes(d));
  const changed = create
    ? person.name.trim() !== "" && person.email.trim() !== ""
    : fullAccess !== initial.fullAccess ||
      AREAS.some((a) => (access[a.key] ?? 0) !== (initial.access[a.key] ?? 0)) ||
      !sameDepots(depotsToSave, initial.fullAccess ? null : (initial.planningDepots ?? null));

  const save = async () => {
    if (added) return onClose();
    if (!onSave || readOnly) return onClose();
    if (!changed) return onClose();
    const typed = { name: person.name.trim().replace(/\s+/g, " "), email: person.email.trim().toLowerCase() };
    if (create && !EMAIL.test(typed.email)) return setError(ts.errors.invalidEmail);
    if (depotsToSave && depotsToSave.length === 0) return setError(ts.errors.pickDepot);
    setBusy(true);
    setError(null);
    const err = await onSave({ fullAccess, access, planningDepots: depotsToSave }, typed);
    setBusy(false);
    if (err) setError(err);
    else if (create) {
      setAdded(typed);
      if (onInvite && sendInvite) void invitePerson(typed.email);
    } else onClose();
  };

  const invitePerson = async (email: string) => {
    if (!onInvite) return;
    setInvite({ state: "sending" });
    const err = await onInvite(email);
    setInvite(err ? { state: "failed", error: err } : { state: "sent" });
  };

  const copyEmail = async () => {
    if (!added) return;
    try {
      await navigator.clipboard.writeText(added.email);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const startFrom = (v: string) => {
    setTemplate(v);
    if (v === CLEAR) setAccess({});
    else {
      const tpl = TEMPLATES.find((x) => x.name === v);
      if (tpl) setAccess({ ...tpl.access });
    }
  };

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      style={{
        width: "min(780px, calc(100vw - 32px))",
        maxHeight: "calc(100vh - 48px)",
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
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        style={{ display: "flex", flexDirection: "column", maxHeight: "calc(100vh - 50px)" }}
      >
        <div
          style={{ display: "flex", alignItems: "center", gap: 12, padding: "18px 24px 14px", borderBottom: "1px solid var(--row-line)" }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id={titleId} style={{ margin: 0, font: `700 19px ${F.display}`, letterSpacing: "-.015em" }}>
              {added ? t.addedTitle(added.name) : create ? t.addTitle : t.accessTitle(name)}
            </h2>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
              {added ? (invite.state === "sent" ? t.sentSubtitle : t.oneMoreStep) : accessSummary({ fullAccess, access }, ta)}
            </div>
          </div>
          <button
            type="button"
            aria-label={tc.close}
            onClick={onClose}
            disabled={busy}
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              border: 0,
              background: "var(--chip)",
              color: "var(--text2)",
              cursor: "pointer",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Icon d={ICONS.close} size={16} />
          </button>
        </div>

        {added ? (
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              padding: "18px 24px 22px",
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 12 }}>
              {[
                {
                  title:
                    invite.state === "sending"
                      ? t.sendingTitle
                      : invite.state === "sent"
                        ? t.sentTitle(added.email)
                        : invite.state === "failed"
                          ? t.notSentTitle
                          : t.step1Title,
                  body:
                    invite.state === "sending" ? (
                      t.sendingBody
                    ) : invite.state === "sent" ? (
                      <>
                        {t.sentBody}
                        <div style={{ marginTop: 8 }}>
                          <button type="button" onClick={() => void invitePerson(added.email)} style={smallBtn}>
                            {t.sendAgain}
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        {invite.state === "failed" && (
                          <span role="alert" style={{ display: "block", color: "var(--crit)", fontWeight: 600, marginBottom: 4 }}>
                            {invite.error}
                          </span>
                        )}
                        {withBold(onInvite ? t.step1BodyInvite(added.email) : t.step1Body(added.email), added.email)}
                        <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
                          {onInvite && (
                            <button type="button" onClick={() => void invitePerson(added.email)} style={smallBtn}>
                              {invite.state === "failed" ? t.tryAgain : t.sendInvite}
                            </button>
                          )}
                          <button type="button" onClick={() => void copyEmail()} style={smallBtn}>
                            {copied ? t.emailCopied : t.copyEmail}
                          </button>
                        </div>
                      </>
                    ),
                },
                {
                  title: t.step2Title,
                  body: t.step2Body,
                },
                {
                  title: t.step3Title,
                  body: t.step3Body,
                },
              ].map((step, i) => (
                <li key={step.title} style={{ display: "flex", gap: 12 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 9,
                      flex: "none",
                      display: "grid",
                      placeItems: "center",
                      background: i === 0 ? "var(--btn)" : "var(--chip)",
                      color: i === 0 ? "#FFFFFF" : "var(--text2)",
                      font: `700 13px ${F.body}`,
                    }}
                  >
                    {i + 1}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{step.title}</div>
                    <div style={{ fontSize: 13, lineHeight: 1.5, color: "var(--muted)", marginTop: 2 }}>{step.body}</div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              padding: "16px 24px 20px",
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            {create && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 600 }}>
                  {t.fullName}
                  <input
                    className="fld"
                    autoFocus
                    autoComplete="off"
                    maxLength={80}
                    disabled={busy}
                    value={person.name}
                    onChange={(e) => {
                      setError(null);
                      setPerson((p) => ({ ...p, name: e.target.value }));
                    }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 600 }}>
                  {t.workEmail}
                  <input
                    className="fld"
                    type="email"
                    autoComplete="off"
                    maxLength={200}
                    disabled={busy}
                    value={person.email}
                    onChange={(e) => {
                      setError(null);
                      setPerson((p) => ({ ...p, email: e.target.value }));
                    }}
                  />
                  <span style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)" }}>{t.emailHint}</span>
                </label>
                {onInvite && (
                  <div style={{ gridColumn: "1 / -1" }}>
                    <Checkbox
                      checked={sendInvite}
                      onChange={setSendInvite}
                      disabled={busy}
                      label={<span style={{ fontWeight: 600 }}>{t.inviteNow}</span>}
                      hint={t.inviteNowHint}
                    />
                  </div>
                )}
              </div>
            )}
            {note && (
              <div
                role="note"
                style={{
                  display: "flex",
                  gap: 10,
                  alignItems: "center",
                  padding: "10px 14px",
                  borderRadius: 14,
                  background: "var(--chip)",
                  color: "var(--text2)",
                  fontSize: 13,
                }}
              >
                <Icon d={ICONS.lock} size={15} />
                {note}
              </div>
            )}

            <div style={{ padding: "12px 14px", borderRadius: 16, border: "1px solid var(--line)", background: "var(--field)" }}>
              <Checkbox
                checked={fullAccess}
                onChange={setFullAccess}
                disabled={locked}
                label={<span style={{ fontWeight: 600 }}>{ta.fullAccess}</span>}
                hint={t.fullAccessHint}
              />
            </div>

            <div
              style={{ display: "flex", flexDirection: "column", gap: 14, opacity: fullAccess ? 0.45 : 1 }}
              aria-disabled={fullAccess || undefined}
            >
              {!readOnly && (
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text2)" }}>{t.startFrom}</span>
                  <Select
                    ariaLabel={t.startFromLabel}
                    height={38}
                    width={240}
                    value={template}
                    disabled={locked || fullAccess}
                    onChange={startFrom}
                    options={[
                      { value: PICK, label: t.pick },
                      ...TEMPLATES.map((tpl) => ({ value: tpl.name, label: ta.templates[tpl.name].name })),
                      { value: CLEAR, label: t.clear },
                    ]}
                  />
                  <span style={{ fontSize: 12.5, color: "var(--muted)", flex: "1 1 200px" }}>
                    {(TEMPLATES.some((tpl) => tpl.name === template)
                      ? ta.templates[template as (typeof TEMPLATES)[number]["name"]].text
                      : null) ?? t.pickHint}
                  </span>
                </div>
              )}

              {GROUPS.map((g) => (
                <section key={g} aria-label={ta.groups[g]}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: ".08em", color: "var(--faint)", margin: "4px 0 6px" }}>
                    {ta.groups[g].toUpperCase()}
                  </div>
                  <div style={{ border: "1px solid var(--line)", borderRadius: 16, overflow: "hidden" }}>
                    {AREAS.filter((a) => a.group === g).map((a, i) => {
                      const levels = [0, ...a.levels] as Level[];
                      const value = fullAccess ? a.levels[a.levels.length - 1] : (access[a.key] ?? 0);
                      return (
                        <div
                          key={a.key}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 16,
                            padding: "10px 14px",
                            borderTop: i ? "1px solid var(--row-line)" : 0,
                            flexWrap: "wrap",
                          }}
                        >
                          <div style={{ flex: "1 1 160px", minWidth: 0 }}>
                            <div style={{ fontSize: 14, fontWeight: 600 }}>{ta.areas[a.key].label}</div>
                            <div style={{ fontSize: 12.5, lineHeight: 1.4, color: "var(--muted)", marginTop: 2 }}>
                              {ta.areas[a.key].hint}
                            </div>
                          </div>
                          <div style={{ width: 456, maxWidth: "100%", flex: "none" }}>
                            <Segmented
                              label={t.areaFor(ta.areas[a.key].label, who)}
                              height={36}
                              disabled={locked || fullAccess}
                              value={String(value)}
                              onChange={(v) => {
                                setTemplate(PICK);
                                setAccess((cur) => ({ ...cur, [a.key]: Number(v) as Level }));
                              }}
                              options={levels.map((l) => ({ value: String(l), label: ta.levels[l] }))}
                            />
                          </div>
                          {a.key === "planning" && plans && depots.length > 1 && (
                            <div
                              style={{
                                flex: "1 1 100%",
                                display: "flex",
                                flexDirection: "column",
                                gap: 10,
                                padding: "12px 14px",
                                borderRadius: 14,
                                background: "var(--chip)",
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                                <div style={{ flex: "1 1 160px", minWidth: 0 }}>
                                  <div style={{ fontSize: 13, fontWeight: 600 }}>{t.depotsTitle}</div>
                                  <div style={{ fontSize: 12.5, lineHeight: 1.4, color: "var(--muted)", marginTop: 2 }}>{t.depotsHint}</div>
                                </div>
                                <div style={{ width: 300, maxWidth: "100%", flex: "none" }}>
                                  <Segmented
                                    label={t.depotsFor(who)}
                                    height={34}
                                    disabled={locked}
                                    value={planDepots ? "some" : "all"}
                                    onChange={(v) => {
                                      setError(null);
                                      setPlanDepots(v === "all" ? null : (initial.planningDepots ?? []));
                                    }}
                                    options={[
                                      { value: "all", label: t.depotsAll },
                                      { value: "some", label: t.depotsSome },
                                    ]}
                                  />
                                </div>
                              </div>
                              {planDepots && (
                                <CheckChips
                                  label={t.depotsFor(who)}
                                  disabled={locked}
                                  value={planDepots}
                                  onChange={(v) => {
                                    setError(null);
                                    setPlanDepots(v);
                                  }}
                                  options={depots.map((d) => ({ value: d.id, label: d.label }))}
                                />
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 24px 18px", borderTop: "1px solid var(--row-line)" }}>
          {error && (
            <span role="alert" style={{ fontSize: 13, fontWeight: 600, color: "var(--crit)", marginRight: "auto" }}>
              {error}
            </span>
          )}
          <span style={{ flex: error ? "none" : 1 }} />
          <button
            type="button"
            className="btn2"
            onClick={onClose}
            disabled={busy}
            style={{
              height: 42,
              padding: "0 18px",
              borderRadius: 12,
              border: "1px solid var(--line)",
              background: "var(--field)",
              font: `600 14px ${F.body}`,
              color: "var(--text)",
              cursor: "pointer",
            }}
          >
            {readOnly ? tc.close : added ? tc.done : tc.cancel}
          </button>
          {!readOnly && !added && (
            <button
              type="submit"
              className="btn1"
              disabled={busy || !changed}
              style={{
                height: 42,
                padding: "0 18px",
                borderRadius: 12,
                border: 0,
                background: "var(--btn)",
                font: `600 14px ${F.body}`,
                color: "#FFFFFF",
                cursor: busy ? "progress" : changed ? "pointer" : "default",
                opacity: busy || !changed ? 0.6 : 1,
              }}
            >
              {create ? (busy ? t.adding : onInvite && sendInvite ? t.addAndInvite : t.add) : t.save}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
