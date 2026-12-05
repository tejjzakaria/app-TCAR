"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, useState } from "react";
import { Checkbox, Segmented } from "@/components/Choice";
import { Icon, ICONS } from "@/components/Icon";
import { Select } from "@/components/Select";
import { AREAS, LEVEL_LABEL, TEMPLATES, accessSummary, type Access, type AreaGroup, type Level, type Permissions } from "@/lib/access";
import { F } from "@/lib/fonts";

const GROUPS: AreaGroup[] = ["People", "Operations", "Finance", "System"];
const PICK = "__pick__";
const CLEAR = "__clear__";

export type NewPerson = { name: string; email: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * What one team member may see and do: Full access, or a level per area.
 * "Start from" fills the grid from a template, to adjust from there.
 * With readOnly (your own access, or without full access) it only shows.
 * With create it adds someone: their name and email first, and once added,
 * what is left to do before they can sign in.
 */
export function AccessDialog({
  name,
  initial,
  readOnly,
  create,
  note,
  onSave,
  onClose,
}: {
  name: string;
  initial: Permissions;
  readOnly?: boolean;
  create?: boolean;
  /** Why it is read-only. */
  note?: string;
  /** Resolves to an error, or null when saved. `person` is the name and email typed in create mode. */
  onSave?: (next: Permissions, person: NewPerson) => Promise<string | null>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [fullAccess, setFullAccess] = useState(initial.fullAccess);
  const [access, setAccess] = useState<Access>(initial.access);
  const [template, setTemplate] = useState(PICK);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [person, setPerson] = useState<NewPerson>({ name: "", email: "" });
  const [added, setAdded] = useState<NewPerson | null>(null);
  const [copied, setCopied] = useState(false);
  const locked = readOnly || busy;
  const who = create ? person.name.trim() || "the new member" : name;

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const changed = create
    ? person.name.trim() !== "" && person.email.trim() !== ""
    : fullAccess !== initial.fullAccess || AREAS.some((a) => (access[a.key] ?? 0) !== (initial.access[a.key] ?? 0));

  const save = async () => {
    if (added) return onClose();
    if (!onSave || readOnly) return onClose();
    if (!changed) return onClose();
    const typed = { name: person.name.trim().replace(/\s+/g, " "), email: person.email.trim().toLowerCase() };
    if (create && !EMAIL.test(typed.email)) return setError("Enter a valid email address.");
    setBusy(true);
    setError(null);
    const err = await onSave({ fullAccess, access }, typed);
    setBusy(false);
    if (err) setError(err);
    else if (create) setAdded(typed);
    else onClose();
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
      const t = TEMPLATES.find((x) => x.name === v);
      if (t) setAccess({ ...t.access });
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
              {added ? `${added.name} is on the team` : create ? "Add a team member" : `Access for ${name}`}
            </h2>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
              {added ? "One more step before they can sign in" : accessSummary({ fullAccess, access })}
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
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
                  title: "Create their sign-in account in Supabase",
                  body: (
                    <>
                      Open Authentication → Users → Add user → Send invitation, and use{" "}
                      <strong style={{ color: "var(--text)" }}>{added.email}</strong>. They get an email to set their password. The portal
                      cannot create sign-in accounts itself.
                      <div style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          onClick={() => void copyEmail()}
                          style={{
                            height: 32,
                            padding: "0 12px",
                            borderRadius: 10,
                            border: "1px solid var(--line)",
                            background: "var(--field)",
                            color: "var(--text)",
                            font: `600 13px ${F.body}`,
                            cursor: "pointer",
                          }}
                        >
                          {copied ? "Email copied" : "Copy email"}
                        </button>
                      </div>
                    </>
                  ),
                },
                {
                  title: "They sign in and set up their authenticator app",
                  body: "The first time they sign in, the portal asks them to link an authenticator app for two-step sign-in.",
                },
                {
                  title: "Adjust their access whenever you like",
                  body: "Use Edit access on their row in the team list. Their access works from their next page load.",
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
                  Full name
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
                  Work email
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
                  <span style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)" }}>They sign in with this address.</span>
                </label>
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
                label={<span style={{ fontWeight: 600 }}>Full access</span>}
                hint="Everything in the portal, including the team, their access, company details and the activity log."
              />
            </div>

            <div
              style={{ display: "flex", flexDirection: "column", gap: 14, opacity: fullAccess ? 0.45 : 1 }}
              aria-disabled={fullAccess || undefined}
            >
              {!readOnly && (
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text2)" }}>Start from</span>
                  <Select
                    ariaLabel="Start from a template"
                    height={38}
                    width={240}
                    value={template}
                    disabled={locked || fullAccess}
                    onChange={startFrom}
                    options={[
                      { value: PICK, label: "Choose a starting point…" },
                      ...TEMPLATES.map((t) => ({ value: t.name, label: t.name })),
                      { value: CLEAR, label: "No access anywhere" },
                    ]}
                  />
                  <span style={{ fontSize: 12.5, color: "var(--muted)", flex: "1 1 200px" }}>
                    {TEMPLATES.find((t) => t.name === template)?.text ?? "Fills in the areas below; change any of them after."}
                  </span>
                </div>
              )}

              {GROUPS.map((g) => (
                <section key={g} aria-label={g}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: ".08em", color: "var(--faint)", margin: "4px 0 6px" }}>
                    {g.toUpperCase()}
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
                            <div style={{ fontSize: 14, fontWeight: 600 }}>{a.label}</div>
                            <div style={{ fontSize: 12.5, lineHeight: 1.4, color: "var(--muted)", marginTop: 2 }}>{a.hint}</div>
                          </div>
                          <div style={{ width: 456, maxWidth: "100%", flex: "none" }}>
                            <Segmented
                              label={`${a.label} for ${who}`}
                              height={36}
                              disabled={locked || fullAccess}
                              value={String(value)}
                              onChange={(v) => {
                                setTemplate(PICK);
                                setAccess((cur) => ({ ...cur, [a.key]: Number(v) as Level }));
                              }}
                              options={levels.map((l) => ({ value: String(l), label: LEVEL_LABEL[l] }))}
                            />
                          </div>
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
            {readOnly ? "Close" : added ? "Done" : "Cancel"}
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
              {create ? (busy ? "Adding…" : "Add member") : "Save access"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
