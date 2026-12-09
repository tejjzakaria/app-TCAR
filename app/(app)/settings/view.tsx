"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition, type CSSProperties } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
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
import { useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { addMember, inviteMember, resetMemberMfa, saveCompany, setMemberAccess, setNotification, type Result } from "./actions";
import { AccessDialog, type NewPerson } from "./AccessDialog";
import { NOTIFS, type NotifKey, type PaymentTerm } from "./config";
import { FineFeeSection } from "./fine-fee-section";
import { VanCheckSection } from "./van-check-section";
import type { VanCheckRules } from "@/lib/van-check-rule";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type SectionId = "team" | "company" | "vancheck" | "fines" | "notif";

export type Member = {
  id: string;
  ini: string;
  name: string;
  email: string;
  /** Everything, including managing the team. */
  fullAccess: boolean;
  /** Level per area when not full access. */
  access: Access;
  /** Planning only for these depots; null for every depot. */
  planningDepots: string[] | null;
  /** The signed-in person. */
  me: boolean;
  last: string;
  mfa: boolean;
  /** Asked on the two-step sign-in page for their authenticator to be reset. */
  resetAsked: boolean;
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
  /** Driver app: WhatsApp number (empty: the phone) and the office's deadlines. */
  whatsapp: string;
  /** ISO weekday "1"–"7" (1 = Monday). */
  hoursDay: string;
  /** "HH:MM" */
  hoursTime: string;
  sickBefore: string;
  swapHours: string;
  reviewDays: string;
};
export type SettingsData = {
  members: Member[];
  company: Company;
  /** The signed-in user's notification choices (defaults filled in). */
  notifs: Record<NotifKey, boolean>;
  /** Every depot, for the depots someone may plan. */
  depots: { id: string; label: string }[];
  /** When the driver app asks for the van photos; null before migration 20261209120000. */
  vanCheckRules: VanCheckRules | null;
  /** The administration fee on a new traffic fine; null before migration 20261209140000. */
  fineAdminFee: number | null;
  /** Full access: may change what others can do. */
  canManageTeam: boolean;
  canEditCompany: boolean;
};

const SECTIONS: { id: SectionId; d: string }[] = [
  { id: "team", d: ICONS.drivers },
  { id: "company", d: ICONS.partners },
  { id: "vancheck", d: ICONS.qr },
  { id: "fines", d: ICONS.deductions },
  { id: "notif", d: ICONS.bell },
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
  yes: { icon: "✓", bg: "var(--ok-bg)", fg: "var(--ok)" },
  no: {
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

/** Runs a server action; a thrown error (e.g. offline) counts as a failure, with `offline` as the message. */
async function call(action: () => Promise<Result>, offline: string): Promise<Result> {
  try {
    return await action();
  } catch {
    return { ok: false, error: offline };
  }
}

// ── View ──────────────────────────────────────────────────────────────────

export function SettingsView({
  members: initialMembers,
  company,
  notifs,
  depots,
  vanCheckRules,
  fineAdminFee,
  canManageTeam,
  canEditCompany,
  initialSection = "team",
}: SettingsData & { initialSection?: SectionId }) {
  const ta = useT("access");
  const t = useT("settings");
  const tc = useT("common");
  const tp = useT("pages").app.settings;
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
  const [resetFor, setResetFor] = useState<Member | null>(null);
  const [resetting, setResetting] = useState(false);
  // Full access only (registry); the server refuses changing yourself or the last active member with full access.
  const kit = useRowKit<Member>({
    table: "team_members",
    id: (m) => m.id,
    name: (m) => m.name,
    values: (m) => m.raw,
    dialogFields: ["full_name", "active"],
    editLabel: t.team.editNameStatus,
    canEdit: (m) => !m.me,
    canDelete: (m) => !m.me,
    actions: (m) => [
      { label: canManageTeam && !m.me ? t.team.editAccess : t.team.viewAccess, icon: ICONS.lock, onSelect: () => setAccessFor(m) },
      // Only with an authenticator (or a request): someone without one sets it up at sign-in anyway.
      ...(canManageTeam && !m.me && (m.mfa || m.resetAsked)
        ? [{ label: t.team.resetMfa, icon: ICONS.qr, onSelect: () => setResetFor(m) }]
        : []),
    ],
    bulk: {
      csv: [
        { label: t.team.columns.name, value: (m) => m.name },
        { label: t.team.csvEmail, value: (m) => m.email },
        { label: t.team.columns.access, value: (m) => accessSummary(m, ta) },
        { label: t.team.columns.signIn, value: (m) => (m.mfa ? t.team.mfaOn : t.team.mfaOff) },
        { label: t.team.csvActive, value: (m) => m.raw.active ?? null },
      ],
    },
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
        matches(memberQ, m.name, m.email, accessSummary(m, ta)),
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
    { value: String(members.length), label: t.tiles.members },
    { value: String(members.filter((m) => m.fullAccess && m.active).length), label: t.tiles.fullAccess },
    {
      value: t.tiles.mfaCount(members.filter((m) => m.mfa).length, members.length),
      label: t.tiles.mfa,
    },
  ];

  const addPerson = async (next: Permissions, person: NewPerson): Promise<string | null> => {
    const res = await call(() => addMember({ ...person, ...next }), t.unreachable);
    return res.ok ? null : res.error;
  };

  const invitePerson = async (email: string): Promise<string | null> => {
    const res = await call(() => inviteMember(email), t.unreachable);
    return res.ok ? null : res.error;
  };

  const resetMfa = async () => {
    if (!resetFor) return;
    setResetting(true);
    const res = await call(() => resetMemberMfa(resetFor.id), t.unreachable);
    setResetting(false);
    if (!res.ok) return toast({ text: res.error, tone: "crit" });
    setMembers((list) => list.map((x) => (x.id === resetFor.id ? { ...x, mfa: false, resetAsked: false } : x)));
    toast({ text: t.team.resetDone(resetFor.name) });
    setResetFor(null);
  };

  const saveAccess = async (m: Member, next: Permissions): Promise<string | null> => {
    const res = await call(() => setMemberAccess(m.id, next), t.unreachable);
    if (!res.ok) return res.error;
    setMembers((list) => list.map((x) => (x.id === m.id ? { ...x, ...next, planningDepots: next.planningDepots ?? null } : x)));
    return null;
  };

  const field = (k: Exclude<keyof Company, "paymentTermDays">) => ({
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
      const res = await call(() => saveCompany(values), t.unreachable);
      if (res.ok) {
        setSavedCompany(values);
        setCompanyMsg({ tone: "ok", text: t.company.saved });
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
      const res = await call(() => setNotification(key, next), t.unreachable);
      if (!res.ok) {
        setOn((o) => ({ ...o, [key]: !next }));
        setNotifMsg(res.error);
      }
    });
  };

  return (
    <>
      <Topbar eyebrow={tp.eyebrow} heading={tp.heading} />

      <div
        className="tiles"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {TILES.map((tile) => (
          <div
            key={tile.label}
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
                <CountUp value={tile.value} />
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{tile.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="wrap" style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <nav
          className="subnav glass"
          aria-label={t.sectionsLabel}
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
                {t.sections[s.id]}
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
                    <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t.team.title}</h2>
                    <div
                      style={{
                        fontSize: 13,
                        color: "var(--muted)",
                        marginTop: 2,
                      }}
                    >
                      {t.team.text}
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
                      {t.team.add}
                    </button>
                  )}
                </div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", padding: "0 20px 14px" }}>
                  <SearchBox
                    label={t.team.search}
                    placeholder={t.team.searchPlaceholder}
                    height={40}
                    width={220}
                    value={memberQ}
                    onChange={setMemberQ}
                  />
                  <Select
                    variant="pill"
                    label={t.team.access}
                    height={40}
                    value={accessFilter}
                    onChange={(v) => setAccessFilter(v as typeof accessFilter)}
                    options={[
                      { value: "all", label: t.team.all },
                      { value: "full", label: ta.fullAccess },
                      { value: "custom", label: ta.customAccess },
                    ]}
                    style={{ background: "transparent" }}
                  />
                  <Select
                    variant="pill"
                    label={t.team.mfa}
                    height={40}
                    value={mfaFilter}
                    onChange={(v) => setMfaFilter(v as typeof mfaFilter)}
                    options={[
                      { value: "all", label: t.team.all },
                      { value: "on", label: t.team.mfaOn },
                      { value: "off", label: t.team.mfaOff },
                    ]}
                    style={{ background: "transparent" }}
                  />
                </div>
                {kit.bulk.bar(shownMembers)}
                <table
                  className="mt"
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
                      {kit.bulk.headCell(pageMembers)}
                      <th style={{ ...th, padding: kit.bulk.on ? "10px 8px" : "10px 20px" }}>{t.team.columns.name}</th>
                      <th style={th}>{t.team.columns.access}</th>
                      <th style={th}>{t.team.columns.lastActive}</th>
                      <th style={th}>{t.team.columns.signIn}</th>
                      <th style={{ ...th, width: 46, padding: "10px 12px 10px 4px" }}>
                        <span className="sr-only-tc">{t.team.columns.actions}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.length === 0 && (
                      <EmptyRow colSpan={5 + kit.bulk.cols} compact icon={ICONS.drivers} title={t.team.emptyTitle}>
                        {t.team.emptyText}
                      </EmptyRow>
                    )}
                    {members.length > 0 && shownMembers.length === 0 && (
                      <EmptyRow
                        colSpan={5 + kit.bulk.cols}
                        compact
                        icon={ICONS.drivers}
                        title={memberQ.trim() ? t.team.noMatch(memberQ.trim()) : t.team.noFilterMatch}
                      >
                        {t.team.noMatchText}
                      </EmptyRow>
                    )}
                    {pageMembers.map((m, i) => {
                      const st = m.mfa ? MFA.yes : MFA.no;
                      const av = AVATARS[(memberOffset + i) % AVATARS.length];
                      return (
                        <tr key={m.id} style={{ borderTop: "1px solid var(--row-line)" }} {...kit.rowProps(m)}>
                          {kit.bulk.cell(m)}
                          <td className="mt-main" style={{ padding: kit.bulk.on ? "10px 8px" : "10px 20px" }}>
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
                                        {t.team.inactive}
                                      </span>
                                    )}
                                  </span>,
                                )}
                                <span
                                  style={{
                                    display: "block",
                                    fontSize: 12,
                                    fontWeight: 400,
                                    color: "var(--muted)",
                                  }}
                                >
                                  {m.email}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td data-label={t.team.columns.access} style={{ padding: "10px 8px" }}>
                            <button
                              type="button"
                              className="acc-btn"
                              onClick={() => setAccessFor(m)}
                              onDoubleClick={(e) => e.stopPropagation()}
                              aria-label={canManageTeam && !m.me ? t.team.editAccessFor(m.name) : t.team.viewAccessFor(m.name)}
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
                              {accessSummary(m, ta)}
                              {m.me && <span style={{ fontWeight: 500, color: "var(--muted)" }}>{t.team.you}</span>}
                            </button>
                          </td>
                          <td
                            data-label={t.team.columns.lastActive}
                            style={{
                              padding: "10px 8px",
                              color: "var(--text2)",
                            }}
                          >
                            {m.last}
                          </td>
                          <td data-label={t.team.columns.signIn} style={{ padding: "10px 8px" }}>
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
                              {m.mfa ? t.mfaOn : t.mfaOff}
                            </span>
                            {m.resetAsked && (
                              <span
                                style={{
                                  display: "inline-flex",
                                  marginLeft: 6,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  padding: "4px 10px",
                                  borderRadius: 99,
                                  background: "var(--crit-bg)",
                                  color: "var(--crit)",
                                }}
                              >
                                {t.team.resetAsked}
                              </span>
                            )}
                          </td>
                          <td className="mt-act" style={{ textAlign: "right", padding: "10px 12px 10px 4px" }}>
                            {kit.menu(m)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {shownMembers.length > 0 && <Pagination {...memberBar} noun={t.team.pager} />}
                {kit.dialogs}
                <ConfirmDialog
                  open={resetFor !== null}
                  title={resetFor ? t.team.resetTitle(resetFor.name) : ""}
                  icon={ICONS.qr}
                  danger
                  confirmLabel={t.team.resetConfirm}
                  cancelLabel={tc.cancel}
                  confirmDisabled={resetting}
                  onConfirm={() => void resetMfa()}
                  onCancel={() => setResetFor(null)}
                >
                  {resetFor ? t.team.resetBody(resetFor.name) : null}
                </ConfirmDialog>
                {accessFor && (
                  <AccessDialog
                    key={accessFor.id}
                    name={accessFor.name}
                    initial={{ fullAccess: accessFor.fullAccess, access: accessFor.access, planningDepots: accessFor.planningDepots }}
                    depots={depots}
                    readOnly={!canManageTeam || accessFor.me}
                    note={accessFor.me ? t.team.ownAccess : !canManageTeam ? t.team.onlyFull : undefined}
                    onSave={(next) => saveAccess(accessFor, next)}
                    onClose={() => setAccessFor(null)}
                  />
                )}
                {adding && (
                  <AccessDialog
                    create
                    name=""
                    initial={{ fullAccess: false, access: {}, planningDepots: null }}
                    depots={depots}
                    onSave={addPerson}
                    onInvite={invitePerson}
                    onClose={() => setAdding(false)}
                  />
                )}
              </section>
              <div style={{ padding: "4px 4px 0" }}>
                <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{t.team.templatesTitle}</h2>
                <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.team.templatesText}</div>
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
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{ta.templates[r.name].name}</div>
                    <div
                      style={{
                        fontSize: 13,
                        lineHeight: 1.45,
                        color: "var(--muted)",
                        marginTop: 4,
                      }}
                    >
                      {ta.templates[r.name].text}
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
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t.company.title}</h2>
                <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.company.text}</div>
              </div>
              <div
                className="pair"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: 14,
                }}
              >
                <label style={fieldLabel}>
                  {t.company.name}
                  <input className="fld" {...field("name")} />
                </label>
                <label style={fieldLabel}>
                  {t.company.kvk}
                  <input className="fld" inputMode="numeric" {...field("kvk")} />
                </label>
                <label style={{ ...fieldLabel, gridColumn: "1 / -1" }}>
                  {t.company.address}
                  <input className="fld" {...field("address")} />
                </label>
                <label style={fieldLabel}>
                  {t.company.email}
                  <input className="fld" type="email" {...field("email")} />
                </label>
                <label style={fieldLabel}>
                  {t.company.phone}
                  <input className="fld" {...field("phone")} />
                </label>
                <label style={fieldLabel}>
                  {t.company.vat}
                  <input className="fld" placeholder="NL000000000B01" {...field("vat")} />
                </label>
                <div style={fieldLabel}>
                  <span>{t.company.term}</span>
                  <Select
                    ariaLabel={t.company.term}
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
                      { value: "14", label: t.company.termDays(14) },
                      { value: "30", label: t.company.termDays(30) },
                    ]}
                  />
                </div>
              </div>
              <div style={{ borderTop: "1px solid var(--row-line)", paddingTop: 16 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{t.company.driverApp}</h3>
                <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.company.driverAppText}</div>
              </div>
              <div
                className="pair"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: 14,
                }}
              >
                <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={fieldLabel}>
                    {t.company.whatsapp}
                    <input
                      className="fld"
                      type="tel"
                      aria-describedby="company-whatsapp-hint"
                      placeholder={form.phone || "+31 6 12345678"}
                      {...field("whatsapp")}
                    />
                  </label>
                  <span id="company-whatsapp-hint" style={{ fontSize: 12, color: "var(--muted)" }}>
                    {t.company.whatsappHint}
                  </span>
                </div>
                <div style={fieldLabel}>
                  <span>{t.company.hoursDay}</span>
                  <Select
                    ariaLabel={t.company.hoursDay}
                    disabled={!canEditCompany}
                    value={form.hoursDay}
                    onChange={(v) => {
                      setCompanyMsg(null);
                      setForm((f) => ({ ...f, hoursDay: v }));
                    }}
                    options={t.company.weekdays.map((d, i) => ({ value: String(i + 1), label: d }))}
                  />
                </div>
                <label style={fieldLabel}>
                  {t.company.hoursTime}
                  <input className="fld" type="time" {...field("hoursTime")} />
                </label>
                <label style={fieldLabel}>
                  {t.company.sickBefore}
                  <input className="fld" type="time" {...field("sickBefore")} />
                </label>
                <label style={fieldLabel}>
                  {t.company.swapHours}
                  <input className="fld" type="number" inputMode="numeric" min={0} max={336} {...field("swapHours")} />
                </label>
                <label style={fieldLabel}>
                  {t.company.reviewDays}
                  <input className="fld" type="number" inputMode="numeric" min={0} max={14} {...field("reviewDays")} />
                </label>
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
                      {tc.cancel}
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
                      {tc.saveChanges}
                    </button>
                  </>
                ) : (
                  <span style={{ fontSize: 13, color: "var(--muted)", marginRight: "auto" }}>{t.company.readOnly}</span>
                )}
              </div>
            </section>
          )}

          {sec === "vancheck" && <VanCheckSection rules={vanCheckRules} canEdit={canEditCompany} />}
          {sec === "fines" && <FineFeeSection fee={fineAdminFee} canEdit={canEditCompany} />}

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
                      {t.notifs[n.key].label}
                    </span>
                    <span
                      style={{
                        display: "block",
                        fontSize: 13,
                        color: "var(--muted)",
                        marginTop: 2,
                      }}
                    >
                      {t.notifs[n.key].text}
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
