"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Chip, panelGlass, type Tone } from "@/components/ListKit";
import { primaryBtn, secondaryBtn } from "@/components/new-driver/ui";
import { todayIso } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { nlClock, showPlate } from "@/lib/van-check";
import { sendDriverMessage } from "../message-actions";
import { VanRuleBox, type VanRuleData } from "./van-rule-box";

export type AppPanelData = {
  driverId: string;
  driverName: string;
  lastOpened: string | null;
  phones: number;
  reminders: boolean;
  canMessage: boolean;
  pushes: { kind: string; at: string; status: string; error: string | null }[];
  /** Null when the person may not read messages. */
  messages: { id: string; body: string; audience: string | null; sentBy: string; sentAt: string; readAt: string | null }[] | null;
  /** When this driver takes the van photos; null before migration 20261209120000. */
  vanRule: VanRuleData | null;
  /** Null when the person may not read van checks. */
  vanChecks:
    | {
        id: string;
        day: string;
        plate: string;
        matched: boolean;
        damage: boolean | null;
        damageNote: string | null;
        completed: boolean;
        /** Only the QR scan, no photos asked that day. */
        qrOnly: boolean;
        handled: boolean;
      }[]
    | null;
};

const STATUS_TONE: Record<string, Tone> = { sent: "ok", waiting: "neutral", retrying: "warn", failed: "crit" };

const kickerStyle = { margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--faint)" } as const;
const rowStyle = { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13, padding: "8px 10px", borderRadius: 10, background: "var(--head)" } as const;
const emptyStyle = { fontSize: 13, color: "var(--muted)", padding: "8px 10px", borderRadius: 10, background: "var(--head)" } as const;

/** "Driver app" on the driver page: app use, a message to the driver, what was sent, and their van checks. */
export function DriverAppPanel(d: AppPanelData) {
  const t = useT("driver").appPanel;
  const f = useFormat();
  const router = useRouter();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const when = (ts: string) => `${f.weekdayDay(todayIso(new Date(ts)))} ${nlClock(ts)}`;
  const firstName = d.driverName.split(" ")[0] || d.driverName;

  async function send() {
    const text = body.trim();
    if (!text) return;
    setBusy(true);
    const r = await sendDriverMessage(text, { kind: "driver", driverId: d.driverId, label: d.driverName }).catch(() => ({ ok: false as const, error: "failed" as const }));
    setBusy(false);
    if (!r.ok) return toast({ text: r.error === "denied" ? t.denied : t.sendFailed, tone: "crit" });
    if (r.sent === 0) return toast({ text: t.notSent, tone: "info" });
    toast({ text: t.sent(firstName) });
    setBody("");
    router.refresh();
  }

  return (
    <section aria-labelledby="driver-app" style={{ ...panelGlass, padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
      <h2 id="driver-app" style={kickerStyle}>
        {t.title.toUpperCase()}
      </h2>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
        <Fact label={t.lastOpened} value={d.lastOpened ? f.ago(d.lastOpened) : t.never} />
        <Fact label={t.phones} value={d.phones ? String(d.phones) : t.phonesNone} tone={d.phones ? undefined : "warn"} />
        <Fact label={t.reminders} value={d.reminders ? t.on : t.off} />
      </div>
      {d.phones === 0 && <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.noPhoneHint}</div>}

      {d.canMessage && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label htmlFor="driver-message" style={{ fontSize: 13, fontWeight: 600 }}>
            {t.message}
          </label>
          <textarea
            id="driver-message"
            className="fld"
            rows={3}
            maxLength={1000}
            value={body}
            disabled={busy}
            placeholder={t.messagePlaceholder}
            onChange={(e) => setBody(e.target.value)}
            style={{ resize: "vertical", minHeight: 80, padding: "10px 12px", font: `400 14px ${F.body}`, lineHeight: 1.45 }}
          />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.tooLong(body.length)}</span>
            <button type="button" style={primaryBtn} disabled={busy || !body.trim()} onClick={send}>
              {busy ? t.sending : t.send}
            </button>
          </div>
        </div>
      )}

      {d.messages && (
        <Group title={t.messages}>
          {d.messages.length === 0 ? (
            <div style={emptyStyle}>{t.messagesNone}</div>
          ) : (
            d.messages.map((m) => (
              <div key={m.id} style={{ ...rowStyle, alignItems: "flex-start" }}>
                <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                  <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.body}</div>
                  <div style={{ color: "var(--muted)", marginTop: 3 }}>
                    {when(m.sentAt)} · {t.toBy(m.audience ?? d.driverName, m.sentBy)}
                  </div>
                </div>
                <Chip tone={m.readAt ? "ok" : "neutral"}>{m.readAt ? t.read(f.ago(m.readAt)) : t.unread}</Chip>
              </div>
            ))
          )}
        </Group>
      )}

      <Group title={t.pushes}>
        {d.pushes.length === 0 ? (
          <div style={emptyStyle}>{t.pushesNone}</div>
        ) : (
          d.pushes.map((p, i) => (
            <div key={`${p.at}-${i}`} style={rowStyle}>
              <span style={{ fontWeight: 600, flex: "1 1 180px" }}>{t.kinds[p.kind] ?? p.kind}</span>
              <span style={{ color: "var(--muted)" }}>{when(p.at)}</span>
              <span title={p.error ?? undefined}>
                <Chip tone={STATUS_TONE[p.status] ?? "neutral"}>{t.status[p.status] ?? p.status}</Chip>
              </span>
            </div>
          ))
        )}
      </Group>

      {d.vanRule && (
        <Group title={t.vanRule.title}>
          <VanRuleBox driverId={d.driverId} driverName={d.driverName} data={d.vanRule} />
        </Group>
      )}

      {d.vanChecks && (
        <Group
          title={t.vanChecks}
          action={
            <Link href="/fleet?tab=checks" style={{ fontSize: 13 }}>
              {t.allVanChecks}
            </Link>
          }
        >
          {d.vanChecks.length === 0 ? (
            <div style={emptyStyle}>{t.vanChecksNone}</div>
          ) : (
            d.vanChecks.map((c) => (
              <div key={c.id} style={{ ...rowStyle, alignItems: "flex-start" }}>
                <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>
                    {f.weekdayDay(c.day)} · {showPlate(c.plate)}
                  </div>
                  {c.damageNote && <div style={{ color: "var(--muted)", marginTop: 3, overflowWrap: "anywhere" }}>“{c.damageNote}”</div>}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {!c.completed && <Chip tone="warn">{t.notFinished}</Chip>}
                  {c.damage === true && <Chip tone={c.handled ? "neutral" : "crit"}>{t.damage}</Chip>}
                  {!c.matched && <Chip tone={c.handled ? "neutral" : "warn"}>{t.otherVan}</Chip>}
                  {c.handled && <Chip tone="ok">{t.handled}</Chip>}
                  {c.qrOnly && <Chip tone="neutral">{t.qrOnly}</Chip>}
                  {c.completed && !c.qrOnly && c.damage !== true && c.matched && <Chip tone="ok">{t.ok}</Chip>}
                </div>
              </div>
            ))
          )}
        </Group>
      )}
    </section>
  );
}

function Fact({ label, value, tone }: { label: string; value: string; tone?: "warn" }) {
  return (
    <div style={{ padding: "10px 12px", borderRadius: 12, background: "var(--head)", minWidth: 0 }}>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 600, marginTop: 2, color: tone === "warn" ? "var(--warn)" : "var(--text)" }}>{value}</div>
    </div>
  );
}

function Group({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
        <h3 style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>{title}</h3>
        {action}
      </div>
      {children}
    </div>
  );
}
