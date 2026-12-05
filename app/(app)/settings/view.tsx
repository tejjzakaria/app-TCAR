"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition, type CSSProperties } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { CountUp } from "@/components/CountUp";
import { Topbar } from "@/components/Topbar";
import { EmptyRow } from "@/components/EmptyState";
import { Select } from "@/components/Select";
import { F } from "@/lib/fonts";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { matches } from "@/lib/search";
import { useRowKit } from "@/components/table/useRowKit";
import type { FieldValue } from "@/lib/tables/types";
import { accessSummary, TEMPLATES, type Access, type Permissions } from "@/lib/access";
import { addMember, saveCompany, setMemberAccess, setNotification, type Result } from "./actions";
import { AccessDialog, type NewPerson } from "./AccessDialog";
import { NOTIFS, type NotifKey, type PaymentTerm } from "./config";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type SectionId = "team" | "company" | "notif";

export type Member = {
  id: string;
  ini: string;
  name: string;
  email: string;
  /** Everything, including managing the team. */
  fullAccess: boolean;
  /** Level per area when not full access. */
  access: Access;
  /** The signed-in person. */
  me: boolean;
  last: string;
  mfa: boolean;
  /** Can sign in to the portal. */
  active: boolean;
  /** Stored values of the editable fields (registry "team_members"). */
  raw: Record<string, FieldValue>;
};
export type Company = {
  name: string;
  kvk: string;
  address: string;
  email: string;
  phone: string;
  vat: string;
  paymentTermDays: PaymentTerm;
};
export type SettingsData = {
  members: Member[];
  company: Company;
  /** The signed-in user's notification choices (defaults filled in). */
  notifs: Record<NotifKey, boolean>;
  /** Full access: may change what others can do. */
  canManageTeam: boolean;
  canEditCompany: boolean;
};

const SECTIONS: { id: SectionId; label: string; d: string }[] = [
  { id: "team", label: "Team and access", d: ICONS.drivers },
  { id: "company", label: "Company details", d: ICONS.partners },
  { id: "notif", label: "Notifications", d: ICONS.bell },
];

/** Avatar colours, in team order. */
const AVATARS: { av: string; avFg: string }[] = [
  { av: "var(--brand)", avFg: "#FFFFFF" },
  { av: "#B7E2C2", avFg: "var(--brand)" },
  { av: "#D6EDDC", avFg: "var(--brand)" },
  { av: "#9FD8AE", avFg: "var(--brand)" },
  { av: "#CBE8D3", avFg: "var(--brand)" },
];

const MFA = {
  yes: { label: "Two-step on", icon: "✓", bg: "var(--ok-bg)", fg: "var(--ok)" },
  no: {
    label: "Two-step off",
    icon: "!",
    bg: "var(--warn-bg)",
    fg: "var(--warn)",
  },
};

const CUBE = (
  <svg viewBox="0 0 28 28" aria-hidden="true" style={{ width: 28, height: 28, flex: "none" }}>
    <path d="M14 2L26 9L14 16L2 9Z" fill="#37B34A" />
    <path d="M2 9L14 16V27L2 20Z" fill="#006838" />
    <path d="M26 9L14 16V27L26 20Z" fill="#009345" />
  </svg>
);

const fieldLabel: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 6,
  fontSize: 13,
  fontWeight: 600,
};
const th: CSSProperties = { fontWeight: 500, padding: "10px 8px" };
const msg = (tone: "ok" | "err"): CSSProperties => ({
  fontSize: 13,
  fontWeight: 600,
  color: tone === "ok" ? "var(--ok)" : "var(--crit)",
});

/** Runs a server action; a thrown error (e.g. offline) counts as a failure. */
async function call(action: () => Promise<Result>): Promise<Result> {
  try {
    return await action();
  } catch {
    return { ok: false, error: "Could not reach the server. Try again." };
  }
}

// ── View ──────────────────────────────────────────────────────────────────

export function SettingsView({
  members: initialMembers,
  company,
  notifs,
  canManageTeam,
  canEditCompany,
  initialSection = "team",
}: SettingsData & { initialSection?: SectionId }) {
  const [sec, setSec] = useState<SectionId>(initialSection);
  const [members, setMembers] = useState<Member[]>(initialMembers);
  // Take the server's list when it changes (after an edit or delete from the row menu).
  const [lastMembers, setLastMembers] = useState(initialMembers);
  if (lastMembers !== initialMembers) {
    setLastMembers(initialMembers);
    setMembers(initialMembers);
  }
  const [accessFor, setAccessFor] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  // Full access only (registry); the server refuses changing yourself or the last active member with full access.
  const kit = useRowKit<Member>({
    table: "team_members",
    id: (m) => m.id,
    name: (m) => m.name,
    values: (m) => m.raw,
    dialogFields: ["full_name", "active"],
    editLabel: "Edit name and status",
    canEdit: (m) => !m.me,
    canDelete: (m) => !m.me,
    actions: (m) => [{ label: canManageTeam && !m.me ? "Edit access" : "View access", icon: ICONS.lock, onSelect: () => setAccessFor(m) }],
  });
  const [memberQ, setMemberQ] = useState("");
  const [accessFilter, setAccessFilter] = useState<"all" | "full" | "custom">("all");
  const [mfaFilter, setMfaFilter] = useState<"all" | "on" | "off">("all");
  const shownMembers = kit
    .visible(members)
    .filter(
      (m) =>
        (accessFilter === "all" || (accessFilter === "full") === m.fullAccess) &&
        (mfaFilter === "all" || (mfaFilter === "on") === m.mfa) &&
        matches(memberQ, m.name, m.email, accessSummary(m)),
    );
  const {
    rows: pageMembers,
    offset: memberOffset,
    bar: memberBar,
  } = usePagination(shownMembers, {
    storageKey: "team",
    resetKey: `${accessFilter}|${mfaFilter}|${memberQ}`,
  });
  const [savedCompany, setSavedCompany] = useState<Company>(company);
  const [form, setForm] = useState<Company>(company);
  const [companyMsg, setCompanyMsg] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);
  const [on, setOn] = useState<Record<NotifKey, boolean>>(notifs);
  const [notifMsg, setNotifMsg] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [, startTransition] = useTransition();

  const TILES = [
    { value: String(members.length), label: "Team members" },
    { value: String(members.filter((m) => m.fullAccess && m.active).length), label: "With full access" },
    {
      value: `${members.filter((m) => m.mfa).length} of ${members.length}`,
      label: "Use two-step sign-in",
    },
  ];

  const addPerson = async (next: Permissions, person: NewPerson): Promise<string | null> => {
    const res = await call(() => addMember({ ...person, ...next }));
    return res.ok ? null : res.error;
  };

  const saveAccess = async (m: Member, next: Permissions): Promise<string | null> => {
    const res = await call(() => setMemberAccess(m.id, next));
    if (!res.ok) return res.error;
    setMembers((list) => list.map((x) => (x.id === m.id ? { ...x, ...next } : x)));
    return null;
  };

  const field = (k: keyof Omit<Company, "paymentTermDays">) => ({
    value: form[k],
    disabled: !canEditCompany,
    onChange: (e: { target: { value: string } }) => {
      setCompanyMsg(null);
      setForm((f) => ({ ...f, [k]: e.target.value }));
    },
  });

  const submitCompany = () => {
    const values = form;
    setCompanyMsg(null);
    startSaving(async () => {
      const res = await call(() => saveCompany(values));
      if (res.ok) {
        setSavedCompany(values);
        setCompanyMsg({ tone: "ok", text: "Changes saved" });
      } else {
        setCompanyMsg({ tone: "err", text: res.error });
      }
    });
  };

  const toggle = (key: NotifKey) => {
    const next = !on[key];
    setNotifMsg(null);
    setOn((o) => ({ ...o, [key]: next }));
    startTransition(async () => {
      const res = await call(() => setNotification(key, next));
      if (!res.ok) {
        setOn((o) => ({ ...o, [key]: !next }));
        setNotifMsg(res.error);
      }
    });
  };

  return (
    <>
      <Topbar eyebrow="ACCOUNT" heading="Settings" />

      <div
        className="tiles"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {TILES.map((t) => (
          <div
            key={t.label}
            className="glass lift"
            style={{
              borderRadius: 22,
              padding: "14px 18px",
              display: "flex",
              alignItems: "center",
              gap: 14,
            }}
          >
            {CUBE}
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  font: `700 24px ${F.display}`,
                  letterSpacing: "-.03em",
                  color: "var(--text)",
                }}
              >
                <CountUp value={t.value} />
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="wrap" style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <nav
          className="subnav glass"
          aria-label="Settings sections"
          style={{
            width: 240,
            flex: "none",
            borderRadius: 24,
            padding: 10,
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          {SECTIONS.map((s) => {
            const cur = sec === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSec(s.id)}
                aria-current={cur ? "page" : undefined}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  height: 44,
                  padding: "0 12px",
                  border: 0,
                  borderRadius: 12,
                  cursor: "pointer",
                  textAlign: "left",
                  font: `${cur ? 600 : 500} 14px ${F.body}`,
                  background: cur ? "var(--tint)" : "transparent",
                  color: cur ? "var(--green)" : "var(--text2)",
                }}
              >
                <Icon d={s.d} />
                {s.label}
              </button>
            );
          })}
        </nav>

        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {sec === "team" && (
            <>
              <section className="glass" style={{ borderRadius: 24, overflow: "hidden" }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    padding: "16px 20px",
                  }}
                >
                  <div>
                    <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Team members</h2>
                    <div
                      style={{
                        fontSize: 13,
                        color: "var(--muted)",
                        marginTop: 2,
                      }}
                    >
                      People at Team Cargo who can sign in, and what each of them may see and do
                    </div>
                  </div>
                  {canManageTeam && (
                    <button
                      type="button"
                      className="btn1"
                      onClick={() => setAdding(true)}
                      style={{
                        height: 40,
                        padding: "0 16px",
                        borderRadius: 12,
                        border: 0,
                        background: "var(--btn)",
                        color: "#FFFFFF",
                        font: `600 14px ${F.body}`,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                        cursor: "pointer",
                        flex: "none",
                      }}
                    >
                      <Icon d={ICONS.plus} size={16} strokeWidth={2.2} />
                      Add member
                    </button>
                  )}
                </div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", padding: "0 20px 14px" }}>
                  <SearchBox
                    label="Search team members"
                    placeholder="Name or email…"
                    height={40}
                    width={220}
                    value={memberQ}
                    onChange={setMemberQ}
                  />
                  <Select
                    variant="pill"
                    label="Access"
                    height={40}
                    value={accessFilter}
                    onChange={(v) => setAccessFilter(v as typeof accessFilter)}
                    options={[
                      { value: "all", label: "All" },
                      { value: "full", label: "Full access" },
                      { value: "custom", label: "Custom access" },
                    ]}
                    style={{ background: "transparent" }}
                  />
                  <Select
                    variant="pill"
                    label="Two-step sign-in"
                    height={40}
                    value={mfaFilter}
                    onChange={(v) => setMfaFilter(v as typeof mfaFilter)}
                    options={[
                      { value: "all", label: "All" },
                      { value: "on", label: "Set up" },
                      { value: "off", label: "Not set up" },
                    ]}
                    style={{ background: "transparent" }}
                  />
                </div>
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: 14,
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        textAlign: "left",
                        fontSize: 12,
                        color: "var(--muted)",
                        background: "var(--head)",
                      }}
                    >
                      <th style={{ ...th, padding: "10px 20px" }}>Name</th>
                      <th style={th}>Access</th>
                      <th style={th}>Last active</th>
                      <th style={th}>Sign-in</th>
                      <th style={{ ...th, width: 46, padding: "10px 12px 10px 4px" }}>
                        <span className="sr-only-tc">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.length === 0 && (
                      <EmptyRow colSpan={5} compact icon={ICONS.drivers} title="No team members yet">
                        Colleagues who can sign in to the portal show up here.
                      </EmptyRow>
                    )}
                    {members.length > 0 && shownMembers.length === 0 && (
                      <EmptyRow
                        colSpan={5}
                        compact
                        icon={ICONS.drivers}
                        title={memberQ.trim() ? `No team members match "${memberQ.trim()}"` : "No team members with these filters"}
                      >
                        Try another name or email, or clear the filters.
                      </EmptyRow>
                    )}
                    {pageMembers.map((m, i) => {
                      const st = m.mfa ? MFA.yes : MFA.no;
                      const av = AVATARS[(memberOffset + i) % AVATARS.length];
                      return (
                        <tr key={m.id} style={{ borderTop: "1px solid var(--row-line)" }} {...kit.rowProps(m)}>
                          <td style={{ padding: "10px 20px" }}>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 10,
                              }}
                            >
                              <span
                                aria-hidden="true"
                                style={{
                                  width: 34,
                                  height: 34,
                                  borderRadius: "50%",
                                  flex: "none",
                                  display: "grid",
                                  placeItems: "center",
                                  background: av.av,
                                  color: av.avFg,
                                  font: `600 12px ${F.body}`,
                                }}
                              >
                                {m.ini}
                              </span>
                              <div style={{ minWidth: 0 }}>
                                {kit.cell(
                                  m,
                                  "full_name",
                                  <span style={{ display: "block", fontWeight: 600 }}>
                                    {m.name}
                                    {!m.active && (
                                      <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>
                                        · Inactive
                                      </span>
                                    )}
                                  </span>,
                                )}
                                <span
                                  style={{
                                    display: "block",
                                    fontSize: 12,
                                    color: "var(--muted)",
                                  }}
                                >
                                  {m.email}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: "10px 8px" }}>
                            <button
                              type="button"
                              className="acc-btn"
                              onClick={() => setAccessFor(m)}
                              onDoubleClick={(e) => e.stopPropagation()}
                              aria-label={`${canManageTeam && !m.me ? "Edit" : "View"} access for ${m.name}`}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 8,
                                height: 34,
                                padding: "0 12px",
                                borderRadius: 10,
                                border: "1px solid var(--line)",
                                background: m.fullAccess ? "var(--tint)" : "var(--field)",
                                color: m.fullAccess ? "var(--green)" : "var(--text)",
                                font: `600 13px ${F.body}`,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                              }}
                            >
                              <Icon d={ICONS.lock} size={14} />
                              {accessSummary(m)}
                              {m.me && <span style={{ fontWeight: 500, color: "var(--muted)" }}>· you</span>}
                            </button>
                          </td>
                          <td
                            style={{
                              padding: "10px 8px",
                              color: "var(--text2)",
                            }}
                          >
                            {m.last}
                          </td>
                          <td style={{ padding: "10px 8px" }}>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                fontSize: 12,
                                fontWeight: 600,
                                padding: "4px 10px",
                                borderRadius: 99,
                                background: st.bg,
                                color: st.fg,
                              }}
                            >
                              <span aria-hidden="true">{st.icon}</span>
                              {st.label}
                            </span>
                          </td>
                          <td style={{ textAlign: "right", padding: "10px 12px 10px 4px" }}>{kit.menu(m)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {shownMembers.length > 0 && <Pagination {...memberBar} noun="team members" />}
                {kit.dialogs}
                {accessFor && (
                  <AccessDialog
                    key={accessFor.id}
                    name={accessFor.name}
                    initial={{ fullAccess: accessFor.fullAccess, access: accessFor.access }}
                    readOnly={!canManageTeam || accessFor.me}
                    note={
                      accessFor.me
                        ? "You cannot change your own access. Ask someone else with full access."
                        : !canManageTeam
                          ? "Only people with full access can change what others may do."
                          : undefined
                    }
                    onSave={(next) => saveAccess(accessFor, next)}
                    onClose={() => setAccessFor(null)}
                  />
                )}
                {adding && (
                  <AccessDialog
                    create
                    name=""
                    initial={{ fullAccess: false, access: {} }}
                    onSave={addPerson}
                    onClose={() => setAdding(false)}
                  />
                )}
              </section>
              <div style={{ padding: "4px 4px 0" }}>
                <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Starting points</h2>
                <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
                  In Edit access, a starting point fills in the areas; change any of them after. Nobody is tied to one.
                </div>
              </div>
              <section
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: 12,
                }}
              >
                {TEMPLATES.map((r) => (
                  <div
                    key={r.name}
                    style={{
                      borderRadius: 18,
                      background: "var(--field)",
                      border: "1px solid var(--line)",
                      padding: "14px 16px",
                    }}
                  >
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{r.name}</div>
                    <div
                      style={{
                        fontSize: 13,
                        lineHeight: 1.45,
                        color: "var(--muted)",
                        marginTop: 4,
                      }}
                    >
                      {r.text}
                    </div>
                  </div>
                ))}
              </section>
            </>
          )}

          {sec === "company" && (
            <section
              className="glass"
              style={{
                borderRadius: 24,
                padding: 22,
                display: "flex",
                flexDirection: "column",
                gap: 18,
                maxWidth: 760,
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Company details</h2>
                <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
                  Shown on invoices and documents sent to drivers and partners
                </div>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: 14,
                }}
              >
                <label style={fieldLabel}>
                  Company name
                  <input className="fld" {...field("name")} />
                </label>
                <label style={fieldLabel}>
                  KVK number
                  <input className="fld" inputMode="numeric" {...field("kvk")} />
                </label>
                <label style={{ ...fieldLabel, gridColumn: "1 / -1" }}>
                  Address
                  <input className="fld" {...field("address")} />
                </label>
                <label style={fieldLabel}>
                  Email
                  <input className="fld" type="email" {...field("email")} />
                </label>
                <label style={fieldLabel}>
                  Phone and WhatsApp
                  <input className="fld" {...field("phone")} />
                </label>
                <label style={fieldLabel}>
                  VAT number
                  <input className="fld" placeholder="NL000000000B01" {...field("vat")} />
                </label>
                <div style={fieldLabel}>
                  <span>Default payment term</span>
                  <Select
                    ariaLabel="Default payment term"
                    disabled={!canEditCompany}
                    value={String(form.paymentTermDays)}
                    onChange={(v) => {
                      setCompanyMsg(null);
                      setForm((f) => ({
                        ...f,
                        paymentTermDays: Number(v) as PaymentTerm,
                      }));
                    }}
                    options={[
                      { value: "14", label: "14 days" },
                      { value: "30", label: "30 days" },
                    ]}
                  />
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                {companyMsg && (
                  <span role={companyMsg.tone === "err" ? "alert" : "status"} style={{ ...msg(companyMsg.tone), marginRight: "auto" }}>
                    {companyMsg.text}
                  </span>
                )}
                {canEditCompany ? (
                  <>
                    <button
                      type="button"
                      className="btn2"
                      onClick={() => {
                        setForm(savedCompany);
                        setCompanyMsg(null);
                      }}
                      style={{
                        height: 44,
                        padding: "0 18px",
                        borderRadius: 12,
                        border: "1px solid var(--line)",
                        background: "var(--field)",
                        font: `600 14px ${F.body}`,
                        color: "var(--text)",
                        cursor: "pointer",
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn1"
                      onClick={submitCompany}
                      disabled={saving}
                      style={{
                        height: 44,
                        padding: "0 18px",
                        borderRadius: 12,
                        border: 0,
                        background: "var(--btn)",
                        font: `600 14px ${F.body}`,
                        color: "#FFFFFF",
                        cursor: saving ? "progress" : "pointer",
                        opacity: saving ? 0.7 : 1,
                      }}
                    >
                      Save changes
                    </button>
                  </>
                ) : (
                  <span style={{ fontSize: 13, color: "var(--muted)", marginRight: "auto" }}>
                    Only people allowed to edit Company details can change these.
                  </span>
                )}
              </div>
            </section>
          )}

          {sec === "notif" && (
            <section className="glass" style={{ borderRadius: 24, padding: "8px 22px", maxWidth: 760 }}>
              {NOTIFS.map((n, i) => (
                <label
                  key={n.key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    padding: "16px 0",
                    borderBottom: `1px solid ${i === NOTIFS.length - 1 ? "transparent" : "var(--row-line)"}`,
                    cursor: "pointer",
                  }}
                >
                  <span style={{ flex: 1 }}>
                    <span
                      style={{
                        display: "block",
                        fontSize: 14,
                        fontWeight: 600,
                      }}
                    >
                      {n.title}
                    </span>
                    <span
                      style={{
                        display: "block",
                        fontSize: 13,
                        color: "var(--muted)",
                        marginTop: 2,
                      }}
                    >
                      {n.text}
                    </span>
                  </span>
                  <input className="sw" type="checkbox" role="switch" checked={on[n.key]} onChange={() => toggle(n.key)} />
                </label>
              ))}
              {notifMsg && (
                <div role="alert" style={{ ...msg("err"), padding: "0 0 14px" }}>
                  {notifMsg}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
